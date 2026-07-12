#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

APP_NAME="ViewRight"
NOTARIZE=0
if [[ "${1:-}" == "--notarize" ]]; then NOTARIZE=1; elif [[ -n "${1:-}" ]]; then echo "Unknown argument: $1" >&2; exit 2; fi
DEFAULT_SIGNING_IDENTITY="Developer ID Application: Adrian D'souza (6KLGD3LLKF)"
SIGNING_IDENTITY="${APPLE_SIGNING_IDENTITY:-$DEFAULT_SIGNING_IDENTITY}"
NOTARY_PROFILE="${NOTARY_KEYCHAIN_PROFILE:-apple-dev-notary}"
NOTARY_AUTH=()
APP_BUNDLE_DIR="src-tauri/target/universal-apple-darwin/release/bundle/macos"
APP_PATH="$APP_BUNDLE_DIR/${APP_NAME}.app"
DMG_DIR="src-tauri/target/release/bundle/dmg"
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

if [[ "$NOTARIZE" -eq 1 ]]; then
  if [[ -n "${APPLE_API_KEY_PATH:-}" && -n "${APPLE_API_KEY:-}" && -n "${APPLE_API_ISSUER:-}" ]]; then
    NOTARY_AUTH=(--key "${APPLE_API_KEY_PATH/#\~/$HOME}" --key-id "$APPLE_API_KEY" --issuer "$APPLE_API_ISSUER")
  elif [[ -n "${APPLE_API_KEY_PATH:-}${APPLE_API_KEY:-}${APPLE_API_ISSUER:-}" ]]; then
    echo "APPLE_API_KEY_PATH, APPLE_API_KEY, and APPLE_API_ISSUER must be set together." >&2
    exit 1
  elif xcrun notarytool history --keychain-profile "$NOTARY_PROFILE" >/dev/null 2>&1; then
    NOTARY_AUTH=(--keychain-profile "$NOTARY_PROFILE")
  else
    echo "Missing App Store Connect API credentials and invalid notarytool profile: $NOTARY_PROFILE" >&2
    exit 1
  fi
fi

rm -rf "$APP_PATH" "$APP_ZIP" "$DMG_DIR"

pnpm exec right-release generate-dmg-background \
  --output-dir src-tauri/dmg --icon src-tauri/icons/icon.png \
  --background '#F7F3EC' --header '#111722' --accent '#0066F1'

env -u APPLE_API_KEY -u APPLE_API_ISSUER -u APPLE_API_KEY_PATH \
  APPLE_SIGNING_IDENTITY="-" \
  pnpm exec tauri build --target universal-apple-darwin --bundles app,dmg --config '{"bundle":{"createUpdaterArtifacts":false}}'

if [[ ! -d "$APP_PATH" ]]; then
  echo "Expected app bundle was not produced: $APP_PATH" >&2
  exit 1
fi

if ! lipo "$BINARY_PATH" -verify_arch x86_64 arm64; then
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
  xcrun notarytool submit "$APP_ZIP" "${NOTARY_AUTH[@]}" --wait
  xcrun stapler staple "$APP_PATH"
  xcrun stapler validate "$APP_PATH"
  spctl --assess --type execute --verbose "$APP_PATH"
  pnpm exec right-release create-mac-updater \
    --app "$APP_PATH" --output "$APP_BUNDLE_DIR/${APP_NAME}.app.tar.gz" --cwd "$ROOT"
fi

VERSION="$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$APP_PATH/Contents/Info.plist")"
DMG_PATH="$DMG_DIR/${APP_NAME}_${VERSION}_universal.dmg"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

mkdir -p "$DMG_DIR"
ditto "$APP_PATH" "$STAGE/${APP_NAME}.app"
rm -f "$DMG_PATH"
BUNDLE_DMG="src-tauri/target/universal-apple-darwin/release/bundle/dmg/bundle_dmg.sh"
bash "$BUNDLE_DMG" \
  --volname "$APP_NAME" --background "$ROOT/src-tauri/dmg/background.tiff" \
  --window-size 660 400 --icon-size 128 \
  --icon "${APP_NAME}.app" 158 231 --app-drop-link 492 231 \
  --hdiutil-quiet "$DMG_PATH" "$STAGE"
codesign --force --timestamp --sign "$SIGNING_IDENTITY" "$DMG_PATH"

if [[ "$NOTARIZE" -eq 1 ]]; then
  echo "Submitting DMG for notarization: $DMG_PATH"
  xcrun notarytool submit "$DMG_PATH" "${NOTARY_AUTH[@]}" --wait
  xcrun stapler staple "$DMG_PATH"
  xcrun stapler validate "$DMG_PATH"
fi

pnpm exec right-release mirror-root-artifact \
  --file "$DMG_PATH" --package-root "$ROOT"

rm -rf "$APP_PATH" \
  "src-tauri/target/aarch64-apple-darwin/release/bundle/macos/${APP_NAME}.app" \
  "src-tauri/target/x86_64-apple-darwin/release/bundle/macos/${APP_NAME}.app" \
  "src-tauri/target/release/bundle/macos/${APP_NAME}.app"
pnpm exec right-release lsclean "${APP_NAME}.app"

echo "Signed$([[ "$NOTARIZE" -eq 1 ]] && printf ' and notarized') branded DMG ready: $DMG_PATH"
