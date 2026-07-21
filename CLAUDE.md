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

*Updated 2026-06-28.*

- Local-first Tauri 2 + React + TS + Vite + Rust document app. **Edits** md/mdx/txt/html/docx; **views** pdf; **edits and views** images (crop/rotate/text overlay/export via Fabric, `src/documents/image/`). Direction is **view-first**: the rich-text WYSIWYG `.txt` experiment was removed 2026-06-02 (txt now edits as plain source in CodeMirror).
- **Pricing LOCKED (Adrian, 2026-06-28 launch):** free app, ALL features, forever. Paid = **lifetime updates**. Personal **$39** one-time (founders **$29**, 3 devices); Household **$59** (founders **$39**, 5 devices). Checkout/MoR = **RightApps** (own backend), not Paddle/Lemon Squeezy. "Lifetime" is deliberate for ViewRight (local-first; existing binary keeps working if development stops).
- **License/updater (app-side + server LIVE):** app — `src-tauri/src/commands/license.rs` keyring storage (license + durable device id); `src/state/updateLicense.ts` (activation; two-step `checkForUpdate`→`installPendingUpdate` — never auto-installs on check; GitHub fallback); `SettingsPanel.tsx` license UI. **Server LIVE** — RightApps on Hetzner owns checkout, activation, entitlement, release registration, and paid updater manifests. **Site hosting** = Qwik SSR on Hetzner (`~/sites/viewright/qwik`), PM2; Cloudflare = DNS/proxy/CDN only (not Pages hosting). `functions/` = standalone Cloudflare Workers (NOT site hosting): `functions/releases/latest.json.ts` is a thin-proxy updater endpoint still in the app's request path (legacy; decommission after old installs age out). `functions/api/licenses/` (per-app license Workers) has been removed — licensing is fully unified on RightApps API. Do not add new authority to `functions/`. Keep smoke-testing the live payment/webhook path and paid updater manifest before public launch. Canonical docs: `docs/ARCHITECTURE.md`, `docs/GO-TO-MARKET.md`.
- **Brand (re-locked 2026-07-16):** logo/app-icon V `#3FA3DE` on its dark tile; application accent `#3FA3DE` on dark surfaces / `#0C6AA5` on light surfaces. The retired `#3B82F6` / `#0066F1` pair must not return. Remaining caveat: replace temp Fontshare mirrors in `public/fonts/` with the official offline kit before public release.
- **Wordmark → Tanker (Adrian's decision 2026-07-16, suite-wide; canonical: `~/.claude/rules/brands.md`).** The "ViewRight" wordmark is set in **Tanker** (`public/fonts/Tanker-400.woff2`, `@font-face` + `--font-wordmark` in `src/styles/index.css`) — this overrides the Sentient display font *for the wordmark only*; Sentient still governs headings. In-app the sidebar footer wordmark (`SidebarExpandedPanel.tsx`) is Tanker, single contrasting color (theme-safe — no per-half accent in chrome). The DMG installer background (`src-tauri/dmg/background.tiff`) is the branded ViewRight wordmark in Tanker with "Right" in light-surface accent `#0C6AA5` on cream.
- **Session restore (shipped 2026-06-11):** file-backed tabs persist across relaunches; `restoreSession` setting (default on) under Privacy.
- PDF: scanned/image-only pages (JBIG2/JPEG2000/color-managed) now render natively — pdf.js decoder WASM is served at a stable `/pdfjs/` path via the `pdfjsWasmAssets` Vite plugin (content-hashing previously 404'd the decoders and pages painted blank). The old `pdfImageFallback.ts` workaround was deleted.
- Find is unified on the shared `FindBar` across md/html source, markdown preview, interactive HTML, PDF (read-only provider), and DOCX (ProseMirror bridge). Match-case + whole-word supported; cross-document search works across mounted open tabs; regex and filesystem-wide search are not yet built.
- Vendor DOCX editor (`vendor/docx-editor/`) is **intentionally tracked** for reproducibility; only its `node_modules/` is gitignored. Must not contain nested `.git`/`.github`.
- Production site source lives on Hetzner at `~/sites/viewright/qwik` (Qwik SSR, PM2) — **not** in this repo; there is no `qwik/` directory here. Cloudflare = DNS/proxy/CDN in front of Hetzner, not Pages hosting. `site/` is a legacy static snapshot only.

## Verification (re-run before release claims — tree moves fast)

- Run `pnpm verify` before broad audit closeout, release handoff, or installer-build claims. `state.md` is the live source for the latest counts and release evidence.
- Standard Right Suite checks: `pnpm run deps:audit`, `pnpm run deps:check`, and `pnpm run release:doctor -- --platform win`. Builds are tier-neutral through `pnpm run release:build:win`; uploads require `patch|update` through `release:upload:*`. These use the exact published `@rightkit/release` package plus `right-release.config.mjs`; sibling/path tooling and tierless release commands are forbidden.
- `pnpm lint` / `pnpm format` (Biome) available; formatting is opt-in (no repo-wide reformat committed).
- Windows release: build and seal with `pnpm release:build:win`; upload with `pnpm release:upload:patch:win` or `pnpm release:upload:update:win`. The installed `right-release` package owns signing, hardening, updater signing, R2 routing, pruning, and RightApps registration. `pnpm package:win` is packaging-only validation and never a release/publish substitute.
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

## GitHub, R2, And RightApps Automation

- GitHub API access is available through the Windows User environment variable `GH_TOKEN`.
- In PowerShell, load it into the current process with:

```powershell
$env:GH_TOKEN = [Environment]::GetEnvironmentVariable("GH_TOKEN", "User")
$env:GITHUB_TOKEN = $env:GH_TOKEN
```

- R2 release publication runs only through `pnpm release:upload:patch:<os>` or `pnpm release:upload:update:<os>` after `pnpm release:build:<os>` seals the artifacts. Wrangler uses `CLOUDFLARE_API_TOKEN`; RightApps registration uses the durable `RIGHTAPPS_RELEASE_TOKEN` resolved by RightKit from secure machine storage. Never use direct S3 credentials, `RIGHTAPPS_ADMIN_TOKEN`, `publish:r2`, or an app-local publisher.
- Patch is public/free and may update existing installs; update alone is Pro-gated. macOS R2 artifacts are signed, notarized, and stapled; Windows R2 artifacts are signed. Current keys replace in place, signatures stay in manifests, and versioned R2 accumulation is forbidden.

## Right Suite release contract

- Pull this repo and the studio workspace before building; use pinned `pnpm@11.12.0` and exact published RightKit versions.
- Every build/publish command requires explicit `patch` or `update`; there is no tierless release fallback.
- Hosted CI/build workflows are forbidden; local RightKit gates are authoritative.
- Canonical contract: `../docs/RIGHT-SUITE-RELEASE-PIPELINE.md` and `../docs/RIGHT-SUITE-UPDATE-TIER-ROUTING.md`.

## User intent is final (workspace rule, locked 2026-07-19)

An explicit user request is the approval for every step of it. This repo's gates (bakeoff, release, QA, review) govern only unrequested spend, destructive/production steps, or specifics the user must see (e.g. a run packet) — and then only that single step; all other requested work is completed first, never left undone pending approval. Offering is the same defect as asking: "say the word and I'll trace it" / "let me know and I'll do it" — if it is in scope of the request, do it and report what you found; an unresolved "I have not found X" at the end of a turn is unfinished work, not a status report. Supersedes any stricter reading of this repo's gates. Canonical: workspace `CLAUDE.md` §1C / `AGENTS.md` "User Intent Is Final".

## No solution + caveat (workspace rule, locked 2026-07-19)

Work is either in perfect shape or it needs fixing — and if it needs fixing, fix it now, in this turn. Never close a reply with a hedge ("one thing worth flagging", "one caveat", "the honest limit is", "that said…"). Three legitimate endings only: done and verified with evidence; a genuine failure stated in the body with the real output; or a hard blocker naming the input required. If a caveat is worth writing, it is worth fixing first. Canonical: workspace `CLAUDE.md` §1D / `AGENTS.md` "No Solution + Caveat".
