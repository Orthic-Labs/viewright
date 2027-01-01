# ViewRight: code signing and notarization (Windows and macOS)

Two independent tracks. macOS has no unsigned release path: Gatekeeper blocks unsigned DMGs. Windows packages are Authenticode-signed before they are published.

Public builds today (public update feed, 23 December 2026): macOS 0.1.123 and Windows 0.1.48. Source is 0.1.167 and unpublished.

RightKit's Go tools own signing, notarization, packing and publication (`r2-upload` in the RightKit repository). This repository holds no signing key, certificate or credential. Do not look for or print one.

## Commands

On each machine, for a committed revision:

```text
gate build . --commit SHA --to package --workspace src-tauri --release    # builds and stores the unsigned app
right-package --app BUILT --commit SHA --out FOLDER --check right-package.json    # says whether it could start
right-package --app BUILT --commit SHA --out FOLDER right-package.json    # signs, notarizes and packs it; uploads nothing
```

`BUILT` is the stored `app/ViewRight.app` or `app/viewright.exe`; `gate stored` lists it. Publication follows [Updates](UPDATE-TIER-ROUTING.md).

## Windows: Authenticode

- Order: Gate builds the program without a bundle; `right-package` has Tauri sign the program, its sidecar, the uninstaller and the installer, then checks them and makes the updater signature.
- `right-package` signs with the Azure Artifact Signing client. RightKit owns the Azure account, certificate profile and credential flow. Do not recreate them here.
- Do not add `bundle.windows.signCommand` or an NSIS `template` to `src-tauri/tauri.conf.json`: `right-package` supplies both.
- Installer name: `ViewRight_<version>_x64-setup.exe`.

Verify:

```powershell
signtool verify /pa /all /v "$env:LOCALAPPDATA\ViewRight\viewright.exe"
signtool verify /pa /all /v .\ViewRight_<version>_x64-setup.exe
```

Use a stable publisher identity. Never change it once set; SmartScreen reputation attaches to it. SmartScreen warnings can persist while reputation builds, even for signed installers.

## macOS: Developer ID and notarization

- Signing identity: `Developer ID Application` certificate with Team ID `6KLGD3LLKF` (`src-tauri/tauri.macos.conf.json:29`). Use the Developer ID Application certificate, not an App Store distribution certificate.
- Hardened runtime is on (`src-tauri/tauri.macos.conf.json:30`).
- Order: Apple silicon build, sign the `.app`, notarize and staple it, build the branded DMG, sign and notarize the DMG.
- Notarization uses the notarytool keychain profile `apple-dev-notary`. The profile is created on the build Mac; no secret value is stored in the repository.
- DMG name: `ViewRight_<version>_aarch64.dmg`.

Verify (macOS):

```bash
codesign --verify --deep --strict --verbose=2 "ViewRight.app"
spctl --assess --type execute --verbose "ViewRight.app"     # should say: accepted, Developer ID
xcrun stapler validate "ViewRight_<version>_aarch64.dmg"
```

Use notarized output for Mac release artifacts.

## Updater signature (minisign)

Two different signatures must not be confused:

- Code signing (Authenticode on Windows, Developer ID on macOS) makes the OS trust the installer.
- Updater signing (minisign) lets the Tauri updater verify the update artifact against `plugins.updater.pubkey` in `src-tauri/tauri.conf.json:45`.

The updater private key is not in this repository. `right-package` takes it from the OS credential store. Key storage, rotation and access are owned by RightKit. Not checked here: where the key is stored on each build machine.

## Order of operations for launch

1. Package on Windows and on the Mac as above. Verify Authenticode and the notarized, stapled DMG before any publication.
2. Publish only through `docs/UPDATE-TIER-ROUTING.md`.
3. Never change either signing identity afterward.
