# ViewRight: code signing and notarization (Windows and macOS)

Two independent tracks. macOS has no unsigned release path: Gatekeeper blocks unsigned DMGs. Windows packages are Authenticode-signed before they reach R2.

Public builds today (public update feed, 23 December 2026): macOS 0.1.123 and Windows 0.1.48. Source is 0.1.167 and unpublished.

Signing, notarization, sealing and publication are owned by `@rightkit/release` (pinned exact devDependency `0.6.120-rc.32`, `package.json`). This repository holds no signing key, certificate or credential. Do not look for or print one.

## Commands

From `package.json`:

```text
pnpm exec right-release doctor --platform win   # machine check before Windows release work (AGENTS.md)
pnpm package                                    # right-release package --platform win
pnpm package:mac                                # right-release package --platform mac
```

Packaging runs the signing steps in `right-release.config.mjs`. Publication follows [Update routing](UPDATE-TIER-ROUTING.md).

## Windows: Authenticode

- Signing contract: `windows-raw-exe-authenticode-before-nsis-v1` (`right-release.config.mjs`).
- Order, from `right-release.config.mjs`: build the raw EXE without a bundle, sign and verify it, package it into NSIS, sign and verify the installer, create the updater signature, mirror the installer to the artifact directory outside the repository.
- Signing is done by `@rightkit/release`, which calls `signtool` with the Azure Artifact Signing client. The Azure account, certificate profile and credential flow are owned by RightKit. Do not recreate them here.
- Do not add `bundle.windows.signCommand` to `src-tauri/tauri.conf.json`. Signing happens after packaging, in the shared pipeline.
- Installer name: `ViewRight_<version>_x64-setup.exe` (`right-release.config.mjs`).

Verify:

```powershell
signtool verify /pa /all /v "$env:LOCALAPPDATA\ViewRight\viewright.exe"
signtool verify /pa /all /v .\ViewRight_<version>_x64-setup.exe
```

Use a stable publisher identity. Never change it once set; SmartScreen reputation attaches to it. SmartScreen warnings can persist while reputation builds, even for signed installers.

## macOS: Developer ID and notarization

- Signing identity: `Developer ID Application` certificate with Team ID `6KLGD3LLKF` (`src-tauri/tauri.macos.conf.json:29`). Use the Developer ID Application certificate, not an App Store distribution certificate.
- Hardened runtime is on (`src-tauri/tauri.macos.conf.json:30`).
- Contract: `macos-developer-id-notarized-portable-v1` (`right-release.config.mjs`).
- Order, from `right-release.config.mjs`: universal build, sign the `.app`, notarize and staple it, build the branded DMG, sign and notarize the DMG.
- Notarization uses the notarytool keychain profile `apple-dev-notary` (`right-release.config.mjs`). The profile is created on the build Mac; no secret value is stored in the repository.
- DMG name: `ViewRight_<version>_universal.dmg` (`right-release.config.mjs`).

Verify (macOS):

```bash
codesign --verify --deep --strict --verbose=2 "ViewRight.app"
spctl --assess --type execute --verbose "ViewRight.app"     # should say: accepted, Developer ID
xcrun stapler validate "ViewRight_<version>_universal.dmg"
```

Use notarized output for Mac release artifacts.

## Updater signature (minisign)

Two different signatures must not be confused:

- Code signing (Authenticode on Windows, Developer ID on macOS) makes the OS trust the installer.
- Updater signing (minisign) lets the Tauri updater verify the update artifact against `plugins.updater.pubkey` in `src-tauri/tauri.conf.json:45`.

The updater private key is not in this repository. `right-release.config.mjs` has no `keyFile`, and the shared signer takes keys from the OS credential provider (contract D17; commit `ea768cd6`). Key storage, rotation and access are owned by `@rightkit/release`. Not checked here: where the key is stored on each build machine.

## Order of operations for launch

1. Package Windows with `pnpm package` and macOS with `pnpm package:mac`. Verify Authenticode and the notarized, stapled DMG before any publication.
2. Publish only through `docs/UPDATE-TIER-ROUTING.md`.
3. Never change either signing identity afterward.
