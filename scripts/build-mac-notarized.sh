#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

APP_NAME="ViewRight"
DEFAULT_SIGNING_IDENTITY="Developer ID Application: Adrian D'souza (6KLGD3LLKF)"
SIGNING_IDENTITY="${APPLE_SIGNING_IDENTITY:-$DEFAULT_SIGNING_IDENTITY}"
NOTARY_PROFILE="${NOTARY_KEYCHAIN_PROFILE:-apple-dev-notary}"
APP_PATH="src-tauri/target/release/bundle/macos/${APP_NAME}.app"
DMG_DIR="src-tauri/target/release/bundle/dmg"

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

rm -rf "$APP_PATH" "$DMG_DIR"

pnpm exec tauri build --bundles app,dmg

if [[ ! -d "$APP_PATH" ]]; then
  echo "Expected app bundle was not produced: $APP_PATH" >&2
  exit 1
fi

DMG_PATH="$(find "$DMG_DIR" -maxdepth 1 -type f -name "${APP_NAME}_*.dmg" -print | sort | tail -n 1)"
if [[ -z "$DMG_PATH" || ! -f "$DMG_PATH" ]]; then
  echo "Expected DMG was not produced in $DMG_DIR" >&2
  exit 1
fi

codesign --verify --deep --strict --verbose=2 "$APP_PATH"

echo "Submitting DMG for notarization: $DMG_PATH"
xcrun notarytool submit "$DMG_PATH" --keychain-profile "$NOTARY_PROFILE" --wait

xcrun stapler staple "$DMG_PATH"
xcrun stapler validate "$DMG_PATH"

spctl --assess --type execute --verbose "$APP_PATH"
spctl --assess --type open --context context:primary-signature --verbose "$DMG_PATH"

echo "Signed and notarized DMG ready: $DMG_PATH"
