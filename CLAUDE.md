# ViewRight Project Memory

ViewRight lives at `D:\Claude\viewright`.

## Workspace Rules

This repo lives inside Adrian's `D:\Claude` workspace. For Claude Code, read
and apply `D:\Claude\CLAUDE.md` before substantial work; this file adds
ViewRight-specific rules and does not replace the studio rules. Codex uses
`AGENTS.md`, which points at `D:\Claude\AGENTS.md`.

Current checkpoint: latest `main` — **always verify the working tip with `git log -1 --oneline`** (doc-sync commits land after code, so any hash written here is a milestone, not the tip). The canonical local release/audit gate is `pnpm verify`; it runs TypeScript, Vitest, regression guards, Vite build, site preflight, Rust fmt/check/test/clippy, and production dependency audit. Re-run it before release claims; counts move with audit regressions.

> **Working tree note (2026-06-04):** source/workflow changes are committed and pushed. Run `git status --short` before editing; local build outputs and user files may still appear as untracked.

## Ground Truth

- Check `state.md` first for current app state and pending work.
- Check `docs/README.md` for the canonical documentation index.
- Check `docs/ARCHITECTURE.md` for current app architecture, file authority, licensing, and release surfaces.
- Check `docs/FEATURES.md` for current feature scope and known caveats.
- Check `docs/GO-TO-MARKET.md` before making pricing, launch, checkout, or public-claim changes.
- `AGENTS.md` mirrors this file for non-Claude agents.

## Current Status

*Updated 2026-06-18.*

- Local-first Tauri 2 + React + TS + Vite + Rust document app. **Edits** md/mdx/txt/html/docx; **views** pdf; **edits and views** images (crop/rotate/text overlay/export via Fabric, `src/documents/image/`). Direction is **view-first**: the rich-text WYSIWYG `.txt` experiment was removed 2026-06-02 (txt now edits as plain source in CodeMirror).
- **Pricing LOCKED (Adrian, 2026-06-13):** free app, ALL features, forever. Paid = **lifetime updates** (pay once). **Personal $29 (founders $15) / 2 devices · Household $59 (founders $39) / 5 devices.** Launch model = **founders presale**. Checkout/MoR = **SellRight/RightApps** (own backend), not Paddle/Lemon Squeezy. "Lifetime" is deliberate for ViewRight (local-first, zero per-user marginal cost; binary keeps working if dev stops).
- **License/updater (app-side + server LIVE 2026-06-13):** app — `src-tauri/src/commands/license.rs` keyring storage (license + durable device id); `src/state/updateLicense.ts` (activation; two-step `checkForUpdate`→`installPendingUpdate` — never auto-installs on check; GitHub fallback); `SettingsPanel.tsx` license UI. **Server LIVE** — Cloudflare Pages Functions in `functions/`: `/api/licenses/activate` (seat enforcement), `/deactivate`, `/issue` (SellRight→server, secret-gated `LICENSE_ISSUE_SECRET`), `/releases/latest.json` (token-gated Tauri manifest). KV namespace `LICENSES`. SellRight/RightApps checkout and Cloudflare credentials are configured outside the repo; keep smoke-testing the live payment/webhook path before public launch. Remaining Windows release blocker is Azure Trusted Signing verification. Canonical docs: `docs/ARCHITECTURE.md`, `docs/GO-TO-MARKET.md`.
- **Brand (retheme shipped 2026-06-11):** Sentient (display) / Switzer (body) / Spline Sans Mono; accent `#3B82F6` dark / `#0066F1` light. Remaining caveat: replace temp Fontshare mirrors in `public/fonts/` with the official offline kit before public release.
- **Session restore (shipped 2026-06-11):** file-backed tabs persist across relaunches; `restoreSession` setting (default on) under Privacy.
- PDF: scanned/image-only pages (JBIG2/JPEG2000/color-managed) now render natively — pdf.js decoder WASM is served at a stable `/pdfjs/` path via the `pdfjsWasmAssets` Vite plugin (content-hashing previously 404'd the decoders and pages painted blank). The old `pdfImageFallback.ts` workaround was deleted.
- Find is unified on the shared `FindBar` across md/html source, markdown preview, interactive HTML, PDF (read-only provider), and DOCX (ProseMirror bridge). Match-case + whole-word supported; cross-document search works across mounted open tabs; regex and filesystem-wide search are not yet built.
- Vendor DOCX editor (`vendor/docx-editor/`) is **intentionally tracked** for reproducibility; only its `node_modules/` is gitignored. Must not contain nested `.git`/`.github`.
- Site files live under `site/` (privacy + terms pages exist; deploy publishes only `site/`; see `site/README.md` and `docs/GO-TO-MARKET.md` for launch/deploy context).

## Verification (re-run before release claims — tree moves fast)

- Run `pnpm verify` before broad audit closeout, release handoff, or installer-build claims. `state.md` is the live source for the latest counts and release evidence.
- Standard Right Suite checks: `pnpm run deps:audit`, `pnpm run deps:check`, and `pnpm run release:win -- --dry-run`. These use shared tooling at `../tools/right-release/` plus `right-release.config.mjs`; do not remove `packageManager`, `deps:*`, `release:*`, or pnpm lockfile changes.
- `pnpm lint` / `pnpm format` (Biome) available; formatting is opt-in (no repo-wide reformat committed).
- Windows installer: `pnpm build:exe` (= `tauri build --bundles nsis` + `scripts/copy-installer.mjs`, copies `ViewRight_<ver>_x64-setup.exe` to repo root). After the build and `state.md` evidence update, run `pnpm verify:installer-evidence` so the recorded hash/size/signature matches the artifact. Dev: `pnpm dev:tauri` (hot-reload, no installer).
- macOS DMG rule: if Adrian asks for a "DMG" without saying signed/notarized or unsigned, ask which one before building. `pnpm build:mac` runs `scripts/build-mac-notarized.sh`, signs with `Developer ID Application: Adrian D'souza (6KLGD3LLKF)`, notarizes through notarytool Keychain profile `apple-dev-notary`, staples, and verifies. `pnpm build:mac:unsigned` runs `scripts/build-mac-unsigned.sh` for local/CI smoke only; never label it a release.

## 2026-06-04 session (find/UX polish + cheap-wins backlog + dev baseline — committed)

See `state.md` 2026-06-04 block for detail. Highlights: HTML find highlight rewritten to span-wrap (Chrome-tight, not `::highlight` line-box); source font size made deterministic via global `data-vr-density` CSS (was flaky CodeMirror theme injection → 16px fallback); keyboard backlog (Ctrl+Tab, Ctrl+1–9, Ctrl+Shift+T, Ctrl+E, Ctrl+0, Alt+Z, F3/Shift+F3, `?` help); toast + aria-live system; sidebar tab filter; skip-to-content; cold-start splash + early window-show; drag-drop diagnostics; dev baseline (Biome + CI fmt/clippy gates); dead-export removal. Find now span-highlights HTML; markdown preview stays on `::highlight` (React DOM).

## 2026-06-02/03 session (audit + PDF fix + UI polish — committed)

- **PDF wasm fix.** `vite.config.ts` gained `pdfjsWasmAssets()` serving `jbig2/openjpeg/qcms` decoders at `/pdfjs/` (dev middleware + build emit); `PdfViewer.tsx` uses `wasmUrl: "/pdfjs/"`. Deleted `src/documents/pdf/pdfImageFallback.ts` + its callers in `PdfViewer.tsx`/`PdfThumbnails.tsx`.
- **View-only de-scope cleanup.** Deleted the dead rich-text `.txt` cluster: `ViewRightTextEditor.tsx`, `RichTextToolbar.tsx`, `richTextMarkdown.ts`, `useRichTextSearch.ts`, `sanitize.test.ts`, `src/types/turndown-plugin-gfm.d.ts`. Dropped deps `marked`, `turndown`, `turndown-plugin-gfm`, `@types/turndown` and their Vite chunk/optimizeDeps entries. **Kept `LinkDialog.tsx`** — still used by the live CodeMirror editor.
- **Security.** Shiki and KaTeX output are `DOMPurify.sanitize`d. Interactive HTML `postMessage` and the live-preview `allow-same-origin` sandbox choice were re-audited and documented in code/tests; the opaque-origin interactive iframe still does not use `allow-same-origin`.
- **Minimal premium UI pass.** Settings now uses first-level Theme, Typography, Editor, Privacy, and About sections. Toolbar/find/settings controls gained accessible labels, hover/focus/pressed states, pointer cursors, and settings dialog keyboard containment.
- Full audit findings (doc drift, dead code, naming, architecture, security) were triaged; applied changes are committed through `bfe516c`.

## Important Cautions

- Do not assume ViewRight is release-ready because the repo is committed. Installed/native desktop dogfood is still needed for broad PDF/DOCX fidelity, image external-edit/save-as, Explorer/Finder default-app behavior after user opt-in, and signed/notarized macOS runtime behavior.
- For local macOS notarization, use the saved Keychain profile `apple-dev-notary`; do not request, print, or commit the app-specific password.
- Do not delete or rewrite vendored DOCX packages without checking package path dependencies in `package.json` and `pnpm-lock.yaml`.
- Preserve user and other-agent changes; only `git add` files you modified.
- Thread context may be stale. Verify against code before making claims.
- Source Serif 4 is **kept** as a user-selectable font option in `src/settings/fonts.ts`; it is not the default but is not removed.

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
- Hard rule: a Mac installer must be signed, notarized, and stapled before any R2 upload. `pnpm publish:r2` verifies the DMG with `xcrun stapler validate`, mounts it, and runs `spctl` on `ViewRight.app` before uploading. Never bypass this for a public Mac artifact.
- R2 release uploads must target remote buckets (`wrangler r2 object put ... --remote`). ViewRight's helper `pnpm publish:r2` already includes `--remote`. Public installers go to `rightapps-downloads`; private updater bundles go to `rightapps-updates`. See `docs/LICENSE-SERVER.md`.
