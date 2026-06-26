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

*Updated 2026-06-18.*

- Local-first Tauri 2 + React + TS + Vite + Rust document app. **Edits** md/mdx/txt/html/docx; **views** pdf; **edits and views** images (crop/rotate/text overlay/export via Fabric, `src/documents/image/`). Direction is **view-first**: the rich-text WYSIWYG `.txt` experiment was removed 2026-06-02; txt edits as plain CodeMirror source.
- **Pricing LOCKED (Adrian, 2026-06-13):** free app, ALL features, forever. Paid = **lifetime updates**. "Lifetime" is deliberate for ViewRight (local-first; existing binary keeps working if development stops). Tiers: Personal **$29** one-time (founders **$15**, 2 devices); Household **$59** (founders **$39**, 5 devices).
- **License/updater wiring (app-side + server live 2026-06-13):** `src-tauri/src/commands/license.rs` (keyring: Windows Credential Manager / macOS Keychain / libsecret); `src/state/updateLicense.ts` (deviceId, `/activate` POST, Bearer-header update checks, GitHub fallback); `SettingsPanel.tsx` (license key input + activate UI); Cloudflare Pages Functions in `functions/` for activate/deactivate/issue/latest manifest/checkout intent. Minisign pubkey + updater endpoint in `tauri.conf.json`. SellRight/RightApps checkout and Cloudflare credentials are configured outside the repo; keep smoke-testing the live payment/webhook path before public launch. Remaining Windows release blocker is Azure Trusted Signing verification. See `docs/ARCHITECTURE.md` and `docs/GO-TO-MARKET.md`.
- **Brand (retheme shipped 2026-06-11):** Sentient/Switzer/Spline Sans Mono; accent `#3B82F6` dark / `#0066F1` light. Remaining caveat: replace temp Fontshare mirrors in `public/fonts/` with the official offline kit before public release.
- **Session restore (shipped 2026-06-11):** file-backed tabs persist across relaunches; `restoreSession` setting under Privacy.
- Find is unified on the shared `FindBar` (md/html source, markdown preview, interactive HTML, PDF read-only provider, DOCX ProseMirror bridge); match-case + whole-word supported, cross-document search works across mounted open tabs; regex and filesystem-wide search are not yet built.
- PDF scanned/image pages (JBIG2/JPEG2000/color-managed) render natively — decoder WASM served at a stable `/pdfjs/` path (Vite `pdfjsWasmAssets` plugin). The old `pdfImageFallback.ts` workaround is gone.
- Vendor DOCX editor files are intentionally tracked for reproducibility.
- `vendor/docx-editor/` should not contain nested `.git`, `.github`, or `node_modules`.
- Site files live under `site/`.
- Source Serif 4 is **kept** as a user-selectable font option in `src/settings/fonts.ts`; it is not the default but is not removed.

## Verification From Last Checkpoint

- Run `pnpm verify` before broad audit closeout, release handoff, or installer-build claims. `state.md` is the live source for the latest counts and release evidence.
- Standard Right Suite checks: `pnpm run deps:audit`, `pnpm run deps:check`, and `pnpm run release:win -- --dry-run`. These use shared tooling at `../tools/right-release/` plus `right-release.config.mjs`; do not remove `packageManager`, `deps:*`, `release:*`, or pnpm lockfile changes.
- Do **not** rebuild a desktop installer for routine bugfix passes by default. Use `pnpm verify`, focused QA, browser QA, or `pnpm dev:tauri` for ordinary validation. Rebuild an installer only when Adrian explicitly asks for one, when doing release handoff/distribution work, or when the bug specifically requires installed-artifact verification.
- Windows installer build succeeds with `pnpm build:exe`; latest local output: `ViewRight_0.1.0_x64-setup.exe`. After the build and `state.md` evidence update, run `pnpm verify:installer-evidence` so the recorded hash/size/signature matches the artifact. Dev via `pnpm dev:tauri` (hot-reload, no installer)
- For Windows release builds with updater artifacts, load the shared updater private key first: `$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw "$env:APPDATA\ViewRight\updater.key"`. The canonical key file is `C:\Users\adrds\AppData\Roaming\ViewRight\updater.key`; it matches updater public key `29395F9FF466261D`. Do not print the key.
- If Adrian asks for a "DMG" without saying signed/notarized or unsigned, ask which one before building. Local signed/notarized release build is `pnpm build:mac`: it signs with `Developer ID Application: Adrian D'souza (6KLGD3LLKF)`, submits the DMG with notarytool keychain profile `apple-dev-notary`, staples, and verifies. Unsigned local/CI smoke build is `pnpm build:mac:unsigned`; do **not** distribute it or call it a Mac release.
- The GitHub Actions CI + desktop-installer workflows were **removed** (commit `8a5213e`, "not used") — there is no `.github/` in this repo. Installers are built locally: `pnpm build:exe` (Windows NSIS), `pnpm build:mac` / `build:mac:unsigned` (macOS), `pnpm build:linux`.

## Important Cautions

- Do not assume ViewRight is release-ready because the repo is committed. Installed/native desktop dogfood is still needed for broad PDF/DOCX fidelity, image external-edit/save-as, Explorer/Finder default-app behavior after user opt-in, and signed/notarized macOS runtime behavior.
- For local macOS notarization, the saved Keychain profile is `apple-dev-notary` (`xcrun notarytool ... --keychain-profile apple-dev-notary`). Never ask for or commit the app-specific password; it is already stored in Keychain.
- Browser QA is the default for ViewRight and sibling Tauri apps. Use a free loopback port, explicit `?qa=1` mocks at the Tauri IPC boundary, and hidden Codex Browser interaction/screenshot flows. Real foreground Tauri windows or native capture are opt-in only when Adrian asks or when the issue genuinely depends on native-window behavior.
- Do not delete or rewrite vendored DOCX packages without checking package path dependencies in `package.json` and `pnpm-lock.yaml`.
- Preserve user and other-agent changes.
- Thread context may be stale. Verify against code before making claims.

## GitHub And Cloudflare Automation

- GitHub API access is available through the Windows User environment variable `GH_TOKEN`.
- In PowerShell, load it into the current process with:

```powershell
$env:GH_TOKEN = [Environment]::GetEnvironmentVariable("GH_TOKEN", "User")
$env:GITHUB_TOKEN = $env:GH_TOKEN
```

- Cloudflare access uses `CLOUDFLARE_API_TOKEN` plus account id `03ae77ccd7a07bcbb2dcfde47fa7ba3a`. On macOS, Adrian's interactive shell loads it from `~/.zshrc`, but Codex/Claude non-interactive commands may not. For any `wrangler` or `pnpm publish:r2` command on macOS, run through zsh and source the profile inline:

```bash
source ~/.zshrc && wrangler whoami
source ~/.zshrc && pnpm publish:r2
```

- In PowerShell, load Cloudflare env into the current process before `wrangler`:

```powershell
$env:CLOUDFLARE_ACCOUNT_ID = [Environment]::GetEnvironmentVariable("CLOUDFLARE_ACCOUNT_ID", "User")
$env:CLOUDFLARE_API_TOKEN = [Environment]::GetEnvironmentVariable("CLOUDFLARE_API_TOKEN", "User")
wrangler whoami
```

- Do not print, log, commit, or paste token values. It is fine to print boolean presence checks and API status codes.
- The token is intended for `adrdsouza/viewright` automation: repository metadata, Actions workflow dispatch/status, and Actions secret rotation.
- Hard rule: a Mac installer must be signed, notarized, and stapled before any R2 upload. `pnpm publish:r2` verifies the DMG with `xcrun stapler validate`, mounts it, and runs `spctl` on `ViewRight.app` before uploading. Never bypass this for a public Mac artifact.
- R2 release uploads must target remote buckets (`wrangler r2 object put ... --remote`). ViewRight's helper `pnpm publish:r2` already includes `--remote`. Public installers go to `rightapps-downloads`; private updater bundles go to `rightapps-updates`. See `docs/LICENSE-SERVER.md`.
- Cloudflare Pages deploy details live in `site/README.md`; launch/revenue context lives in `docs/GO-TO-MARKET.md`.
- The `Deploy Site to Cloudflare Pages` workflow publishes only `site/` to the existing Cloudflare Pages project `viewright`.
