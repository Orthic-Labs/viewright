# ViewRight Project Memory

ViewRight lives at `D:\Claude\viewright`.

## Workspace Rules

This repo lives inside Adrian's `D:\Claude` workspace. For Codex, read and
apply `D:\Claude\AGENTS.md` before substantial work; this file adds
ViewRight-specific rules and does not replace the studio rules. Claude Code
uses `CLAUDE.md`, which points at `D:\Claude\CLAUDE.md`.

Current checkpoint: latest `main`. **Verify the working tip with `git log -1 --oneline`** (doc-sync commits land after code, so a hash here is a milestone, not the tip). The canonical local release/audit gate is `pnpm verify`; it runs TypeScript, Vitest, regression guards, Vite build, site preflight, Rust fmt/check/test/clippy, and production dependency audit. Re-run it before release claims; counts move with audit regressions.

> **Working tree note (2026-06-04):** source/workflow changes are committed and pushed. Run `git status --short` before editing; local build outputs and user files may still appear as untracked.

## Ground Truth

- Check `state.md` first for current app state and pending work.
- Check `docs/README.md` for the canonical documentation index.
- Check `docs/ARCHITECTURE.md` for current app architecture, file authority, licensing, and release surfaces.
- Check `docs/FEATURES.md` for current feature scope and known caveats.
- Check `docs/GO-TO-MARKET.md` before making pricing, launch, checkout, or public-claim changes.

## Current Status

*Updated 2026-06-28.*

- Local-first Tauri 2 + React + TS + Vite + Rust document app. **Edits** md/mdx/txt/html/docx; **views** pdf; **edits and views** images (crop/rotate/text overlay/export via Fabric, `src/documents/image/`). Direction is **view-first**: the rich-text WYSIWYG `.txt` experiment was removed 2026-06-02; txt edits as plain CodeMirror source.
- **Pricing LOCKED (Adrian, 2026-06-28 launch):** free app, ALL features, forever. Paid = **lifetime updates**. "Lifetime" is deliberate for ViewRight (local-first; existing binary keeps working if development stops). Tiers: Personal **$39** one-time (founders **$29**, 3 devices); Household **$59** (founders **$39**, 5 devices).
- **License/updater wiring (app-side + server live):** `src-tauri/src/commands/license.rs` (keyring: Windows Credential Manager / macOS Keychain / libsecret); `src/state/updateLicense.ts` (deviceId, activation POST, Bearer-header update checks, GitHub fallback); `SettingsPanel.tsx` (license key input + activate UI). RightApps on Hetzner owns checkout, activation, entitlement, release registration, and paid updater manifests. **Site hosting** = Qwik SSR on Hetzner (`~/sites/viewright/qwik`), PM2; Cloudflare = DNS/proxy/CDN only (NOT Pages hosting). `functions/` = standalone Cloudflare Workers (not site hosting): `functions/releases/latest.json.ts` is a thin-proxy updater endpoint still called by the installed Tauri app (legacy; decommission after old installs age out). `functions/api/licenses/` (per-app license Workers) has been removed — licensing is fully unified on RightApps API. Do not add new authority to `functions/`. Minisign pubkey + updater endpoint remain in `tauri.conf.json`. Keep smoke-testing the live payment/webhook path and paid updater manifest before public launch. See `docs/ARCHITECTURE.md` and `docs/GO-TO-MARKET.md`.
- **Brand (retheme shipped 2026-06-11):** Sentient/Switzer/Spline Sans Mono; accent `#3B82F6` dark / `#0066F1` light. Remaining caveat: replace temp Fontshare mirrors in `public/fonts/` with the official offline kit before public release.
- **Session restore (shipped 2026-06-11):** file-backed tabs persist across relaunches; `restoreSession` setting under Privacy.
- Find is unified on the shared `FindBar` (md/html source, markdown preview, interactive HTML, PDF read-only provider, DOCX ProseMirror bridge); match-case + whole-word supported, cross-document search works across mounted open tabs; regex and filesystem-wide search are not yet built.
- PDF scanned/image pages (JBIG2/JPEG2000/color-managed) render natively — decoder WASM served at a stable `/pdfjs/` path (Vite `pdfjsWasmAssets` plugin). The old `pdfImageFallback.ts` workaround is gone.
- Vendor DOCX editor files are intentionally tracked for reproducibility.
- `vendor/docx-editor/` should not contain nested `.git`, `.github`, or `node_modules`.
- Production site source lives on Hetzner at `~/sites/viewright/qwik` (Qwik SSR, PM2) — **not** in this repo; there is no `qwik/` directory here. Cloudflare = DNS/proxy/CDN in front of Hetzner, not Pages hosting. `site/` is a legacy static snapshot only.
- Source Serif 4 is **kept** as a user-selectable font option in `src/settings/fonts.ts`; it is not the default but is not removed.

## Verification From Last Checkpoint

- Run `pnpm verify` before broad audit closeout, release handoff, or installer-build claims. `state.md` is the live source for the latest counts and release evidence.
- Standard Right Suite checks: `pnpm run deps:audit`, `pnpm run deps:check`, and `pnpm run release:patch:win -- --dry-run`. These use the published `@rightkit/release` CLI plus `right-release.config.mjs`; do not remove `packageManager`, `deps:*`, `release:*`, or pnpm lockfile changes.
- Do **not** rebuild a desktop installer for routine bugfix passes by default. Use `pnpm verify`, focused QA, browser QA, or `pnpm dev:tauri` for ordinary validation. Rebuild an installer only when Adrian explicitly asks for one, when doing release handoff/distribution work, or when the bug specifically requires installed-artifact verification.
- Windows installer build succeeds with `pnpm build:exe`; package-time artifact names are derived from `package.json` and guarded by `pnpm run release:truth`. After the build and `state.md` evidence update, run `pnpm verify:installer-evidence` so the recorded hash/size/signature matches the artifact. Dev via `pnpm dev:tauri` (hot-reload, no installer)
- For Windows release builds with updater artifacts, load the shared updater private key first: `$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw "$env:APPDATA\ViewRight\updater.key"`. The canonical key file is `C:\Users\adrds\AppData\Roaming\ViewRight\updater.key`; it matches updater public key `29395F9FF466261D`. Do not print the key.
- If Adrian asks for a "DMG" without saying signed/notarized or unsigned, ask which one before building. Local signed/notarized release build is `pnpm build:mac`: it signs with `Developer ID Application: Adrian D'souza (6KLGD3LLKF)`, submits the DMG with notarytool keychain profile `apple-dev-notary`, staples, and verifies. Unsigned local/CI smoke build is `pnpm build:mac:unsigned`; do **not** distribute it or call it a Mac release.
- The original GitHub Actions CI + desktop-installer workflows were removed (commit `8a5213e`, "not used"); a minimal CI verify gate has since been restored — `.github/workflows/ci.yml` (PR verify) and `.github/workflows/eigenpal-currency.yml` — and both run now. Installer builds themselves still happen locally: `pnpm build:exe` (Windows NSIS), `pnpm build:mac` / `build:mac:unsigned` (macOS), `pnpm build:linux`.

## Important Cautions

- Do not assume ViewRight is release-ready because the repo is committed. Installed/native desktop dogfood is still needed for broad PDF/DOCX fidelity, image external-edit/save-as, Explorer/Finder default-app behavior after user opt-in, and signed/notarized macOS runtime behavior.
- For local macOS notarization, the saved Keychain profile is `apple-dev-notary` (`xcrun notarytool ... --keychain-profile apple-dev-notary`). Never ask for or commit the app-specific password; it is already stored in Keychain.
- Browser QA is the default for ViewRight and sibling Tauri apps. Use a free loopback port, explicit `?qa=1` mocks at the Tauri IPC boundary, and hidden Codex Browser interaction/screenshot flows. Real foreground Tauri windows or native capture are opt-in only when Adrian asks or when the issue genuinely depends on native-window behavior.
- Do not delete or rewrite vendored DOCX packages without checking package path dependencies in `package.json` and `pnpm-lock.yaml`.
- Preserve user and other-agent changes.
- Thread context may be stale. Verify against code before making claims.

## GitHub, R2, And RightApps Automation

- GitHub API access is available through the Windows User environment variable `GH_TOKEN`.
- In PowerShell, load it into the current process with:

```powershell
$env:GH_TOKEN = [Environment]::GetEnvironmentVariable("GH_TOKEN", "User")
$env:GITHUB_TOKEN = $env:GH_TOKEN
```

- R2 releases run only through the tier-named `pnpm publish:patch:<os>` / `pnpm publish:update:<os>` scripts backed by `@rightkit/release`; never call a source file or app-local publisher directly.

- In PowerShell, load R2 and RightApps env into the current process before release upload/registration:

```powershell
$env:R2_ACCESS_KEY_ID = [Environment]::GetEnvironmentVariable("R2_ACCESS_KEY_ID", "User")
$env:R2_SECRET_ACCESS_KEY = [Environment]::GetEnvironmentVariable("R2_SECRET_ACCESS_KEY", "User")
$env:RIGHTAPPS_ADMIN_TOKEN = [Environment]::GetEnvironmentVariable("RIGHTAPPS_ADMIN_TOKEN", "User")
```

- Do not print, log, commit, or paste token values. It is fine to print boolean presence checks and API status codes.
- The token is intended for `adrdsouza/viewright` automation: repository metadata, Actions workflow dispatch/status, and Actions secret rotation.
- Hard rule: R2 publishing invokes `mac:dmg:notarized`. Stable installer/updater/manifest keys are overwritten and superseded release objects pruned; never retain versioned R2 release paths.
- Qwik SSR site/revenue context lives in `docs/GO-TO-MARKET.md`; `site/README.md` documents only the legacy static snapshot.

## Right Suite release contract

- Pull the workspace and this repo from `origin/main` before building.
- Use pinned `pnpm@11.12.0` and the published `@rightkit/release` CLI; never depend on a sibling/parent workspace path.
- Publishing requires an explicit `--tier patch|update`: patches are public to Free + Pro; feature updates are Pro-gated by the RightApps manifest. Packaging/signing never varies by tier.
- R2 is replace-only: one stable installer and one stable updater payload plus signature per OS. Never create versioned release keys or duplicate private updater copies; prune after publishing.
- macOS has `mac:dmg:signed` (branded, Developer ID signed, not notarized) and `mac:dmg:notarized` (also notarized and stapled); `mac:dmg` aliases signed. Every DMG mode deletes all intermediate `.app` bundles after the final DMG and runs LaunchServices cleanup. R2 publish always uses notarized.
- Canonical contract: `../docs/RIGHT-SUITE-UPDATE-TIER-ROUTING.md` (resolve from the studio workspace root).
