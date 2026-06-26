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

## Windows — Azure Trusted Signing (~$9.99/mo)

EV/OV no longer matter for SmartScreen (Microsoft treats them the same since Aug 2024); reputation
builds from download volume on a **stable identity**, so never change the identity once set.

### 1. One-time Azure setup
1. Azure portal → create a **Trusted Signing Account** (pick a region that offers it).
2. Complete **identity validation** (individual or organization). Individual is allowed; allow a few business days.
3. Create a **Certificate Profile** under the account (type: Public Trust).
4. Create an **App Registration** (service principal) and grant it the **Trusted Signing Certificate Profile Signer** role on the account. Record: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, the account **endpoint** (e.g. `https://eus.codesigning.azure.net/`), the **account name**, and the **profile name**.

### 2. Tooling
```powershell
# right-release signs with signtool + Azure.CodeSigning.Dlib.dll.
# Install Windows SDK Build Tools plus Microsoft Azure Artifact Signing Client Tools.
signtool.exe
```

### 3. Build wiring
`pnpm build:exe` is the signed Windows installer path. It calls the shared `right-release`
pipeline, which runs `pnpm run package:win`, signs the NSIS bundle installer with Azure Artifact
Signing, copies that signed installer to the repo root, then runs the hardening scan. `package:win`
wraps `tauri build --bundles nsis`, clears stale installer outputs, writes the detailed build log to
`.cache/build-windows-nsis.log`, and kills the Tauri process tree if it hangs after the installer is
written.

Do not add `bundle.windows.signCommand` back to `src-tauri/tauri.conf.json`. Azure signing belongs
after packaging in `D:\Claude\tools\right-release\sign-windows.mjs`.

### 4. Build (local)
```powershell
$env:AZURE_TENANT_ID="…"; $env:AZURE_CLIENT_ID="…"; $env:AZURE_CLIENT_SECRET="…"
$env:AZURE_ENDPOINT="https://eus.codesigning.azure.net/"; $env:AZURE_ACCOUNT="…"; $env:AZURE_PROFILE="…"
pnpm build:exe
```
Two different signatures are involved and must not be confused:
- **Code signing** (Azure) → makes Windows trust the installer/exe (SmartScreen).
- **Updater signing** (`TAURI_SIGNING_PRIVATE_KEY` plus an empty `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, minisign) → lets the Tauri updater verify the update artifact against the `pubkey` in `tauri.conf.json`. The raw Windows package step loads this from `%APPDATA%\ViewRight\updater.key`.

### 5. Verify
```powershell
signtool verify /pa /v .\ViewRight_0.1.0_x64-setup.exe
```

### 6. CI (GitHub Actions, windows-latest)
The desktop installer workflow is now wired to install Azure Artifact Signing tools and export
`AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_ENDPOINT`, `AZURE_ACCOUNT`, and
`AZURE_PROFILE` when those secrets are present. Windows release builds should fail rather than publish
an unsigned installer once this path is enabled. Expect SmartScreen warnings for weeks even when signed.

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
xcrun stapler validate "ViewRight_0.1.3_universal.dmg"
```

### 5. CI (GitHub Actions, macos-latest)
The current desktop installer workflow uses `pnpm build:mac:unsigned` for macOS smoke artifacts only.
To publish release DMGs from CI, import the Developer ID certificate into a temporary keychain and
create a temporary notarytool profile or pass API-key env vars, then use the guarded notarized build
path. A GUI session is needed for DMG layout.

---

## Order of operations for launch
1. Ship Windows releases through `pnpm build:exe` so Azure signing, root-copy, and hardening all run.
2. Verify Authenticode before upload.
3. Use the existing Apple Developer ID + notarization path (`pnpm build:mac`) for **macOS** release builds; do not distribute unsigned Mac smoke artifacts.
4. Never change either signing identity afterward — reputation/trust attaches to it.
