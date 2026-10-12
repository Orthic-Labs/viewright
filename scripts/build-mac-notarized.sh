#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

APP_NAME="ViewRight"
NOTARIZE=0
PREPARE=0
FINALIZE=0
case "${1:-}" in
  --prepare-right-release) NOTARIZE=1; PREPARE=1 ;;
  --finalize-right-release) FINALIZE=1 ;;
  --notarize) NOTARIZE=1 ;;
  "") ;;
  *) echo "Unknown argument: $1" >&2; exit 2 ;;
esac
DEFAULT_SIGNING_IDENTITY="Developer ID Application: Adrian D'souza (6KLGD3LLKF)"
SIGNING_IDENTITY="${APPLE_SIGNING_IDENTITY:-$DEFAULT_SIGNING_IDENTITY}"
NOTARY_PROFILE="${NOTARY_KEYCHAIN_PROFILE:-apple-dev-notary}"
# RightKit resolves whichever target root owns this invocation.
CARGO_TARGET_ROOT="$(node "$(dirname "${BASH_SOURCE[0]}")/lib/target-root.mjs" "$ROOT")"
APP_BUNDLE_DIR="$CARGO_TARGET_ROOT/universal-apple-darwin/release/bundle/macos"
APP_PATH="$APP_BUNDLE_DIR/${APP_NAME}.app"
DMG_DIR="$CARGO_TARGET_ROOT/universal-apple-darwin/release/bundle/dmg"
APP_ZIP="$APP_BUNDLE_DIR/${APP_NAME}.zip"
BINARY_PATH="$APP_PATH/Contents/MacOS/viewright"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "macOS build/notarization must run on macOS." >&2
  exit 1
fi

if ! security find-identity -v -p codesigning | grep -Fq "$SIGNING_IDENTITY"; then
  echo "Missing Developer ID signing identity: $SIGNING_IDENTITY" >&2
  echo "Install the Developer ID Application certificate into the login keychain." >&2
  exit 1
fi

if [[ "$NOTARIZE" -eq 1 ]] && ! xcrun notarytool history --keychain-profile "$NOTARY_PROFILE" >/dev/null; then
  echo "Missing or invalid notarytool keychain profile: $NOTARY_PROFILE" >&2
  echo "Create it with: xcrun notarytool store-credentials \"$NOTARY_PROFILE\" ..." >&2
  exit 1
fi

if [[ "$FINALIZE" -eq 1 ]]; then
  VERSION="$(node -p "require('./package.json').version")"
  DMG_PATH="$ROOT/${APP_NAME}_${VERSION}_universal.dmg"
  codesign --verify --strict --verbose=2 "$DMG_PATH"
  xcrun notarytool submit "$DMG_PATH" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$DMG_PATH"
  xcrun stapler validate "$DMG_PATH"
  hdiutil verify "$DMG_PATH"
  exit 0
fi

rm -rf "$APP_PATH" "$APP_ZIP" "$DMG_DIR"

# Build the .app AND Tauri's branded DMG. The dmg bundle is what extracts
# bundle_dmg.sh into $DMG_DIR, which we re-run below against the deep-signed app
# so the branded background/layout survives re-signing.
pnpm exec tauri build --target universal-apple-darwin --bundles app,dmg --config '{"bundle":{"createUpdaterArtifacts":false}}'

if [[ ! -d "$APP_PATH" ]]; then
  echo "Expected app bundle was not produced: $APP_PATH" >&2
  exit 1
fi

# Release guarantee: no test-control server, QA key or QA command may exist in the binary that is signed.
node scripts/check-release-test-switches.mjs "$APP_PATH"

# Xcode 27 rejects multiple -verify_arch arguments; check each required slice.
if ! lipo "$BINARY_PATH" -verify_arch x86_64 || ! lipo "$BINARY_PATH" -verify_arch arm64; then
  echo "Expected universal macOS binary with x86_64 and arm64 slices:" >&2
  lipo -info "$BINARY_PATH" >&2
  exit 1
fi

while IFS= read -r -d '' file; do
  if file -b "$file" | grep -q "Mach-O"; then
    codesign --force --sign "$SIGNING_IDENTITY" --options runtime --timestamp "$file"
  fi
done < <(find "$APP_PATH" -type f -print0)

codesign --force --sign "$SIGNING_IDENTITY" --options runtime --timestamp "$APP_PATH"

codesign --verify --deep --strict --verbose=2 "$APP_PATH"

if [[ "$NOTARIZE" -eq 1 ]]; then
  ditto -c -k --keepParent "$APP_PATH" "$APP_ZIP"
  echo "Submitting app for notarization: $APP_ZIP"
  xcrun notarytool submit "$APP_ZIP" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$APP_PATH"
  xcrun stapler validate "$APP_PATH"
  spctl --assess --type execute --verbose "$APP_PATH"
  pnpm exec right-release create-mac-updater \
    --app "$APP_PATH" \
    --output "$APP_BUNDLE_DIR/${APP_NAME}.app.tar.gz"
fi

VERSION="$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$APP_PATH/Contents/Info.plist")"
DMG_PATH="$DMG_DIR/${APP_NAME}_${VERSION}_universal.dmg"
BUNDLE_DMG="$DMG_DIR/bundle_dmg.sh"

if [[ ! -f "$BUNDLE_DMG" ]]; then
  echo "Tauri did not extract bundle_dmg.sh at $BUNDLE_DMG (was --bundles app,dmg run?)" >&2
  exit 1
fi

# Branded DMG params — single source of truth is tauri.macos.conf.json bundle.macOS.dmg.
DMG_CFG="src-tauri/tauri.macos.conf.json"
read_dmg() { node -pe "JSON.parse(require('fs').readFileSync('$DMG_CFG','utf8')).bundle.macOS.dmg.$1"; }
BG_PATH="src-tauri/$(read_dmg background)"
WIN_W="$(read_dmg windowSize.width)"
WIN_H="$(read_dmg windowSize.height)"
APP_X="$(read_dmg appPosition.x)"
APP_Y="$(read_dmg appPosition.y)"
AF_X="$(read_dmg applicationFolderPosition.x)"
AF_Y="$(read_dmg applicationFolderPosition.y)"

# Rebuild the BRANDED DMG from the deep-signed app via Tauri's own bundle_dmg.sh
# (create-dmg derived) so the background + icon layout match every other Right Suite app.
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
ditto "$APP_PATH" "$STAGE/${APP_NAME}.app"
rm -f "$DMG_PATH"
bash "$BUNDLE_DMG" \
  --volname "$APP_NAME" \
  --background "$BG_PATH" \
  --window-size "$WIN_W" "$WIN_H" \
  --icon-size 128 \
  --icon "${APP_NAME}.app" "$APP_X" "$APP_Y" \
  --app-drop-link "$AF_X" "$AF_Y" \
  --hdiutil-quiet \
  "$DMG_PATH" \
  "$STAGE"
if [[ "$PREPARE" -eq 0 ]]; then
  codesign --force --timestamp --sign "$SIGNING_IDENTITY" "$DMG_PATH"
fi

if [[ "$NOTARIZE" -eq 1 && "$PREPARE" -eq 0 ]]; then
  echo "Submitting DMG for notarization: $DMG_PATH"
  xcrun notarytool submit "$DMG_PATH" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$DMG_PATH"
  xcrun stapler validate "$DMG_PATH"
fi

pnpm exec right-release mirror-root-artifact --file "$DMG_PATH" --package-root "$ROOT"
if [[ "$NOTARIZE" -eq 1 ]]; then
  pnpm exec right-release mirror-root-artifact --file "$APP_BUNDLE_DIR/${APP_NAME}.app.tar.gz" --package-root "$ROOT"
  pnpm exec right-release mirror-root-artifact --file "$APP_BUNDLE_DIR/${APP_NAME}.app.tar.gz.sig" --package-root "$ROOT"
fi
rm -rf "$APP_PATH" \
  "$CARGO_TARGET_ROOT/aarch64-apple-darwin/release/bundle/macos/${APP_NAME}.app" \
  "$CARGO_TARGET_ROOT/x86_64-apple-darwin/release/bundle/macos/${APP_NAME}.app" \
  "$CARGO_TARGET_ROOT/release/bundle/macos/${APP_NAME}.app"
pnpm exec right-release lsclean "${APP_NAME}.app"

echo "DMG prepared: $DMG_PATH"
