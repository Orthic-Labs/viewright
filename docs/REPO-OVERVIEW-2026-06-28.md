> Historical (2026-06-28). Current state: docs/ARCHITECTURE.md.

# ViewRight — Repo Overview · 2026-06-28

**Branch:** `main` · **Commit:** `a1cd2e2e` · Local-first Tauri 2 + React 19 + Rust desktop document viewer/editor supporting md, mdx, txt, html, docx, pdf, and image files.

---

## 1. Directory map

| Path | Kind | Purpose |
|---|---|---|
| `src/` | dir | All React/TypeScript frontend source |
| `src/app/` | dir | App shell: `App.tsx` (router + layout, 857 LOC), `Sidebar.tsx` (1274 LOC), `Toolbar.tsx`, `FindBar.tsx`, `CommandPalette.tsx`, `chrome.tsx`, hooks (`useDocuments.ts` 861 LOC, `useDocumentTabs.ts`, `useGlobalShortcuts.ts`, `useCrossDocSearch.ts`, etc.), and their tests |
| `src/documents/` | dir | Per-format editor/viewer modules (each self-contained: component + bridge + tests) |
| `src/documents/html/` | dir | HTML viewer/editor: `HtmlDocument.tsx` (828 LOC), `HtmlViewer.tsx` (451 LOC), `htmlBridgeScript.ts`, `htmlInteractive.ts`, `sourceMap.ts`, session types, find, navigation |
| `src/documents/markdown/` | dir | Markdown editor/preview: `MarkdownHybridEditor.tsx` (876 LOC, name vestigial), `MarkdownSplitPane.tsx`, `MarkdownView.tsx`, `CodeBlock.tsx`, `MermaidBlock.tsx`, `Outline.tsx`, PM serializer, footnotes, detectors |
| `src/documents/mdx/` | dir | MDX editor/preview: `MdxSplitPane.tsx`, `MdxPreviewFrame.tsx`, `mdxBridgeScript.ts` (566 LOC), `mdxCompiler.ts`, `mdxProtocol.ts`, `mdxResolver.ts`, runtime script |
| `src/documents/txt/` | dir | Plain-text CodeMirror editor: `TxtEditor.tsx` (1575 LOC), `CodeMirrorSourceEditor.tsx`, `LinkDialog.tsx`, `MarkdownSourceToolbar.tsx` |
| `src/documents/pdf/` | dir | PDF viewer: `PdfViewer.tsx`, `PdfThumbnails.tsx`, `PdfToolbar.tsx`, `PdfOutline.tsx`, `PdfPasswordPrompt.tsx`, loader/search/controls hooks; pdf.js WASM served at `/pdfjs/` |
| `src/documents/image/` | dir | Image editor/viewer: `ImageViewer.tsx`, `ImageViewerToolbar.tsx`, `ImageViewerStage.tsx`, Fabric text overlay, crop tool, native-edit helper, sibling-paging |
| `src/documents/docx/` | dir | DOCX editor: `DocxPane.tsx`, `ViewRightDocxToolbar.tsx`, eigenpal theme/adapter, vendor-upgrade guard, command bridge; uses `vendor/docx-editor/` |
| `src/state/` | dir | Shared app state: `tauriBridge.ts` (551 LOC, Tauri IPC dispatcher), `updateLicense.ts` (two-step update flow), `library.ts`, `contextMenu.ts`, `toastBus.ts`, `diagnostics.ts`, `motion.ts`, `recentUrls.ts`, `bridgeEvents.ts`, `browserQa.ts`, `errors.ts` |
| `src/settings/` | dir | Settings UI: `SettingsPanel.tsx` (913 LOC), `AppearanceMenu.tsx`, `fonts.ts`, `themes.ts`, `settings.tsx`; `sections/` contains split panel sections (About, Diagnostics, Editor, Privacy, Theme, Typography, Updates) |
| `src/settings/sections/` | dir | Per-section split-out components: `AboutSection.tsx`, `DiagnosticsSection.tsx`, `EditorSection.tsx`, `PrivacySection.tsx`, `ThemeSection.tsx`, `TypographySection.tsx`, `UpdatesSection.tsx` |
| `src/styles/` | dir | Global CSS: `index.css`, `chromeContrast.test.ts` |
| `src/shims/` | dir | Test shims: `setupDom.ts`, `nodeStream.ts` |
| `src/test/` | dir | Shared test utilities and browser-dep stubs |
| `src/platform.ts` | file | `isMac()` OS detection via `userAgentData.platform` → `navigator.platform` fallback (function, not hook) |
| `src/main.tsx` | file | React entry point |
| `src/releaseTruth.test.ts` | file | (Untracked) Release-truth contract tests |
| `src-tauri/` | dir | Rust/Tauri backend |
| `src-tauri/Cargo.toml` | file | Rust package manifest; `edition = "2021"`, `tauri = { version = "2", ... }` |
| `src-tauri/Cargo.lock` | file | Locked Rust dependency tree |
| `src-tauri/tauri.conf.json` | file | Main Tauri config: identifier `app.viewright`, updater endpoint + shared pubkey (key id `29395F9FF466261D`), DevTools feature |
| `src-tauri/tauri.windows.conf.json` | file | Windows bundle: targets `["nsis"]` |
| `src-tauri/tauri.macos.conf.json` | file | macOS bundle: universal binary targets |
| `src-tauri/tauri.linux.conf.json` | file | Linux bundle config |
| `src-tauri/build.rs` | file | Tauri build script |
| `src-tauri/src/` | dir | Rust source root |
| `src-tauri/src/lib.rs` | file | Crate root; registers Tauri commands |
| `src-tauri/src/main.rs` | file | Binary entry point |
| `src-tauri/src/commands.rs` | file | Command dispatcher |
| `src-tauri/src/commands/` | dir | Per-domain commands: `document_io.rs`, `dialogs.rs`, `external.rs`, `library.rs`, `license.rs`, `print.rs`, `system_fonts.rs`, `clipboard.rs`, `html_assets.rs`, `apple_script.rs`, `common.rs`, and test modules |
| `src-tauri/src/documents.rs` | file | File-type detection: `TEXT_EXTENSIONS`, `OPENABLE_EXTENSIONS`, `openable_extensions()` (573 LOC) |
| `src-tauri/src/documents/` | dir | Rust document submodule (`tests.rs`) |
| `src-tauri/src/path_broker.rs` | file | Path broker logic (472 LOC) |
| `src-tauri/src/path_broker/` | dir | Path broker submodule (`tests.rs`) |
| `src-tauri/src/persistence.rs` | file | Session/state persistence (with submodule `tests.rs`) |
| `src-tauri/src/persistence/` | dir | Persistence submodule |
| `src-tauri/src/error.rs` | file | Shared error types |
| `src-tauri/src/watcher.rs` | file | File-system watcher (change notifications) |
| `src-tauri/src/context_menu.rs` | file | Native context-menu commands |
| `src-tauri/src/traffic_lights.rs` | file | macOS traffic-light positioning |
| `src-tauri/src/app_lifecycle.rs` | file | App lifecycle hooks |
| `src-tauri/src/binary_stream.rs` | file | Binary streaming helper |
| `src-tauri/src/webview_idle.rs` | file | WebView idle detection |
| `src-tauri/capabilities/` | dir | Tauri capability JSON (`default.json`) |
| `src-tauri/icons/` | dir | App icon set (png/icns/ico) |
| `src-tauri/migrations/` | dir | SQLite migration files (session persistence) |
| `src-tauri/gen/` | dir | Tauri-generated Android/iOS stubs (unused in this app) |
| `src-tauri/windows/` | dir | Windows-specific resources (NSIS scripts, icon) |
| `functions/` | dir | Cloudflare Workers: thin-proxy + license endpoints (legacy; being decommissioned) |
| `functions/_lib/` | dir | Worker shared lib: `cors.ts`, `rateLimit.ts`, `responses.ts` |
| `functions/api/` | dir | Worker API routes: `checkout/intent.ts` (retired; 303 redirect to RightApps checkout). `licenses/` subdir removed — per-app license Workers deleted, authority moved to RightApps API on Hetzner. |
| `functions/releases/` | dir | `latest.json.ts` — thin proxy to RightApps release API (live, legacy; still in app request path) |
| `functions/test/` | dir | Worker integration tests |
| `workers/` | dir | Additional Cloudflare Workers |
| `workers/waitlist/` | dir | Standalone Cloudflare Worker for email waitlist signups (NOT site hosting). `wrangler.toml` is deleted in the working tree but the Worker source is kept — legacy candidate to decommission after waitlist is closed or migrated. |
| `vendor/` | dir | Vendored packages tracked in-repo for reproducibility |
| `vendor/docx-editor/` | dir | Vendored DOCX editor library (eigenpal-based); `node_modules/` inside is gitignored |
| `docs/` | dir | Project documentation |
| `docs/ARCHITECTURE.md` | file | Canonical architecture, file authority, release surfaces (modified in working tree) |
| `docs/FEATURES.md` | file | Feature scope and known caveats |
| `docs/GO-TO-MARKET.md` | file | Pricing, checkout, launch strategy |
| `docs/SIGNING.md` | file | macOS notarization + Windows signing runbooks (modified) |
| `docs/LICENSE-SERVER.md` | file | License server integration doc |
| `docs/RIGHTAPPS-INTEGRATION.md` | file | RightApps backend integration |
| `docs/COMPETITORS.md` | file | Competitive analysis |
| `docs/EIGENPAL_UPGRADE.md` | file | DOCX vendor upgrade procedure |
| `docs/HTML_SECURITY_INVARIANTS.md` | file | Security constraints for HTML sandboxing |
| `docs/MARKET-PLACEMENT.md` | file | Market positioning |
| `docs/MOAT-AND-DISRUPTION.md` | file | Strategic moat analysis |
| `docs/MARKET-PLACEMENT.md` | file | Positioning notes |
| `docs/MAC-RELEASE-HANDOFF.md` | file | macOS release handoff checklist |
| `docs/README.md` | file | Documentation index |
| `docs/launch/` | dir | Launch assets (e.g., `assets/`) |
| `docs/plans/` | dir | In-flight design plans: prosemirror three-phase editor, HTML theme change performance, audit decomposition refactor, edits render isolation, app-website design polish |
| `scripts/` | dir | Build, QA, release, and verification scripts (Node .mjs + bash) |
| `tasks/` | dir | Ephemeral agent task notes (`lessons.md`) |
| `samples/` | dir | Sample documents for dogfooding (headings.md, inject.txt, latin1.txt, interactive-link-test.html) |
| `dogfood-fixtures/` | dir | Fixture files for dogfood testing |
| `artifacts/` | dir | QA screenshots and interaction-evidence images; macOS unsigned builds |
| `.audit/` | dir | Audit run archives + manual jscpd/semgrep outputs + `AUDIT-VALIDATION-2026-06-28.md` |
| `release-artifacts/` | dir | Build artifact outputs (gitignored binaries) |
| `dist/` | dir | Vite build output (gitignored from source) |
| `dist-mac/` | dir | macOS distribution build output |
| `index.html` | file | Vite entry HTML |
| `vite.config.ts` | file | Vite config: `pdfjsWasmAssets()` plugin, chunk splitting, CodeMirror externals |
| `tsconfig.json` | file | TypeScript project config |
| `biome.json` | file | Biome lint/format config |
| `knip.json` | file | Knip dead-export config |
| `package.json` | file | Root package manifest; all scripts (dev, build, verify, release, qa) |
| `pnpm-lock.yaml` | file | Lockfile |
| `pnpm-workspace.yaml` | file | pnpm workspace definition |
| `right-release.config.mjs` | file | Right Suite release pipeline config (app-specific, calls `../tools/right-release/release.mjs`) |
| `LICENSE.md` | file | License (commercial) |
| `PRODUCT.md` | file | Product brief |
| `README.md` | file | Project readme (modified) |
| `ROADMAP.md` | file | (Untracked) Product roadmap |
| `AGENTS.md` | file | Codex agent instructions (mirrors CLAUDE.md) |
| `CLAUDE.md` | file | Claude Code instructions (modified) |
| `docs/audit/SITE_AUDIT_2026-06-28.md` | file | Site audit report generated 2026-06-28 |
| `state.md` | file | Live session state log (126 KB; primary ground truth) |
| `docs/dogfood/MARKDOWN-HYBRID-COVERAGE-DOGFOOD.md` | file | Markdown hybrid editor feature coverage dogfood |
| `docs/dogfood/MARKDOWN-HYBRID-PARITY-DOGFOOD.md` | file | Markdown hybrid parity dogfood |
| `docs/dogfood/MDX-COVERAGE-DOGFOOD.mdx` | file | MDX coverage dogfood file |
| `docs/dogfood/MDX-COVERAGE-CHILD.mdx` | file | MDX import child fixture |
| `docs/dogfood/MDX-COVERAGE-IMPORT.tsx` | file | MDX import component fixture |
| `ViewRight_0.1.3_x64-setup.exe` | file | Latest Windows installer artifact (repo root, replaces after each build) |
| `$pdf` | file | Stray temp file at repo root (can be deleted) |

---

## 2. Stack & build

| Axis | This repo | Suite standard (2026-06-28) | Match? |
|---|---|---|---|
| react / react-dom | `^19.2.7` | `19.2.7` | match |
| vite | `^8.1.0` | `8.1.0` | match |
| typescript | `^6.0.3` | `6.0.3` | match |
| @tauri-apps/api | `^2.11.1` | `2.11.1` | match |
| @tauri-apps/cli | `^2.11.3` | `2.11.3` | match |
| Tauri Rust | `tauri = { version = "2", features = ["devtools"] }` | tauri 2.x | match |
| Rust edition | `edition = "2021"` | 2021 | match |
| release:mac script | `node ../tools/right-release/release.mjs --platform mac` | `../tools/right-release/release.mjs` | match |
| release:win script | `node ../tools/right-release/release.mjs --platform win` | `../tools/right-release/release.mjs` | match |
| release config | `right-release.config.mjs` present at root | required | match |
| Updater pubkey | `dW50cnVzdGVkIG...` → key id `29395F9FF466261D` (`tauri.conf.json`) | key id `29395F9FF466261D` | match |
| Updater endpoint | `https://viewright.cc/releases/latest.json` (CF Worker thin-proxy) | direct `rightapps-updates` R2 bucket URL | **partial** — intentional legacy proxy (see P2 below) |
| windows.installMode | Not set in `tauri.conf.json` or `tauri.windows.conf.json`; NSIS packaging handled by `scripts/build-windows-nsis.mjs` | `"passive"` in `plugins.updater.installMode` | **stray** — installMode not explicitly wired; NSIS installer behavior is passive by default but not declared |
| Cross-platform OS confs | `tauri.{windows,macos,linux}.conf.json` all present | per-OS `tauri.<os>.conf.json` | match |
| OS detection hook | `src/platform.ts` exports `isMac(): boolean` (function) | `usePlatform()` React hook | **partial** — functional equivalent, non-hook shape |

**Release pipeline (right-release.config.mjs):**
- Mac: `pnpm run build:mac` (notarized via `scripts/build-mac-notarized.sh` → `Developer ID Application: Adrian D'souza (6KLGD3LLKF)`, notarytool profile `apple-dev-notary`) then `pnpm run release:upload:patch:mac` (RightKit `publish-update`)
- Windows: `pnpm run build:exe` (RightKit sealed release pipeline; its configured target runs `check-release-truth.mjs` + the NSIS script + `copy-installer.mjs`) then `pnpm run release:upload:patch:win` (RightKit `publish-update`)
- R2 upload: public installer to `rightapps-downloads`; private updater bundle to `rightapps-updates`

**Verification gate (`pnpm verify`):** TypeScript noEmit → Biome lint → Vitest → regression guards → Vite build → site preflight → cargo fmt/check/test/clippy.

---

## 3. Changes applied this pass

**FIX 1 (ra-022 / ra-023 — dangling `site/index.html` reference to deleted `site/site.js`):**

Re-read disk: `site/` directory does NOT exist at HEAD (`a1cd2e2e`). Commit `a1cd2e2e` "chore: remove marketing site from repo (moved to rightapps)" deleted the entire `site/` directory tree. `git status` shows no `site/` entries. No `site/index.html` on disk.

**Verdict: STALE — no edit required, no file to fix.**

No files were edited this pass.

| File | Action | Validation |
|---|---|---|
| (none) | FIX 1 skipped — site/ already removed from repo at HEAD | N/A |

---

## 4. Known gaps & worklist

### P0 — Broken working-tree state (fix before any release)

| Item | Finding | Evidence | Owner |
|---|---|---|---|
| **RESOLVED (verified 2026-07-04):** `ROADMAP.md` is now tracked as the replacement for the deleted `TODO.md`. | ra-002 | `git ls-files` includes `ROADMAP.md` | Closed |
| `scripts/check-release-truth.mjs` and `src/releaseTruth.test.ts` are untracked while the doc that references them (`docs/SIGNING.md`) is already staged/modified. Commit both files before docs. | ra-003 | `git status`: `?? scripts/check-release-truth.mjs`, `?? src/releaseTruth.test.ts`, `M docs/SIGNING.md` | Routine commit |
| `docs/ARCHITECTURE.md` is modified in working tree but not committed. Sync it to reflect the active decomposition refactor. | ra-001 | `git status`: `M docs/ARCHITECTURE.md` | Routine commit |
| `workers/waitlist/wrangler.toml` is deleted in git status. Worker source is kept (see directory map). Commit the wrangler.toml deletion to match current state, or restore it when redeploying the waitlist Worker. | ra-024 | `git status`: `D workers/waitlist/wrangler.toml` | Routine commit |

### P1 — Structural debt (owner-led, do NOT interfere with in-flight refactor)

| Item | Finding | Evidence | Note |
|---|---|---|---|
| **God-module decomposition — REFACTOR IN FLIGHT.** `App.tsx` 857 LOC, `Sidebar.tsx` 1274 LOC (working tree 883 LOC), `useDocuments.ts` 861 LOC, `TxtEditor.tsx` 1575 LOC, `SettingsPanel.tsx` 913 LOC (sections/ split already in progress). Active plan: `docs/plans/2026-06-28-audit-decomposition-refactor.md`. Do NOT modify these files outside of the active refactor branch. | ra-004, ra-007, ra-008, ra-010 | Working tree shows 36+ modified/untracked files including `Sidebar.test.tsx` shrunk from 1333→883 LOC; `src/settings/sections/` split out | P1, owner-led |
| Add CI (`.github/workflows/`) with size-budget and duplication gates (block files >600 LOC, jscpd >5 clone pairs). | ra-028 | No `.github/` in repo | P1 |

### P2 — Design and naming debt

| Item | Finding | Evidence | Note |
|---|---|---|---|
| **Updater endpoint is a CF Worker proxy, not direct R2 (intentional deviation).** `tauri.conf.json` `plugins.updater.endpoints` = `["https://viewright.cc/releases/latest.json"]`. Suite standard calls for direct `rightapps-updates` R2 bucket URL. The proxy is live and functional (`functions/releases/latest.json.ts`): thin-proxy to RightApps API. CLAUDE.md notes "legacy; decommission after old installs age out." Do not change until legacy installs age out. | Stray flag | `tauri.conf.json:37`, `functions/releases/latest.json.ts` | P2, intentional/tracked deviation |
| **Document-type editors lack a uniform adapter contract.** Six sibling editors (`TxtEditor.tsx`, `MarkdownHybridEditor.tsx`, `HtmlDocument.tsx`, `PdfViewer.tsx`, `ImageViewer.tsx`, `HtmlViewer.tsx`, `DocxPane.tsx`) each ship their own bridge scripts and toolbars with no shared `DocumentAdapter` interface (`mount/unmount/serialize/bridge`). Introducing this would unify `DocumentRouter.tsx` dispatch and make adding new formats safe. | ra-005 | `src/documents/*/` directory structure; confirmed by dir scan | P2, design improvement |
| **`MarkdownHybridEditor.tsx` name is vestigial.** "Hybrid" no longer describes behavior; `MarkdownSplitPane.tsx` now owns layout. Rename to `MarkdownEditor.tsx`. | ra-013 | File exists at 876 LOC | P2 |
| **`state/bridge.ts` name was too generic — RESOLVED.** File has since been renamed to `src/state/tauriBridge.ts`, coexisting more clearly with `htmlBridgeScript.ts`, `mdxBridgeScript.ts`, `htmlInteractiveProtocol.ts`. | ra-015 | `src/state/tauriBridge.ts` 551 LOC | Resolved |
| **`HtmlDocument.tsx` vs `HtmlViewer.tsx` naming collision.** Two files share the "html" prefix with distinct roles (interactive editor vs static viewer) and inconsistent bridge module naming. | ra-014 | `src/documents/html/` | P2 |
| **`platform.ts` is a function, not a React hook.** Suite canonical pattern is `usePlatform()` returning `{ isMac, isWindows }`. Current `isMac(): boolean` is functionally equivalent but diverges in shape. | Stray flag | `src/platform.ts` | P2 |
| **`windows.installMode` not explicitly declared.** Suite standard requires `"passive"` in `plugins.updater.installMode`. Currently relying on NSIS default behavior. Explicitly wire `installMode: "passive"` in `tauri.conf.json` or `tauri.windows.conf.json`. | Stray flag | `tauri.conf.json`, `tauri.windows.conf.json` | P2 |
| **`$pdf` stray file at repo root.** 595-byte temp file; should be deleted or gitignored. | — | `ls D:/Claude/viewright` | P2 |
| **`ViewRight_0.1.3_x64-setup.exe` at repo root** (7.9 MB binary). Gitignored or intentionally tracked? Confirm and add to `.gitignore` if not intentional. | — | `ls D:/Claude/viewright` | P2 |

### OUT-OF-SCOPE (do not act on)

- HeardRight wake-word Phase F Rust port — different repo
- MailRight updater key — different repo
- Vendure production DB writes — hard-blocked
- Active decomposition refactor files — do not modify; refactor is in-flight per `docs/plans/2026-06-28-audit-decomposition-refactor.md`

---

## 5. Audit status

The latest audit report (`D:/Claude/viewright/.audit/2026-06-28T07-12-31-852Z/audit-report.md`) was run against commit `33d3bf5070`. HEAD is now `a1cd2e2e` (one commit ahead: "chore: remove marketing site from repo"). The audit findings validated in `AUDIT-VALIDATION-2026-06-28.md` remain accurate for structural and code findings; ra-022/ra-023 (site/ dangling reference) are now **STALE** — the entire `site/` directory was removed in the latest commit. All other confirmed findings hold. The audit report is **partially stale** (site/ findings resolved; all app-src and worklist findings still current).
