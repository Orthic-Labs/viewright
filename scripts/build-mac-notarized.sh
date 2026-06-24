#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

APP_NAME="ViewRight"
DEFAULT_SIGNING_IDENTITY="Developer ID Application: Adrian D'souza (6KLGD3LLKF)"
SIGNING_IDENTITY="${APPLE_SIGNING_IDENTITY:-$DEFAULT_SIGNING_IDENTITY}"
NOTARY_PROFILE="${NOTARY_KEYCHAIN_PROFILE:-apple-dev-notary}"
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

if ! xcrun notarytool history --keychain-profile "$NOTARY_PROFILE" >/dev/null; then
  echo "Missing or invalid notarytool keychain profile: $NOTARY_PROFILE" >&2
  echo "Create it with: xcrun notarytool store-credentials \"$NOTARY_PROFILE\" ..." >&2
  exit 1
fi

rm -rf "$APP_PATH" "$APP_ZIP" "$DMG_DIR"

pnpm exec tauri build --target universal-apple-darwin --bundles app --config '{"bundle":{"createUpdaterArtifacts":false}}'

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

ditto -c -k --keepParent "$APP_PATH" "$APP_ZIP"

echo "Submitting app for notarization: $APP_ZIP"
xcrun notarytool submit "$APP_ZIP" --keychain-profile "$NOTARY_PROFILE" --wait

xcrun stapler staple "$APP_PATH"
xcrun stapler validate "$APP_PATH"
spctl --assess --type execute --verbose "$APP_PATH"

VERSION="$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$APP_PATH/Contents/Info.plist")"
DMG_PATH="$DMG_DIR/${APP_NAME}_${VERSION}_universal.dmg"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

mkdir -p "$DMG_DIR"
ditto "$APP_PATH" "$STAGE/${APP_NAME}.app"
ln -s /Applications "$STAGE/Applications"
hdiutil create -volname "$APP_NAME" -srcfolder "$STAGE" -ov -format UDZO "$DMG_PATH"

echo "Submitting DMG for notarization: $DMG_PATH"
xcrun notarytool submit "$DMG_PATH" --keychain-profile "$NOTARY_PROFILE" --wait

xcrun stapler staple "$DMG_PATH"
xcrun stapler validate "$DMG_PATH"

echo "Signed and notarized DMG ready: $DMG_PATH"
