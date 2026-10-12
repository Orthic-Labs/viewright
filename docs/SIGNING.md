# ViewRight — Code Signing & Notarization (Windows + macOS)

> Canonical update (2026-06-25): Windows code signing now happens after
> packaging in the shared `D:\Claude\tools\right-release` pipeline. Do not add
> `bundle.windows.signCommand` back to Tauri config. Older
> `trusted-signing-cli` / `signCommand` notes below are historical.

*Step-by-step. Supersedes the high-level RELEASE-RUNBOOK §Phase 1/2. Vendor portal UIs and prices
change — re-verify Azure tier terms and Apple fees at execution. Tauri config syntax below targets
Tauri v2 (the version this app uses).*

Two independent tracks. Do Windows first. macOS has no unsigned path — Gatekeeper hard-blocks.

---

## Windows: Azure Trusted Signing (price unverified, was ~$9.99/mo)

EV/OV no longer matter for SmartScreen (Microsoft treats them the same since Aug 2024); reputation
builds from download volume on a **stable identity**, so never change the identity once set.

### 1. Provisioned signing authority
Azure Artifact Signing is a solved workspace capability owned by RightKit. Do not recreate its account,
certificate profile, credential flow, or installer machinery in this repository.

### 2. Tooling
```powershell
# right-release signs with signtool + Azure.CodeSigning.Dlib.dll.
# Install Windows SDK Build Tools plus Microsoft Azure Artifact Signing Client Tools.
signtool.exe
```

### 3. Build wiring
`pnpm build:exe` is the signed Windows installer path. It calls shared `right-release`, which runs
`tauri build --no-bundle`, replaces exactly one Tauri bundle marker from `UNK` to `NSS`, then
Authenticode-signs and verifies that package-final raw EXE. Tauri's bundle-only phase embeds those
exact signed bytes into NSIS; RightKit then signs and verifies the installer, creates the updater
signature, runs hardening, seals the release, and mirrors the installer to the repository root.
Zero or multiple raw markers fail before signing. `.cache/build-windows-nsis.log` owns detailed Tauri
output and the wrapper kills a stuck process tree.

Do not add `bundle.windows.signCommand` back to `src-tauri/tauri.conf.json`. RightKit owns both Azure
signing points: after the package-type marker is final for the raw EXE, and after NSIS emits the installer.

### 4. Build (local)
```powershell
pnpm release:doctor -- --platform win
pnpm build:exe
```
Two different signatures are involved and must not be confused:
- **Code signing** (Azure) → makes Windows trust the installer/exe (SmartScreen).
- **Updater signing** (`TAURI_SIGNING_PRIVATE_KEY` plus an empty `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, minisign) → lets the Tauri updater verify the update artifact against the `pubkey` in `tauri.conf.json`. The raw Windows package step loads this from `%APPDATA%\ViewRight\updater.key`.

### 5. Verify
```powershell
signtool verify /pa /all /v "$env:LOCALAPPDATA\ViewRight\viewright.exe"
signtool verify /pa /all /v .\ViewRight_<version>_x64-setup.exe
```

### 6. Local release path
This repo no longer ships a desktop-installer workflow. Windows installers are built locally through
`pnpm build:exe`, which calls the shared Right Suite release pipeline, signs the package-final raw
EXE, packages it unchanged into NSIS, signs the installer, copies it to the repo root, and runs
hardening. Expect
SmartScreen warnings while publisher reputation warms up, even for signed installers.

---

## macOS — Apple Developer ID + notarization ($99/yr — you have it)

No unsigned release path: Gatekeeper blocks unsigned DMGs on 10.15+. ViewRight's local release path is
`pnpm build:mac`, which signs with Developer ID, submits the DMG to Apple's notarization service using
the saved notarytool Keychain profile `apple-dev-notary`, staples, and verifies the result.

If Adrian asks for a "DMG" without specifying signed/notarized or unsigned, ask which one before
building. Use `pnpm build:mac` for signed/notarized release/share builds and `pnpm build:mac:unsigned`
only for local/CI smoke builds.

### 1. Certificates & keys (one-time)
1. In the Apple Developer portal create a **Developer ID Application** certificate (NOT "Apple Distribution" — that's for the App Store). Download + install it into the login keychain on the build Mac. Note the identity string: `Developer ID Application: Your Name (TEAMID)`.
2. Create notarization credentials. Current local setup uses an Apple ID app-specific password stored in
   Keychain as notarytool profile `apple-dev-notary`. An App Store Connect API key also works, but do not
   commit `.p8` files or secret values.

### 2. Wire it into Tauri (`src-tauri/tauri.macos.conf.json`)
```jsonc
"bundle": {
  "macOS": {
    "signingIdentity": "Developer ID Application: Your Name (TEAMID)",
    "hardenedRuntime": true,
    "entitlements": "entitlements.plist"   // only if you need specific entitlements; often omittable
  }
}
```

### 3. Build + notarize (local, logged-in desktop session)
Use the guarded release command:
```bash
pnpm build:mac
```

This runs `scripts/build-mac-notarized.sh`, checks the Developer ID cert, checks the notarytool
Keychain profile, builds the app/DMG, submits with:

```bash
xcrun notarytool submit <dmg> --keychain-profile apple-dev-notary --wait
```

then staples and verifies. `pnpm build:mac:unsigned` is CI/smoke-only and must not be called a release.
**GUI gotcha (verified 2026-06-12):** `tauri build` signs the `.app` headless, but the DMG step
(`bundle_dmg.sh`) runs Finder/AppleScript to lay out the window and **requires a real logged-in
desktop session** — it fails in a headless/agent shell (leaves a stray `rw.*.dmg`). Run the DMG
bundle from a logged-in Mac, or in CI use a runner with a GUI login.

### 4. Verify
```bash
codesign --verify --deep --strict --verbose=2 "ViewRight.app"
spctl --assess --type execute --verbose "ViewRight.app"     # should say: accepted, Developer ID
xcrun stapler validate "ViewRight_<version>_universal.dmg"
```

### 5. Local release path
This repo no longer ships a desktop-installer workflow. Publishable macOS DMGs come from the guarded
local `pnpm build:mac` path so the Developer ID identity, notarization profile, stapling, and
verification all run together. Unsigned Mac builds remain smoke-only and must not be distributed.

---

## Order of operations for launch
1. Ship Windows releases through `pnpm build:exe` so Azure signing, root-copy, and hardening all run.
2. Verify Authenticode before upload.
3. Use the existing Apple Developer ID + notarization path (`pnpm build:mac`) for **macOS** release builds; do not distribute unsigned Mac smoke artifacts.
4. Never change either signing identity afterward — reputation/trust attaches to it.
