# ViewRight State
> **Update 2026-11-03 (Adrian's ruling):** the only test surface is e2e journeys on the installed build, on real data with snapshot/restore. Removed 2026-11-03: all Vitest files, Rust `#[test]`s (unit tests), `scripts/qa-*.mjs` browser journeys and `qa:browser`, the PDF bench (`pdf_bench.rs`, `bench-native`), `qa-e2e/tests/upgrade.rs` and `fixtures/schema-v1.sql`, dev/debug builds, test-mode features and fixture databases. References below to those suites, files or builds describe the pre-2026-11-03 state, not current practice.

Last updated: 2026-12-23

This file is a running log, newest first. Only the first sections describe the present; sections below them are dated history. Current source version: 0.1.167 (`package.json:3`). The last releases recorded as published are macOS 0.1.111 (section "0.1.111 mac patch") and Windows 0.1.43 (section "Windows 0.1.43"; a 0.1.84 installer was also uploaded to a versioned R2 path). Whether later builds are live is not recorded here.

## 23 December 2026: release work, not published

- Source 0.1.167 on `main` now uses the shared document packages with the new look. Last published: macOS 0.1.111 and Windows 0.1.43.
- Release audit: 123 of 141 findings fixed, 18 kept with reasons (`docs/audit/2026-12-23-release-audit-leftovers.md`).
- Build of `9e87b043`, all five parts passing: Mac (390 s of work) and Windows (907 s of work).
- Mac installer from `9e87b043`, signed, notarised, stapled and accepted by Gatekeeper: `ViewRight_0.1.166_universal.dmg`, 38,700,789 bytes, SHA-256 `93ae483d3b4ce7ee3ddd7df215fa8bca3ce8f9f9c252257af915a9f457e563df`, seal `viewright-0.1.166-9e87b043`. Not published. The packaged app itself was not opened; the journeys ran in a test build of `0a756af7`.
- Windows installer from the same commit, Authenticode valid, checked on the Dell: `ViewRight_0.1.166_x64-setup.exe`, 15,618,080 bytes, SHA-256 `941d8f552c229ec43a68f3b269675cc0bcf60f74b838947b7edc18b856b179ef`. Not published, not installed, not opened.
- Do not open 0.1.166 on a computer whose `%APPDATA%\ViewRight` holds a signing key: the first launch copies that whole folder into the new one (`src-tauri/src/r2_upgrade.rs`, `migrate_at_launch`, no exclusions). The Dell is one. Windows journeys are blocked by this and by the credential snapshot (bogusyogi/rightkit#1552).
- What was checked, per platform: `docs/qa/ACCEPTANCE.md`.
- Mac checks run in a signed test build on sample files, with the app's real data restored and compared after every session.
- Library advisories: none left in what ships. The gate does not check them; run `pnpm audit --prod` and compare the Rust locks with RustSec before each release.
- The old test path (`src-tauri/qa-e2e`, feature `qa-native`) stays until `viewright-dev` is qualified on Windows too (#393).
- Not done: Windows checks, the upgrade from the published versions, and publication.

## Owed checks reconciled 2026-10-12

Each "owed", "pending", "not yet", "unverified" or dogfood item below is listed with its state.md line numbers. Status key: **a** = covered by an automated journey or real-app scenario on a debug or browser build, so installed verification is still owed; **b** = still owed (partly closed where noted); **c** = no longer applicable or superseded, with the evidence given. Log entries below are unchanged. Evidence paths are relative to the repository root.

| # | Item | state.md line(s) | Status | Evidence |
|---|---|---|---|---|
| 1 | Windows real-app PDF edit "not passed" (sidebar freeze under the QA home) | 34 | c | PENDING.md #12 and #35: PDF edit, shell and formats pass on the Dell, debug `qa-native` build (`src-tauri/qa-e2e/tests/pdf_edit.rs`, `shell.rs`, `formats.rs`) |
| 2 | Installed-package acceptance on Mac and Windows; "installed native ... not run" | 35, 53, 65 | b | STATUS.md acceptance table, "Both" row ("None (RightKit ledger #56)"); PENDING.md #11 and #13 |
| 3 | Mac port dev build "dropped ... not re-run" | 36 | c | PENDING.md #7: Mac dev build of the current source installed 2026-10-12 01:03 from `a923d720` |
| 4 | Dell dev build reported as 0.1.165 from `ebcf0feb` (installed 2026-10-11 02:27) | 36 | c | PENDING.md #9: reinstalled 2026-10-12 01:07 from `a923d720` |
| 5 | 2026-10-12 Mac and Dell dev installs not opened or checked; Tabs and Explorer redesign "not yet installed" | 36, 67 | b | PENDING.md #7, #8, #9 ("not opened or checked after install"); #8 rests on debug real-app and browser evidence only |
| 6 | Sidebar freeze fix "not yet proven by a journey run" | 38 | a | `scripts/qa-sidebar-native-e2e.mjs#runExplorerLargeFolder`; `docs/TESTING.md` "Sidebar large-folder journey"; shell scenario passes on Mac and Dell (PENDING.md #33, #35). Hidden Chrome does not reproduce the freeze (TESTING.md). Installed proof still owed (row 2) |
| 7 | TXT lifecycle flake and browser navigation timeouts (fix had "one full green run each") | 39 | c | STATUS.md: full front-end suite green at `0b62e053` (2026-10-12 01:00, 14 suites, 353 journeys, 0 failed); PENDING.md #3, #4. Browser harness only; no installed check applies |
| 8 | `rightkit-pdf` 0.2.0 hostile-file risk in "Edit PDF text"; 0.2.1 held by RightKit | 28, 40, 41 | b | PENDING.md #5 (blocked on RightKit 0.2.1); STATUS.md "Blocked" and "Defects" tables |
| 9 | Browser QA helper module "Not started" | 30 | b | STATUS.md "Waiting on npm publish": adoption waits for `@rightkit/qa` 0.4.8 on the registry. The line 30 wording is stale |
| 10 | Shell modules, persistence, OCR worker, license plumbing and atomic save listed as blocked | 21 to 26 | c | STATUS.md override table: each is committed. The "blocked" wording is stale; the remaining checks are rows 11 to 15 |
| 11 | Real OCR run through the `rightkit-ocr` worker | 24 | b | STATUS.md: "not yet exercised with a real OCR run". The only installed OCR runs in this log (lines 366 to 368) used the pre-port OCR code. `docs/TESTING.md` lists an OCR run as having no automated coverage |
| 12 | Real-app save check after the `AtomicWriter` cutover | 26 | b | STATUS.md: "real-app save check pending". state.md has no later entry for it |
| 13 | License refresh and clock; no licence-flow scenario | 25 | b | STATUS.md: no licence-flow scenario exists; classification and clock are proven by compile and upstream tests only |
| 14 | Persistence migration: row preservation after user rows were removed from seeds | 23 | b | STATUS.md: since 21:50 seeds are emptied of user rows, so row preservation is no longer exercised. The Dell lacks `sqlite3`, so schema cases did not run there (PENDING.md #35). Scenario: `src-tauri/qa-e2e/tests/upgrade.rs` (debug build) |
| 15 | Shell modules not moved (traffic lights, binary stream, clipboard reading, cache root); clipboard and window buttons absent from real-app scenarios | 22 | b | STATUS.md "NOT moved" list; `docs/TESTING.md` "Still without automated coverage" (clipboard reading, macOS window buttons) |
| 16 | Panic capture through the `rightkit-crash` sink | 27 | c | STATUS.md adoption of snapshot 626d27e3: panic capture on `rightkit-crash` 0.2.1 applied in commit `8f5ceb35` |
| 17 | Windows packaged clipboard acceptance | 790 | c | Line 2817: image and text clipboard paste "confirmed working in the build" (Adrian, June 2026). Not a recorded scenario; see row 15 |
| 18 | Windows packaged native drop acceptance | 790 | b | No closing entry in state.md |
| 19 | `viewright-site://` subresources inside the opaque-origin sandboxed iframe, installed build | 640, 661, 698 | b | No closing entry in state.md; the 0.1.99 installed QA (579 to 607) covers other controls only |
| 20 | 0.1.101 "signed and installed dogfood remain next" | 576 to 577 | c | That build is superseded. Later installed acceptance: 0.1.134 (232 to 255) and 0.1.146 (99, 363 to 370) |
| 21 | 0.1.127 foreground acceptance "intentionally unrun" | 528 to 530 | c | Build superseded; installed background tab and zoom runs on 0.1.128 (487 to 491) |
| 22 | Contract 15 installed matrix: A unknown, B, D and E not run (2026-08-23 entry) | 3392 to 3393 | c | Later 0.1.99 entry (dated 2026-08-24, line 607): the installed matrix for A to E passes |
| 23 | 0.1.86 legal attestation reseal "still-pending" | 636 to 639 | c | `legal/THIRD_PARTY_NPM_LICENSES.html` now reports build provenance 0.1.129 (read). Whether it matches the current 0.1.165 was not checked |
| 24 | 0.1.134 Windows follow-up "paused per user instruction" | 236 | b | No resume entry in state.md. PENDING.md #9 shows only the 2026-10-12 Dell dev install |
| 25 | 0.1.134 Developer ID signing blocker | 287 to 291 | c | 0.1.134 signed and notarized seal built and installed (232 to 233) |
| 26 | Original Audit incomplete (5 of 78 native providers) | 256 to 258 | b | No later entry in state.md. PENDING.md #14 is a different, completed audit |
| 27 | Matched installed memory comparator; broader PDF memory qualification; "1 GiB" ceiling | 272, 283, 307, 340, 344, 375 to 395, 442 | b | 0.1.131 peak 844 MiB (333), but a longer session reached 1,196,482,576 bytes (337 to 339); 0.1.134 "does not establish matched installed memory reduction" (246 to 247); 0.1.146 single installed run (369 to 370). No matched comparator recorded |
| 28 | Native PDF Undo/Redo null-history repair "requires installed 0.1.132 acceptance" | 356 to 360 | b | 0.1.134 installed replay (237 to 243) names editor handoff and saves, not native Undo/Redo |
| 29 | Find/Replace range fix on Windows (state says the Windows installed build is 0.1.84) | 107, 113 | b | The Dell now runs dev 0.1.165 (PENDING.md #9); state.md has no installed check of the range fix |
| 30 | June 2026 release gate: real PDF side-by-side and performance, real DOCX round trip, image external edit and save-as, macOS CI and runtime, installer lifecycle | 2510, 2558 to 2560, 2674, 2752 to 2754 | b | Partly closed: installer lifecycle and file types (2564 to 2593); one saved DOCX reopened in Word (2446); real corpus opened in the installed app (2594 to 2606); Adobe comparison (2647). Still open: PDF performance, image save-as, macOS CI and runtime |
| 31 | "Run current signed and notarized macOS release dogfood before distributing broadly" | 2508 | c | Superseded by the signed, notarized, stapled universal DMG of 0.1.6 (1970) and later installed Mac builds |
| 32 | Image editor runtime dogfood: Save and Save As, reopen, dirty prompt, Paint handoff | 3121 to 3122, 3478 | b | Real scan image opened in the installed app (2597 to 2601). Save, reopen and Paint handoff not recorded |
| 33 | Audit Remediation 2 runtime checks: background-tab change, revoke then reopen, stop a runaway page, Windows-1252 .txt round trip, diagnostics privacy toggle | 3169 to 3171 | b | Focused tests only: Windows-1252 decoding (3153), revoke test (3141), diagnostics privacy tests (2321 to 2335). No live check recorded |
| 34 | Windows code-sign reputation submission; QA matrix real-file DOCX and PDF dogfood | 3162 to 3165 | b | Signed Windows installers exist (2062). No reputation submission recorded |
| 35 | Interactive HTML find runtime dogfood | 3013 to 3014, 3026 | c | Line 3015: interactive find confirmed working in the live app |
| 36 | DOCX find runtime dogfood: Ctrl+F on DOCX, paged-surface highlight, replace, save and reopen; shared FindBar | 3228 to 3242, 3370, 3413, 3432, 3483 | b | Word reopened a saved DOCX (2446); FindBar opened in loopback dogfood (2708). Paged highlight and replace not recorded |
| 37 | Autonomous HTML dogfood: find across document switches, external CSS and images, internal links opening tabs | 3284 to 3290 | b | Only the loopback dogfood (2700 to 2720) is recorded; these checks are not listed as done |
| 38 | Markdown Preview outline button overlaps the toolbar; needs a repro | 3377 to 3378 | b | No repro or later fix in state.md |
| 39 | App.test.tsx intermittent failures; AppRoot legal-gate test flake under full-suite load | 3327 to 3330, 104 | b | STATUS.md "Test reliability" records intermittent unrelated failures; the latest full front-end run is green (`0b62e053`) |
| 40 | PDF competitive dogfood: large, mixed-size, scanned, password or corrupt files, text-layer find | 3461 to 3466 | b | Password prompt now browser-covered: `scripts/qa-drafts-native-e2e.mjs#runDraftNativePdfSaves` (`docs/TESTING.md`, 2026-10-12). No real-file or installed competitive run |
| 41 | PDF follow-up runtime dogfood: thumbnails, outline, rotate, restore last page | 3467 to 3471 | b | Installed 0.1.134 replay covers thumbnail restoration and page-50 navigation (237 to 238). Outline and rotate not recorded |
| 42 | "Runtime QA still needed on real files across all formats" | 3460 | b | Partly covered by row 30 and the browser DOCX corpus (`docs/TESTING.md`, 24 fixtures). No full real-file run recorded |

Installed-package acceptance on Mac and Windows is still unproven and is tracked as PENDING.md item 13. The installed dev builds of 2026-10-12 were installed but not opened or checked.

## RightKit port (2026-10-10/11) — in progress, not complete

- Detail lives in `STATUS.md` (the port) and `PENDING.md` (all other open items). Baseline `27249b78`; pushed head `1010dd3c`; `1605cdf7` is the docs-only commit that split the two files.
- Cut over, local code deleted (`STATUS.md` "Done"; commits `3922aaa7` to `1010dd3c`):
  - PDF engine: `src-tauri/crates/pdf` (`viewright-pdf`, ~4,600 lines) deleted for `rightkit-pdf` 0.2.0 (`ebcf0feb`).
  - Document watcher: own notify, debounce and grant trait (~100 lines) replaced by `rightkit-watch` `FileSetWatcher` (`2ccd71c9`).
  - `floatingViewport.ts` and `toastBus.ts` deleted for `@rightkit/platform-ui/headless` (`ff11bf30`).
  - `useModalDismiss.ts` deleted for platform-ui `useModalDismiss` and `useDismiss` (`078d31bd`).
  - `useFocusTrap.ts` deleted for platform-ui `useFocusTrap` (`dfab6da2`).
  - Palette list navigation and exit transition moved to platform-ui `useListNavigation` and `useExitTransition` (`e3ad69b2`).
  - Theme variable writes moved to `@rightkit/theme` `applyTokens`; inline loop removed (`1589fd05`).
  - Toast viewport moved to `@rightkit/app-shell` `ToastViewport`; ~48 lines removed (`e9913889`).
  - Sidebar menu close-after-action moved to platform-ui `useExitTransition`; PDF zoom clamp, loader init (7 of 8 sites) and search highlight moved to `@rightkit/pdf-ui` 0.1.6; media-ui 0.2.6 to 0.3.4 (`1010dd3c`).
  - Stale pins replaced by published versions (`3922aaa7`, `fdab472e`, `67c98e4d`, `b07ae5b6`). Panic detail scrubbing uses `rightkit-logs` (`bdcb173f`; hardening, no local code removed).
- Pinned now (read from disk). npm, `package.json` lines 98–108 and 152–154: `@rightkit/app-shell` 0.6.2, `doc-render` 0.1.6, `legal-ui` 0.2.1, `license` 0.1.8, `logs` 0.1.4, `media-ui` 0.3.4, `pdf-ui` 0.1.6, `platform-ui` 0.2.7, `tauri` 0.2.0, `theme` 0.2.3, `updates` 0.2.5, `legal` 0.3.1, `qa-chrome` 0.1.3, `release` 0.2.151.
- Cargo, `src-tauri/Cargo.toml`: `rightkit-pdf` =0.2.0, `rightkit-watch` =0.3.1, `rightkit-logs` =0.2.1, `rightkit-http` =0.2.5, `rightkit-ocr` =0.2.0, `rightkit-db` =0.3.2, `rightkit-shell` =0.1.4, `rightkit-license` =0.1.3, `rightkit-tauri` =0.1.2, `rightkit-secrets` =0.1.2. Optional, debug-only QA: `rightkit-control` =0.1.11.
- Still local, blocked on an unpublished RightKit version (`STATUS.md` "Blocked"):
  - Shell modules (~1,900 lines: `path_broker`, `binary_stream`, `stream_http`, `site_root`, `clipboard`, `setup_recovery`, `startup_cache`, `traffic_lights`): needs `rightkit-shell` 0.3.0.
  - Persistence migration and quarantine in `persistence.rs` (~100 lines): needs `rightkit-db` 0.4.0.
  - `ocr_worker.rs` (~280 lines): needs `rightkit-ocr` 0.2.1.
  - License plumbing, `commands/license.rs` and `license_clock.rs` (~1,400 lines): needs `rightkit-license` / `@rightkit/license` 0.2.0; waits on Adrian's review (PENDING #18).
  - Atomic save core in `documents.rs` (~70 lines): needs `rightkit-fs` 0.3.4.
  - Panic capture via shared report: needs `rightkit-crash` with a `sink` callback.
  - `rightkit-pdf` 0.2.1: held by RightKit after an independent security read found 8 serious issues.
  - Pins `rightkit-watch` 0.3.2 and `rightkit-secrets` 0.1.3: not yet on the crates.io registry.
  - Not started, RightKit side ready: browser QA helper module (`scripts/qa-browser-functional-helpers.mjs`, 320 lines) on `@rightkit/qa` 0.4.3.
- Ruled "stays local" by RightKit (`STATUS.md` "Stays local"): sidebar tree, tab strip and fused chrome; dialog, context-menu and palette markup and classes; settings panel and settings mirror; native menu bridge; PDF viewer, search, thumbnails and loader; PDF password flow, range-transport load and text-content source; native PDFKit view, file associations and Rust updater; HTML media streaming.
- Acceptance evidence:
  - Mac: real-app PDF edit scenario passed (`src-tauri/qa-e2e`, debug `qa-native` build): replace text, add text, save, re-inspect the saved file. Rust fmt, clippy and tests passed at `bdcb173f`; full front-end suite passed at `b07ae5b6` (13 suites).
  - Windows: dev build of `ebcf0feb` compiled and installed; clippy and tests passed. Real-app PDF edit scenario not passed: sidebar freeze under the QA home; needs `rightkit-qa` 0.2.16 or the sidebar fix.
  - Both: no installed-package acceptance (RightKit ledger #56).
  - Installed builds: Windows (Dell) has dev build 0.1.165 from `ebcf0feb`, installed 2026-10-11 02:27. Mac `/Applications/ViewRight.app` is 0.1.165 dated 2026-10-06, which predates the port; the Mac dev build of the port was dropped by a broker restart and has not been re-run.
- Defects found during the port:
  - Sidebar re-renders every tree row on any tree change; a 5,000-entry folder on the path to the open file freezes the app (ViewRight, pre-existing). Cause in `ExplorerTree.tsx`; the fix is in the working tree, not committed, and not yet proven by a journey run (PENDING #1).
  - TXT lifecycle journey flaky (4 of 8 on pre-port source) and browser-QA navigation timeouts after Markdown edits (pre-existing): fix in `d27805ca`, each with one full green run (PENDING #3, #4). The navigation cause is inferred, not proven by a run.
  - `rightkit-pdf` 0.2.0: a hostile PDF can crash, loop or exhaust memory during text inspection; reachable only through "Edit PDF text". Held for `rightkit-pdf` 0.2.1.
  - `rightkit-pdf` 0.2.1: edits dropped word spaces on LaTeX PDFs; fixed in RightKit's tree, publication held for the security findings.
- Test reliability: a full `pnpm test` takes about 35 minutes and can fail on unchanged code.
- Standing rules for this work: dev builds only; no signing, notarization, release or publication.
- Items outside the port (installs, tabs and explorer acceptance, Markdown typing timeout, Adrian's decisions): `PENDING.md`.

## RightKit phase 1 (Mac) — source verified, committed & pushed

- Exact pins: `@rightkit/media-ui` 0.2.6, `@rightkit/pdf-ui` 0.1.2, `@rightkit/doc-render` 0.1.3, `@rightkit/release` 0.2.122, `@rightkit/qa-chrome` 0.1.2 (dev; browser QA) (doc-render/pdf-ui now load under plain Node ESM; Vitest inline workaround removed). (Superseded 2026-10-11: current pins are media-ui 0.3.4, pdf-ui 0.1.6, doc-render 0.1.6, release 0.2.151, qa-chrome 0.1.3; see the RightKit port section.)
- Image viewer/editor now `@rightkit/media-ui/image` via `src/documents/ImageDocument.tsx` (adapters + DocBar capsule portal) and host CSS in `src/styles/index.css`; local `src/documents/image/**` deleted. Parity vs HEAD: CDP screenshots of 10 states × light/dark (incl. sibling-pager hover) max channel delta 2/255; computed styles of every control match.
- doc-render replaces local detectors (`hintPrefixes: ["viewright"]` in `src/documents/markdown/semanticBlocks.ts`), remark wiki-link/citations/def-list plugins, Shiki highlighter, citation formatter, footnote & heading-slug builders. ViewRight keeps its parser (`==highlight==`), safe-HTML sanitizer, HTML viewer.
- pdf-ui replaces link service, thumbnail window, render keepalive, DPR/rotation/timeout helpers and wasm URL; ViewRight keeps its PDF viewer (edit/OCR/native pane) and the find highlight (superseded 2026-10-11: the search highlight now comes from pdf-ui `highlightSpan`, commit `1010dd3c`).
- Not adopted (ViewRight keeps own): app-shell sidebar (explorer shell is locked), settings-ui, onboarding, i18n. (Superseded 2026-10-11: `@rightkit/app-shell` `ToastViewport` and `@rightkit/theme` `applyTokens` are now adopted; `@rightkit/legal-ui` `LegalGate` is imported in `src/app/AppRoot.tsx`.)
- Evidence: typecheck, lint, build, module-graph guard, tooling e2e 8/8, image/formats/PDF/Markdown browser journeys PASS; CDP screenshots of 10 image states × light/dark match the pre-migration build (max channel delta 2/255). Installed native Mac/Windows acceptance not run.


## E2E test consolidation — ongoing

- Wave 3 (2026-10-07) complete: Vitest down from 500 cases / 68 files to 31 / 14, all approved exceptions; repository-wide isolated cases 49 (31 Vitest + 18 Rust) under the 50-case cap, `test-inventory --check-policy` PASS. 434 cases replaced by 95 registered browser journeys (`scripts/qa-e2e-journeys.json`) across twelve `scripts/qa-*-e2e.mjs` modules on the shared fake native host `scripts/qa-native-host.mjs`; 18 internal/dead-code cases deleted. Ledger, fixes & open items: `docs/TEST_CONSOLIDATION_WAVE3_2026-10-07.md`.
- Wave 3 fixed ten product defects the journeys exposed: all-tabs Find stepping, TXT scroll on tab switch, tab-strip roving after off-strip activation, Settings Reset clearing the legal receipt, HTML entry discard leaving stale text, HTML address dirty marker lag, stacked Markdown strikethrough inserting literal `~~`, and block drafts in background Markdown tabs failing to commit on Close All / Quit Save All (also present in published 0.1.111), the block editor staying open after a dialog Discard, and the benign ResizeObserver notice being logged as an app error.
- 420 original cases deleted across 50 files: 367 browser-E2E replacements, 40 integration replacements & 13 redundant oracle cases; net root-suite reduction 418. Exact names, mappings & receipts: `docs/TEST_QUALITY_INVENTORY_2026-10-06.md` & `docs/TESTING.md`.
- Integrated browser run `reduction-browser-integrated-r60.log` PASS with zero runtime issues: HTML authoring/Find, Markdown corpus/commands/structural/tables/source maps, PDF/image/lifecycle, native tab reorder & 21-tab stress.
- DOCX table workflow `docx-authoring-r65.log` PASS: native keyboard dimensions, painted 3×4 table, actual saved ZIP dimensions & exact saved-hash fresh reopen. Registered in default browser suite; saved-byte IPC boundary uses disposable QA profile.
- Whole-document corpus `corpus-32-r70.log` PASS: all 32 workflows, zero runtime issues, including four original repository documents & native edit/history/save/reopen. Eight parameterized parser checks deleted after replacement PASS; post-deletion parser checks PASS (6 cases).
- Previous 412-case checkpoint `pnpm verify:js` PASS: 273 files / 2,035 cases, typecheck, lint, guards, fonts, DOCX fidelity, production build & source association checks. Focused bridge/DOCX check PASS: 39 cases. DOCX QA markers absent from production JS.
- Thousands-case reduction goal remains active. Source/browser receipts do not approve upload; installed native, resource/startup & complete release QA remain required. No upload performed.

## Tabs + Explorer shell redesign — source verified, not yet installed

- Open-document tabs moved from the sidebar into a horizontal titlebar strip
  (`src/app/tabs/TabStrip.tsx`, `TabOverview.tsx`, `TabFuseCurves.tsx`, `src/styles/tabs.css`):
  role=tab/tablist with `data-vr-tab-path`/`aria-selected`/`aria-controls="vr-doc-pane"`, per-tab
  close `.vr-tab-x` (revealed on hover/focus-within, always on active), dirty marker
  `.vr-tab-dirty` + `[data-vr-tab-dirty-indicator]` + "Unsaved edits" aria suffix, middle-click
  close, horizontal drag reorder (no-op drop preserves activation), ⌘1-9/⌃⇥/⌘W/⌘⇧W/⌘⇧T/arrow
  navigation, ⌘⇧A tab overview with search/format chips/dirty filter/bulk close.
- Sidebar doc list replaced by Finder-style Explorer (`src/app/sidebar/explorer/`,
  `src/state/explorer.ts`, `src/styles/explorer.css`): Pinned files+dirs, Recent, Locations
  (vault roots + This-Mac defaults), lazy dir expansion, collapse persists in localStorage,
  context menu = Open / Reveal in Finder / Pin-Unpin / Copy Path (no rename — broker grants
  are read-only; "other" files get no Pin/Open).
- Rust backend `src-tauri/src/commands/explorer.rs`: `list_explorer_locations`,
  `list_dir_entries`, `list_pins`, `toggle_pin`, `toggle_pin_dir`, `explorer_reveal`,
  `watch_dir`/`unwatch_dir` — security filters hidden/junk, unsupported files never gain
  grants, symlink escapes rejected, dir caps enforced; pin migration from old layout tested.
- `MARKDOWN_FORMAT_EVENT` moved to `src/app/shell/nativeMenu.ts` (app-level window event)
  fixing a format-graph leak where txt could reach the markdown tree.
- Dead files removed: `SidebarCollapsedRail.tsx`, `useSidebarCollapsedClose.ts`.
  `SidebarRow.tsx` stays — it exports `useTabDirty` used by tab/toolbar consumers.
- Stale contracts migrated: biome excludes `docs/design` + `tmp` mockups; brand guard now
  checks `ACCENT_PRESETS` fields; regression guards repointed (stats→DocStatsPill, corner→
  SVG, sidebar test name); browser-QA script migrated off collapsed-rail/markdown-hero/
  "unsaved" innerText assumptions to strip/floating-bar/dirty-indicator contracts.
- Evidence: `pnpm verify:js` green (typecheck, lint, 2424 tests, guards, build);
  Rust lane green (fmt/check/332 tests/clippy -D warnings); `pnpm audit --prod` clean;
  `pnpm qa:functional:browser` exit 0 on two consecutive runs (find, PDF save chain,
  dirty indicators, tab × choreography, settings, file-assoc checks all pass).


## 0.1.146 selection format bubble + Find/Replace fix integrated — Mac installed

- Markdown shows a round formatting bubble above selected text (bold, italic, strike, code,
  highlight, link); browser-verified with a real mouse selection applying bold.
- Rebased the redesign onto `5daa5e4` (stale source-search ranges fix).
- Typecheck & 2,431 tests pass (AppRoot legal-gate test flakes only under full-suite load).
## Windows diagnostics: stale source-search ranges — source repaired

- Windows remains installed at 0.1.84; current source is 0.1.138. Supplied export retains
  165/3,484 parsed events, including one editor RangeError. All three retained launches reach
  pane paint within 339 ms; these traces do not establish cause of reported launch hangs.
- Reproduced exact `Invalid change range 1124 to 1237 (in doc of length 1234)` in current
  source: Find caches offsets, direct source edits change document, then Replace uses stale
  ranges. Prefix edits also cause replacement of unrelated text; Find navigation can throw.
- Find navigation & Replace now refresh matches when immutable CodeMirror document changes,
  preserving mapped active selection & reusing cache otherwise. Three regressions fail before
  repair & pass afterward; 33 focused tests, typecheck, formatting & frontend build pass.
- Full frontend suite: 2,424/2,426 pass. Existing unrelated failures are a Windows path-separator
  expectation in `dev-tauri.test.mjs` & staged signing-test expectations ahead of release config.
- Installed logs separately contain two older whole-document range errors (September 6),
  one native event-loop shutdown panic (September 9) & historical 71-second opens (August 15).
  Those records lack stack/document context needed to assign a current-source repair.

## Notarization authentication repair — Mac verified

- Published & pinned `@rightkit/release` 0.2.107. Explicit `apple-dev-notary` profile now
  overrides inherited API settings; automatic API selection still rejects incomplete settings.
- Canonical source matches all 67 registry files. Six auth tests, five focused release contract
  tests, all eight installed-package credential combinations & `pnpm release:truth` pass.
- Apple accepted existing 0.1.138 DMG through installed patched dependency without shell-profile
  or credential changes. Receipt: `.cache/redesign-20261003/notary-profile-fix-receipt.json`.
- Broader RightKit suite has 11 unrelated failures reproduced against original source.
  `pnpm verify:guards` reports four existing redesign guard failures in App, DocActionBar & brand
  checks; those source files are unchanged by this repair.

## 0.1.145 skip-link fix — installed

- "Skip to content" appears only after Tab is pressed; macOS window activation no longer shows it.

## 0.1.143 inline editing restored after R2 audit — source verified

- Audit vs live R2 0.1.111 in `docs/AUDIT-REDESIGN-VS-R2-2026-10-04.md`. Read/Edit removed: every
  editable format opens editable with tools visible; save state + autosave back in status pill;
  one round toolbar row for Markdown/PDF/image; capsule controls round (shape audit 0 mismatches).
- Typecheck, 2,427 tests, build & Clippy pass.

## 0.1.142 Read/Edit, Format menu & accessibility — source verified

- Plain text has no Read/Edit switch; new untitled documents open in Edit; macOS Format/Insert menus
  drive the Markdown editor; footer menu is a keyboard theme menu (font stays in Settings).
- Accessibility pass: menu semantics & focus, modal palette, sidebar popover keys, 3:1 focus rings,
  24px targets, readable glass (72%). Typecheck, 2,426 tests & build pass.

## 0.1.141 real glass over content — source verified

- Native window material removed (it only blurred the desktop and erased dark-theme separation);
  solid fused chrome restored. Floating bars, Find, stats pill & toasts show the document through
  a light blur; title-bar pills solid. Typecheck, 2,421 tests, build & Clippy pass.

## 0.1.140 glass & Auto default — source verified

- Frosted, theme-tinted floating controls; macOS native sidebar material behind see-through chrome
  with an opaque document pane & real 24px corner. Windows Mica flagged off pending approval.
- Auto is the default theme; sidebar Appearance owns theme & interface font; Aa is text size.
- Typecheck, 2,421 tests, build, rustfmt pass; hidden browser previews Mac & Windows material.

## 0.1.139 fuller sidebar names — source verified

- Unsaved documents are named by their first line (≤60 chars); inactive sidebar rows overlay
  pin/close on hover so names use the full row width (154px → 220px measured).
- Typecheck & 2,421 frontend tests pass.

## 0.1.138 shell redesign & four solid themes — source verified

- Fused sidebar/title bar, 24px content corner & fused active row kept; title, toolbar pills,
  stats pill (status bar removed), floating Find, Spotlight palette, file tiles & toasts restyled.
- Documents open in Read; Edit/Markup shows one floating format bar; PDF Live Text stays in Read.
  Info inspector, Aa popover (theme + text size) & new Start page added.
- macOS: document commands move into the native menu bar (enabled per document); in-window
  menus hidden on Mac, kept on Windows.
- Themes consolidated to Paper, Black & Grey, Copper & Obsidian with migration & one picker.
- Typecheck, 2,423 frontend tests, production build, Clippy (warnings denied), rustfmt & Rust
  regression guard pass. Hidden browser verified Mac & Windows modes and all four themes;
  native dev build verified menu bar routing & per-document enablement.

## 0.1.137 sidebar repaint & native PDF canvas repair — Mac installed

- Reproduced stale collapsed-tab corner fragments in installed WKWebView: switching left
  previous selection paint behind; expanding & collapsing cleared it. Active rows now own
  conditional SVG curves instead of overflow CSS mask pseudo-elements, preserving 1×/2× smoothing.
- Native replay exposed opaque PDFKit internals despite a transparent PDFView background.
  Reader RGB now flows to native open/update, including fresh/parked views & live theme changes;
  explicit reader-surface host keeps selected-tab fill & PDF canvas aligned.
- Expanded/collapsed switch regressions & native open/theme/reopen coverage added. Hidden
  browser verifies 36 switches & 16 Paper/Night, expanded/collapsed, 1×/2× Markdown/PDF captures
  with no stale curves or runtime issues. Installed 1× WKWebView replay passes 8 switches.
- Typecheck, 2,415 frontend tests, production build, managed native Clippy with warnings denied
  & Rust format check pass.
- Signed/notarized universal seal `viewright-0.1.137-0fe0963c`, source
  `0fe0963cacf2ae89c428cc5132a6711a9221d720`, installed at `/Applications/ViewRight.app`.
  Installed executable & updater match sealed hashes; codesign, Gatekeeper & stapler pass.
- Installed 1× replay verifies matching PDF canvas/tab colors in mixed Black & Grey/Parchment,
  Paper & Night, live theme changes, parked PDF reuse, expanded switching & exact collapsed
  TXT → TXT → PDF sequence with no stale fragments. Restored all 48 runtime files byte-exact
  before relaunch; original 16 tabs, 2 dirty drafts, selected PDF & collapsed sidebar read back.
  Unrelated local edits preserved; QA processes stopped. No R2 publication performed.
  Evidence: `.cache/sidebar-pdf-fix-20261003/`.

## 0.1.135 UI rendering repair — Mac installed

- Replaced hard gradient corner cutouts with antialiased SVG curves for content & active tabs.
  File badges now centre by their box rather than an inline baseline.
- Markdown toolbar inherits body-theme colors; Mac formatting tooltips use Command.
  Autosave uses one label & conventional switch state. Expanded & collapsed tabs show unsaved
  markers for text, block, PDF, DOCX & image edits, including background documents.
- Typecheck, 2,412 frontend tests & production build pass. Hidden browser replay verifies
  background dirty markers, save clearing & exactly centred badges. Paper & Night captures
  pass at 1366×768 with 1× & 2× density; Paper toolbar contrast is 4.62:1.
- Signed/notarized universal seal `viewright-0.1.135-a919e886` built from
  `a919e886227c25089345770f1be8726a1ecd20f6` & installed at `/Applications/ViewRight.app`.
  Installed executable matches sealed bytes; codesign, Gatekeeper, stapler & both slices pass.
  Installed WKWebView replay verifies Paper, Night, collapsed sidebar, dirty markers, Mac
  shortcut labels & PDF framing on current 1× display. All 48 original runtime files restored
  with matching hashes; unrelated local edits preserved. QA processes stopped.
  Receipts & captures: `.cache/ui-fixes-20261003/`. No R2 publication performed.

## 0.1.134 audit remediation — Mac installed

- Implemented 19 accepted source findings: native PDF identity/lifetime/panel repair, thumbnail
  cancellation, preview retirement, bounded Find cache, truthful resource census, print cleanup,
  font wire contract, text-save conflict protection, concurrent DOCX atomic writes, accessibility
  & documentation/release-entrypoint reconciliation. DOMPurify updated to 3.4.16; production
  dependency audit reports zero vulnerabilities.
- Signed/notarized universal seal `viewright-0.1.134-04c5411d` built from
  `04c5411d9468cd66b3f910c88067f0b32eb25094` & installed at `/Applications/ViewRight.app`.
  Installed executable matches sealed bytes; strict codesign, Gatekeeper, stapler & universal
  slices pass. DMG SHA256: `a00e5707499948d40b0d89b43973ed3b0aa2e7ed566a64a1ed75e9bf6e3630c6`.
  Previous 0.1.133 bundle is retained for recovery. Windows follow-up paused per user instruction.
- Installed replay passes five-PDF switching/zoom, thumbnail restoration, page-50 navigation,
  native/editor handoff, terminal close & 30-second expiry. Observed 18 reader reuses across 36
  native opens, zero native owners after cleanup & zero new runtime errors. Source correction
  & FreeText saves clear dirty state, survive native reopen & preserve siblings, both pages &
  annotation appearance bytes. Opaque six-page images render in native reader, editor & print
  preview; preview cancelled. Historical image fixture was fully transparent & excluded from
  visible-image acceptance; fresh opaque fixture is recorded in installed evidence.
- Bounded installed regression peaks at 713.3 MB owned-coalition physical footprint, settles at
  435.4 MB & averages 0.057% CPU of one core over final 30 seconds, with zero foreground
  activations. This workload is distinct from prior 337-action comparator & does not establish
  matched installed memory reduction. Native development evidence separately verifies
  same-size/same-timestamp content replacement.
- Final JS verification passes 2,410 tests; Rust format/check/guards/tests/Clippy pass with 316
  distinct tests. Two fresh browser runs pass PDF source/annotation saves. FreeText save plans
  accept synchronous PDF.js normalization while preserving concurrent edits. Independent Oracle
  review found no remaining source or Mac delivery outcome/safety blockers.
- Test processes stopped; 9 original development-data files & all 48 original installed-runtime
  files restored with matching hashes before relaunch. Original session reopened in 0.1.134.
  Unrelated browserQa.ts & LENS audit edits restored exactly. No R2 publication performed.
- Original Audit remains incomplete (5/78 native providers, missing authentic plan/sandbox
  evidence); remediation does not certify whole-repository clearance. Frozen Audit evidence
  remains unchanged in `.audit/2026-10-03-full-pdf-resources/`; remediation ledger is
  `remediation.md`. Build/install receipts & installed regression evidence:
  `.cache/audit-fixes-20261003/`, including `installed-134-proof/`.

## Devin SWE 2 resource probes — 2026-10-01

- Official Devin CLI ran `swe-2-high` with supervised transcript, reconnect & completion receipts.
  Single-PDF, rapid-switch & four-PDF scroll controls show no old/fixed viewer-module difference
  in hidden Chromium; inactive canvas pixels stay zero. This does not establish installed reduction.
- Larger Markdown probes exposed bulk `Input.insertText` cost: largest observed renderer RSS
  peaks at 5.35 GB over roughly 180 seconds. Direct CodeMirror transaction verifies identical
  intended 1,149,916-byte fixture content by SHA256, completes data-read/dispatch/hash in 1.465
  seconds & peaks at 700.2 MB; closed-tab census balances 7/7. Input case lacks exact raw-state
  proof, so this is diagnostic input-method evidence, not product or version qualification.
- Installed matched peak remains 1,243.1 MB; no new causal product repair is justified.
  Native follow-up could not launch because Mac is locked. All diagnostic processes stopped,
  original runtime hashes & seven fixture hashes preserved. Evidence: `.cache/pdf-devin-probes-20261001/`.

## 0.1.134 PDF inactive-render repair — qualification pending

- Reproduced queued editor page rasterizing after tab deactivation; initialized editor manager
  incorrectly bypassed activity checks. Source now rejects inactive render starts & queued
  repaints; incomplete page layers are discarded so activation rebuilds complete surfaces.
- Regression fails before repair & passes afterward; focused PDF viewer/editor/native handoff
  checks pass 22 tests; all 2372 frontend tests, typecheck, lint & build pass.
  Larger installed memory reduction remains to be measured.
- New isolated 0.1.133 probes peak at 665.6 MB through seven mixed cycles; differing phase order
  means they do not supersede earlier matched workload's 1243.1 MB peak. Runtime restored exactly.
  Allocation maps & heap snapshots: `.cache/pdf-root-cause-20261001/`.
- Repair committed & pushed as `6b7d7579`; installed app remains 0.1.133. Managed Mac release
  build stops before compilation because configured Developer ID identity is unavailable.
  Exact public certificate recovered from verified installed app & restored to login keychain;
  it expires in 2031, but no matching private-key identity is present. Existing signer backup
  or provisioned keychain location is required. Build/recovery evidence remains under same cache root.

## 0.1.134 source / 0.1.133 installed — qualification in progress

- Matched larger resource test on 2026-10-01 fails reduction acceptance: same seven files & 337
  actions, twelve mixed Markdown/PDF cycles, all-five PDF.js handoffs. 0.1.131 peaks at 887.3 MB;
  installed 0.1.133 peaks at 1,243.1 MB (+40.1% in this pair). Final idle 504.3/1,030.5 MB;
  closed-tab same-process idle 513.5/965.1 MB. Extra peak contribution is mainly WebContent.
  Original >1-GB issue is reproduced; root cause remains unresolved. Both runs stayed backgrounded.
  Original runtime restored exactly, 0.1.133 retained & quit, signatures verified, no publication.
  Evidence: `.cache/pdf-mixed-comparison-20261001/`; details in PDF comparison report.

- Installed signed/notarized seal `viewright-0.1.133-63acaa1d`: overflow rejection, corrected
  source save, repeated save, inline undo/redo & reopened source pixels pass. Sibling text & second
  page survive disk extraction. Background one-PDF workload peak 505.7 MB; separate cleanup/reopen
  peak 597.2 MB, same process, zero foreground violations. Original runtime restored byte-for-byte;
  app quit. Annotation reactivation & matched comparator qualification remain open.
- Native quit exposed stale PDF dirty marker after annotation discard/close/reopen. Close teardown
  cleared DOCX/image markers but omitted PDF. Source now clears closed PDF path synchronously;
  focused dirty-close regression, typecheck & frontend build pass. Later full-suite rerun exposed
  missing PDF setters in three test harnesses; 0.1.134 repairs harnesses & passes all 2372 tests.
  This follow-up is not part of installed sealed build.
  Evidence: `.cache/pdf-reactivation-20260930/installed-133/`.

- Signed/notarized seal `viewright-0.1.132-0cded1c0` built & tested in background. Queued correction
  now composes successfully, but native staging rejects candidate intermittently. Root cause:
  reverse font mapping randomly selects WinAnsi space alias without supported glyph metrics.
  Source filters invalid aliases & chooses deterministic encoding; real two-page fixture checks
  composition, sibling preservation & native staging 32 times. Installed 0.1.131 restored after
  failed acceptance; user runtime restored with matching hashes. No publication.

- Isolated background continuation: four frozen PDFs visited, zoomed & revisited in same installed
  process; peak 446.7 MB, visited idle 202.0 MB & 1.59% CPU. Editing peaks at 633.5 MB. Viewport
  960×560 logical differs from earlier comparator runs. Zero foreground violations; original
  runtime restored with matching hashes. Evidence: `.cache/pdf-reactivation-20260930/`.
- Overflowing source replacement leaves invalid prior command queued when corrected. Disk stays
  unchanged. Source patch collapses repeated exact-locator replacements only at preview/save
  boundary, preserving undo history. FreeText zoom/undo/redo/save & reopen pixels pass installed.

- Signed/notarized universal seal `viewright-0.1.131-4ed83e77` installed; strict codesign &
  Gatekeeper checks pass. DMG SHA256 `12850b4173ae2ba15a93f0360d193df49a1e78350b310ff57ab53a0a30ab1346`.
- Fresh installed run asserts active PDF titles & zoom changes across 78 reading actions plus
  explicit text/ink entry & 26 further actions. Full owned coalition peaks at 885,512,144 bytes
  (844.49 MiB), below literal 1 GB. Quiet 45.21 seconds settles at 517,740,376 bytes (493.76 MiB)
  & averages 6.59% CPU of one core. Foreground violations: zero. Earlier attempt 146 had stale
  AX snapshots & is retained as diagnostic evidence, not matched-workload acceptance.
- Longer QA session with additional syntax/287k Markdown & annotation fixtures peaks at
  1,196,482,576 bytes (WebContent 952,337,848 bytes) during PDF tab/zoom transitions before
  history errors/save. Its later 528.5 MB idle sample follows relaunch with a different PID;
  it does not prove same-process reclamation. Broader memory qualification remains open.
- Subsequent same-process run peaks at 1,220,844,672 bytes after large Markdown & PDF editor
  transitions, then settles at 629,611,720 bytes over 29.86 seconds with 0.182% CPU & zero
  foreground violations. Source now suspends inactive core Markdown projections while retaining
  source, caret & history; installed memory acceptance remains pending.
- Three normal same-path source saves pass, including third replacement after relaunch;
  disk extraction confirms successive text replacement, sibling text & both pages preserved.
  Three successive FreeText saves also pass through relaunch. Ink & Stamp survive tab hide,
  reactivation, zoom & save with appearance streams; native CUA drag yields one ink point,
  so continuous native stroke fidelity is not qualified.
- Native hybrid Preview shows syntax colours, unknown-language plain text, KaTeX math &
  Mermaid diagrams. Mermaid labels remain SVG text; mathematical typesetting inside labels
  is not qualified. Large Markdown Enter/paste/native Undo/Redo/save preserves all original
  287,460 bytes plus exact prefix; closing Source updates Preview.
- Source enables strictly sanitized Mermaid HTML/MathML labels & defers own-write watcher events
  until save completion. Final source checks cover inactive projection/caret/history & label safety.
- Installed testing exposes PDF editor native Undo/Redo null-history errors after tab/zoom
  changes. Source detaches manager listeners before destroy, owns noneditable history & blocks
  PDF.js window history after editable native target handling. Diagnostics off stops renderer
  events but native startup/PDF events still append after relaunch; source now honors persisted
  off-state & serializes JSONL writes. These repairs require installed 0.1.132 acceptance.
- Broad source verification passes 2,356 frontend tests, DOCX fidelity, guards & build; latest
  watcher/fence checks pass 33 focused tests. New history tests pass 18 cases; 2,357 broad tests
  pass, while two timing failures pass unchanged in isolated 27-case rerun. OCR canary exceeded
  90 seconds during broad concurrent verification, then passed isolated in 77.52 seconds.
  Typecheck, lint, guards, fonts, DOCX fidelity & build pass. Rust/live OCR source
  checks pass on unchanged native patch. Installed-helper OCR baseline proves bounded timeout,
  reaping & recovery, with successful cases taking 77–87 seconds. Installed scanned-page UI OCR
  succeeds in 71.847 seconds; tab switching remains responsive during recognition (2.877 seconds
  including two AX captures). Final stable 29.87-second idle sample averages 0.131% CPU of one
  core at 528,486,936 bytes, with no foreground violations.
- Evidence: `.cache/mac-readiness-146/`, `.cache/pdf-installed-proof-147/`,
  `.cache/pdf-installed-proof-148/` & prior OCR baseline under `.cache/mac-readiness-140/`.
- No R2 publication is authorized or performed.

## Installed 0.1.129 proof — reading improved, editor still exceeds 1 GiB

- Signed/notarized universal seal `viewright-0.1.129-afe2f133` installed & binary hash matched.
  Same four PDFs / six cycles / 78 tab & zoom actions used native PDFKit for all 24 PDF opens;
  full owned coalition peaked at 755.08 MiB versus previous 1,009.71 MiB.
- Explicit text/ink editor entry plus two extra tab/zoom cycles reached 1,092.43 MiB:
  ViewRight-owned WebContent 795.45 MiB, main 211.74 MiB & remaining owned helpers 85.24 MiB.
  Reading & editing invoked zero OCR. This fails “1 GB gone for good”; R2 remains HOLD.
- Cold restart restored session; reopening scanned & six-page image PDFs peaked at 544.76 MiB.
  Final 29.94-second native-reader sample measured 289.02 MiB & 1.69% combined CPU of one core.
  CPU counters use Mach timebase 125/3; earlier unconverted idle percentages below are superseded.
- First session logged 304 info events & one `pdf:native-reading-failed` renderer error during edit
  handoff, with no panic events; cold session logged 43 info events & no warnings/errors. Foreground
  PID stayed 656 through installed tests; ViewRight never activated. Screenshots show real native
  scan/text PDF pixels & explicit editor pixels, rather than a blank host.
- Functional testing exposed null/empty page-field blur resetting page 1 & stale native updates
  racing editor handoff. Both corrected in source; ten focused tests, all 2,333 frontend tests, typecheck & build pass.
  Independent read-only review found no new guard blocker & confirms R2 HOLD. Fixes are absent
  from installed 0.1.129; editor graphics diagnosis continues before another candidate.
- Evidence: `.cache/pdf-installed-proof-129/summary.json`, raw coalition samples, installed/cold logs
  & focused test output. DMG SHA256 `5df1e5b587c051abd859b374e8fc36b2664ccd8148ce2fff86feb2ce8913fff9`.

## 0.1.129 native Mac PDF reader — source validation

- Mac pure reading now hosts PDFKit inside Tauri; PDF.js & OCR stay outside its static import graph.
  Explicit annotation, text-edit, stamp & OCR actions close native view before loading existing editor.
  Windows keeps its PDF.js reader. Native state preserves page, zoom, fit & rotation; clean Save As
  streams original PDF bytes through brokered atomic IO rather than reserializing them.
- Native owners & monitors release on tab/window cleanup. Widgets remain visible & read-only;
  link handling preserves internal page navigation, routes HTTP(S)/mailto through existing opener,
  & blocks other document actions. Editing-close failure retains requested action with visible retry.
- Initial 0.1.129 source validation: 187 app Rust tests, two exact-byte/failure copy tests, 2,331 frontend tests,
  TypeScript, build graph & warning-free Mac Clippy pass. Independent read-only source review found
  no remaining blocker. Source verification does not establish installed memory reduction.
- Accurate Vision revision 2 & explicit CPU revision 3 probes failed to establish repeated OCR health.
  Reading invokes no OCR. Installed 0.1.129 proof above supersedes previous reader measurements;
  R2 remains on hold for editor graphics peaks & repeated accurate Vision failures.

## Further background differentials — no release acceptance

- Twelve full-frontend native WKWebView comparisons completed three cycles each with mocked IPC,
  no reported workload errors & unchanged foreground PID. Baseline peaked at 881.36 MiB. Scratch
  pools peaked at 903.32 / 958.36 MiB; disabling pane promotion or content visibility did not help.
  Opaque canvases, cropped rasters, synchronous mask readback, CPU canvas hints & document cleanup
  also failed to establish resolution (867.16 / 828.58 / 867.10 / 877.85 / 913.75 MiB respectively).
- Replacing both scanned/image test PDFs with precomputed native PNG rasters lowered this diagnostic
  peak to 746.08 MiB. That excludes native rasterization cost & does not prove fidelity at every zoom;
  it is not an accepted renderer replacement. Corrected hidden PDFKit view instrumentation verified
  414 synchronized view-driven PDFPage draw callbacks across 24 states / three cycles, all on
  background threads, with zero manual draws, no errors & unchanged foreground. Standalone PDFKit
  peaked at 306.63 MiB & ended at 222.02 MiB;
  this supports further native-view integration work, not an installed ViewRight acceptance claim.
  Earlier probes without verified delegate attachment or actual paint are superseded.
- Accurate Vision still fails the second same-process canary with `e5rtError` 13, including when
  retaining one recognition request or explicitly selecting GPU execution. First recognition took
  65.09 / 61.88 seconds. These disconfirm request lifetime & GPU selection as sufficient fixes;
  they do not establish an operating-system root cause. PDF reading invoked no OCR.
- Fresh installed 0.1.128 idle measurement: 25 samples over 12.17 seconds, 425.68 MiB app coalition,
  including 365.88 MiB owned WebContent; combined CPU 0.00175%. Supplied 0.1.127 logs contain 79 info
  events, zero warnings/errors, malformed records or dropped records. Current installed session
  likewise contains 171 info events with no warning/error/panic or malformed records. Clean logs do not resolve
  the installed 1,009.71 MiB stress peak. No candidate from these comparisons entered production.
- Evidence: `.cache/pdf-graphics-diagnosis-130/summary.json`, `installed-idle-summary.json`,
  `.cache/ocr-proof-130/` & `.cache/pdf-native-raster-130/`. R2 remains on hold.

## Background proof follow-up — release hold remains

- Installed 0.1.128 still fails the resource criterion: six cycles / 78 tab & zoom actions peaked
  at 1,009.71 MiB, including 895.09 MiB in ViewRight's renderer. A fresh 12-second idle sample
  measured 461.93 MiB total with combined CPU below 0.01%. Pasted 0.1.127 diagnostics contain
  79 info events, zero warnings/errors, no malformed records & no panic events.
- Canvas tracing found a 97.97 MB synchronous logical high-water & 3.81 GB cumulative dimension
  allocation, while native graphics accounting remains much larger. Full-frontend native WK
  comparisons for document cleanup, flattened page images, canvas reuse, a 4M pixel cap, print
  rendering & offscreen scratch canvases all completed three cycles without resolving the peak.
  These mocked-IPC comparisons are diagnostic evidence, not installed acceptance.
- Accurate Vision's production request options recognized the canary after 60.82 seconds. A second
  request in the same diagnostic process failed with native `e5rtError` 13. This does not establish
  OCR release health; diagnostic Swift termination is separate from ViewRight's clean logs.
- Full PDF setup-recovery prototype was rejected after review found mixed-edit preview fidelity
  & missing secure URL failures. Source now refuses setup preparation with dirty PDFs, leaving
  the window & edits intact and requesting Save or Close first. Six focused setup tests,
  all 265 frontend files / 2,314 tests, typecheck & frontend build pass. This guard is not yet
  in the installed 0.1.128 binary.
- Evidence: `.cache/pdf-graphics-diagnosis-129/summary.json`, native traces, idle samples & focused
  test output. Failed prototypes remain outside shipped source. R2 remains on hold.

## 0.1.128 Mac candidate — packed masks & bounded OCR

- Mac PDF reading now retains compact 1-bit image masks instead of expanding them into worker
  RGBA bitmaps. Normal image decoding & stamp encoding retain OffscreenCanvas support. Both
  production minified & readable PDF.js workers are patched through the pinned pnpm dependency;
  release input hashes include `patches/**`. Windows mask decoding is unchanged.
- Native WebKit scan comparison completed 18 renders per case: baseline 632.14 MiB versus packed
  masks 372.55 MiB. These isolated figures cover wrapper, renderer & GPU; timing varied with host
  load. Production-worker pixel comparisons pass 18/18, including inverse masks & partial rows.
- Full real-frontend/native-WebKit stress with mocked file IPC passes three cycles, page-50
  navigation, zoom, switching & close: 861.2 MiB conservative peak, 60/60 resources released,
  foreground app unchanged. Corrected sampler enumerates the full PID list before launch; earlier
  incomplete-baseline wrapper totals are superseded. This is not installed Tauri acceptance.
- Explicit OCR no longer runs a redundant live availability probe first. One native page worker
  runs at a time; a 90s caller timeout restores UI responsiveness while the worker retains its
  permit until native recognition exits. Accurate Vision compilation still stalls on this host;
  no silent fast-mode fallback or OCR health claim is made.
- Verification: frontend suite's 263 unaffected files passed; repaired transport tests & new worker
  guard pass 11/11. Typecheck, lint, guards, fonts, DOCX 24/24, build, module graph, associations,
  native workspace tests excluding two known live Vision failures, clippy & dependency audit pass.
  Hidden browser stamp/ink/FreeText saves pass. Independent component review passes for both fixes.
- Evidence: `.cache/pdf-memory-proof-127/full-app-attributed-summary-128.json`,
  `static-ab-summary-128.json`, `runs/fidelity-production-128.jsonl`, `functional-browser-128.log`.
- Mac build `viewright-0.1.128-82cc5fcb` is signed, notarized & sealed. Installed universal binary
  matches DMG; Gatekeeper accepts it. Audit draft was restored byte-for-byte after the build.
- Installed background acceptance completed 78 tab/zoom actions over six cycles: peak 1,009.71 MiB
  total, including 895.09 MiB in ViewRight's own renderer; settled 448.94 MiB. Foreground stayed
  unchanged. All actions passed; 171 new info events, no warnings/errors; 32 PDF renders took
  16–305 ms (median 33 ms). Peak remains approximately 1 GB, so this is a reduction, not resolution.
  Evidence: `.cache/pdf-installed-proof-128/summary.json`, raw samples, AX actions & renderer vmmap.
- R2 remains on hold for remaining graphics peaks & stalled accurate Vision recognition. Source
  review also found dirty PDF edits are not serialized by setup recovery; do not use `--prepare-setup`
  with dirty PDFs until repaired. Native test restart used normal guarded close instead.

## 0.1.127 release hold — background native stress

- Installed Mac app completed 39 background tab/zoom actions across three PDF cycles without
  foreground changes or logged errors. Simultaneous app-owned physical footprint nevertheless
  peaked at 1,239.36 MiB, including 1,128.67 MiB in its WebKit renderer; subsequent settling reached
  482.74 MiB. The 1 GiB regression is not eliminated. R2 readiness remains on hold.
- The 32 observed page renders took 11–433 ms (median 73.5 ms). Clean logs do not establish bounded
  resource use. Evidence: `.cache/pdf-installed-proof-127/summary.json` plus raw samples & AX actions.
- Controlled native WebKit scan rendering reduced peak footprint from 668.3 to 347.0 MiB when
  OffscreenCanvas decoding was disabled, but median rendering became 2.8× slower. That option also
  conflicts with stamp-save support, so this experiment is not a shipped fix. Document cleanup
  between cycles did not materially reduce the peak. Evidence: `.cache/pdf-memory-proof-127/`.
- Accurate Apple Vision recognition stalls in native model compilation on this host; fast mode
  succeeds but supports fewer languages. Neither successful reading nor a fast-mode canary proves
  accurate OCR healthy. Evidence: `.cache/ocr-proof-127/`. Windows acceptance remains separate.

## 0.1.127 Mac candidate — PDF resource & editing repairs (2026-09-30)

- Reading now serializes page raster work, releases decoded images after paint, zeros discarded
  canvases, bounds expensive offscreen pages, & releases inactive pure-view panes. Editor managers
  & native OCR capability probing remain lazy until explicitly requested.
- Source text editing & annotations remain available; scanned-image text rewriting is deferred.
  Explicit OCR still supports search/copy. macOS Vision receives an aspect-preserving raster capped
  at 1800px on its longest edge, retaining accurate recognition & normalized coordinates.
- Repaired Standard-14 missing-width hit regions, annotation placement at current zoom including
  after save reload, redo event routing, & stale rendered previews after undoing the final source edit.
- Controlled installed 0.1.125 → 0.1.126 comparison on the same two-page scan at 176%: peak app
  coalition footprint 881.85 → 731.91 MiB; last-10-second median 531.77 → 353.76 MiB. Those figures
  predate 0.1.127's inactive-pane cleanup. Multi-document testing still reached ~1 GiB transiently;
  no claim that every graphics peak is eliminated. OCR was not the cause of that graphics peak.
- 0.1.126 was signed, notarized, installed, & native-tested; follow-up tests exposed the repairs
  above. 0.1.127 browser acceptance uses hidden Chrome; native foreground testing stopped at Adrian's
  request. Installed 0.1.127 without relaunch: codesign, stapling, Gatekeeper, universal slices,
  & installed binary equality to the mounted DMG all pass. Foreground acceptance of this build
  remains intentionally unrun; the app is left closed.
- Native OCR recognition of the copied scan passed through the actual Rust backend, but took
  73.49s; a separate canary passed in 88.63s & a later canary stalled. This does not prove cold-start
  or per-page latency fixed. A matching Swift Vision canary also stalled beyond 180s, isolating
  this delay to native recognition rather than Rust decode/resize. The dimension bound is not
  evidence of universally fast OCR.
- Source verification: 264 frontend files / 2,310 tests, typecheck, lint, production build,
  format/regression guards, DOCX fidelity 24/24, native PDF 95/95, & bundled font test pass. The full Rust workspace passes 294 tests with
  the two live Vision checks excluded after the timing diagnosis; rustfmt & clippy pass.
  Hidden browser workflows cover stamp/ink/FreeText save, click placement, & source edit activation.
- Source `d3020cace41d5b83b3ea0c42add2afd0ae3c47d3` is pushed; RightKit seal:
  `viewright-0.1.127-d3020cac`. Signed/notarized/stapled `ViewRight_0.1.127_universal.dmg`:
  25,996,121 bytes, SHA-256 `c7e910d3516c513643b3f403e77ce9be8e37cd40064717e4eb9d8af3fe5f0962`.
  App notary `13e2f923-4ae5-4e86-b1b1-439469ad6cf7`; installer notary
  `9b7e1189-3889-4d5d-bcb6-37d0081ccaf5`. Hardening clean. Prior 0.1.126 app is preserved at
  `/Applications/.ViewRight-0.1.126-backup.app`.
- Evidence: `.cache/pdf-fix-validation/` (native component diagnostics, memory samples, focused tests,
  hidden functional browser results). Mac build only; Windows & R2 publication remain separate.

## 0.1.111 mac patch — PDF encoded-font editing (2026-08-28)

- PDF editor layer now supplies pdf.js's required text-layer adapter; native editing now decodes &
  re-encodes Type0/Identity-H subset fonts through lopdf, with style-compatible fallback when a
  replacement glyph is absent. Supplied Car Sales deck edit passed extraction & rendered inspection.
- Source commits `3ea66598` (fix/version/legal) & `cfa7677c` (release pnpm pin) are pushed to
  `origin/main`. Verification passed: 61 PDF frontend tests, 15 native PDF tests, typecheck, legal
  release gate, rustfmt, production build, release doctor, stapling, Gatekeeper, codesign, & universal
  `arm64`/`x86_64` inspection.
- Signed, notarized, stapled installer: `ViewRight_0.1.111_universal.dmg`, 23,069,852 bytes, SHA-256
  `5a2e93bbcbb0a5c6e5929a16a265407be7cffe41a0107101fca449f963b5513b`. Updater: 22,345,556 bytes,
  SHA-256 `685ea71752c1786a69827d23d1063b1dfebe7cb07b2e19a38926b8912f0a1e72`. RightKit seal:
  `viewright-0.1.111-cfa7677c`.
- Published as public `patch` to R2; RightApps registration
  `b832d606-0ecb-4b8f-aae4-decb388d84a9`. Remote DMG & updater were re-downloaded byte-for-byte;
  both live updater endpoints return `0.1.111` / `patch` for Apple Silicon & Intel.

## 0.1.101 mac replacement candidate — dogfood repairs (2026-08-24)

- Markdown source drawer now shows readable exact source while lazy CodeMirror chunk loads.
- Markdown grouped undo/redo replays exact resolved edits, then reconciles through one O(n)
  prefix/suffix span; find/edit/save/undo/redo corruption regression & M5 performance budgets pass.
- Autosave setting now treats user mutation as authoritative when asynchronous SQLite hydration is
  still pending, preventing toggle reversion.
- DOCX painted tables expose table/row/cell/header roles plus row/column spans without visual changes.
- Verification: 237 frontend files / 1,888 tests, typecheck, lint gate, production build, hidden
  functional browser QA, 27 regression guards, 24/24 DOCX fidelity fixtures, 170 Rust tests, rustfmt,
  check, & clippy `-D warnings`. Signed/notarized 0.1.101 build & installed dogfood remain next; no
  upload authorized.

## 0.1.99 mac installer — complete HTML/Markdown rich editing (2026-08-24)

- HTML rich editing now includes in-flow block editing, font family/size, bold/italic/code/strike/
  underline, text color, highlight color, add/edit/remove link, insert/replace image, structural
  table/list actions, properties/source/wrap/unwrap/delete, and transactional Cancel/Done.
- External HTML links now open through the system browser; packaged QA opened `https://example.com`
  in Safari while ViewRight remained on `about:srcdoc`.
- Markdown now exposes H1-H6, bold/italic/strike/code, semantic `==highlight==`, lists, quote, link,
  image, fenced code, math, Mermaid, and insert tools. Arbitrary fonts/sizes/colors remain HTML-only
  because CommonMark/GFM cannot serialize them losslessly. Both formats support image insertion.
- Verification: 236 frontend files / 1,879 tests, typecheck, production build, format graph,
  regression guards, 24/24 DOCX fidelity corpus, 168 Rust unit tests plus two logging-contract tests,
  browser HTML acceptance, physical packaged WKWebView rich-edit acceptance, and clean runtime logs.
- Initial `adbb45c8` 0.1.98 installer is superseded: native QA found queued macOS association consent
  requests could leave `Applying…` visible while `CoreServicesUIAgent` held prompts. Corrected path
  runs each public `NSWorkspace` request on AppKit's main thread, retains callback ownership,
  serializes/deduplicates targets, & bounds each action with one shared deadline. Native QA then
  verified every selected group: seven format groups / 86 extensions, including canonical & Typora
  Markdown UTIs.
- Replacement installer: `/Volumes/D/claude/viewright/ViewRight_0.1.99_universal.dmg`, universal,
  SHA-256 `d084dd6e54bfe86a8338c669053ab5574b75498e5e71c1b73cc1f180d2a72492`,
  `22,020,190` bytes. App notarization `ec94f638-3a41-47ea-bb13-d640d16baa77` & DMG
  notarization `6b423fdc-4707-48aa-a5b8-82c5b01b162a` were accepted; app & DMG stapling validated,
  Gatekeeper reports Notarized Developer ID, hardening scan is clean, & RightKit seal is
  `viewright-0.1.99-381f7f22`.
- Signed installed-app QA reverified HTML rich controls, text/highlight/font-size palettes, external
  Safari routing, Markdown tools/image dialog, all seven association groups / 86 extensions, & clean
  shutdown. Build only: no R2 upload, updater manifest publication, GitHub Release, or other upload.
- Contract 15 installed matrix A–E now passes with real ViewRight/Typora install, reinstall, update,
  explicit-default, & Finder-open events. ViewRight 0.1.98→0.1.99 preserved explicit handlers;
  ViewRight did not reassert after Finder explicitly chose Typora. Final state restores both Markdown
  UTIs to `/Applications/ViewRight.app`, restores production app data hash-for-hash, & leaves both
  apps closed. Receipts: `.gstack/qa-reports/native-qa-2026-08-24/contract15-matrix-{evidence,result}-0.1.99.json`.

## 0.1.88 mac installer — six dogfooding fixes (2026-08-17)

- Source commits: `b0316997` (HTML site-root assets), `8de05415` (tab keep-alive, Markdown find,
  app-level zoom reset, Markdown back-to-top, rejection diagnostics), `26edf535` (zoom reset for both
  HTML preview modes), `e186d2fc` (version). All pushed to `origin/main`.
- Fixes carried: local HTML pages resolve assets across an inferred site root; revisiting a recent tab
  no longer cold-remounts it (MRU window of 8, protected tabs still unbounded); Cmd/Ctrl+F works on
  Markdown and its find bar sits beside the toolbar rather than below it; Ctrl/Cmd+wheel zoom has a
  persistent reset in txt/md/mdx and in both HTML preview modes (the sandboxed frame resets by
  message, plus in-frame Cmd/Ctrl+0); Markdown gained a threshold-gated back-to-top; unhandled
  rejections log their cause instead of "[object Object]".
- Verification: 194 files / 1,401 frontend tests, TypeScript clean, Biome clean, 27 regression guards,
  legal release gate 6/6. Independent completion validation returned PASS on each change set,
  including a sandbox trust review of the new `viewright-site` zoom-reset message.
- Installer: `/Volumes/D/claude/viewright/ViewRight_0.1.88_universal.dmg`, universal, SHA-256
  `9d725bcb5ecf12c48e9576f22d43f8c61c540c77dc0967623e2f131cd93606fe`, size `21,427,379` bytes.
  App and DMG both notarized and stapled; `stapler validate` passes and `spctl` reports `accepted`,
  `source=Notarized Developer ID`, `Developer ID Application: Adrian D'souza (6KLGD3LLKF)`.
  Hardening scan clean. RightKit seal: `viewright-0.1.88-e186d2fc`.
- The first build attempt died on `release step stalled: no output or file progress for 10m`. That is
  a watchdog default, not a build failure: a release-profile arch compile runs ~7-9 minutes silently
  and the managed target dir sits outside the dirs the watchdog samples for file progress. Rebuilt
  with `RIGHT_RELEASE_STALL_MS=1800000`. Worth raising permanently if arch compiles stay this long.
- Not done: no upload, no updater manifest, no GitHub Release — build only, as requested.
- `legal/THIRD_PARTY_NPM_LICENSES.html` still reports `Build provenance: ViewRight 0.1.86`;
  regenerating it invalidates its sha256 in `legal/legal-manifest.json`, so resealing that
  attestation remains a deliberate, still-pending release step.
- Still unconfirmed on an installed build: the WebView's handling of `viewright-site://` subresources
  inside the opaque-origin sandboxed iframe. The inlining fallback keeps images working regardless.

## HTML site-root asset parity (2026-08-17)

- Local HTML previews resolve relative assets across an inferred *site root* (nearest enclosing
  directory carrying `.git`/`package.json`/`Cargo.toml`/similar, capped at 12 levels, never the home
  or filesystem root, falling back to the document's own folder). This fixes local images that were
  unviewable whenever a page referenced anything above its own directory.
- Subresources are served over a new tokenized `viewright-site://` protocol with HTTP range support
  and no size ceiling, replacing base64 inlining for media. The preview carries a `<base>`, so
  `srcset`, `poster`, `@import`, inline `style="url()"`, `<track>` and fonts resolve natively.
  Inlining still runs underneath as a fallback, so images survive even if the protocol is
  unavailable.
- Grants are per tab, opaque, revoked on unmount, and independent per tab even on a shared root.
  They are display-only: MIME allowlist, `.env` denial, canonicalize-then-contain symlink checks,
  and `connect-src` deliberately excludes the scheme so a page cannot exfiltrate granted bytes.
- Verification: 145 Rust tests (fmt + clippy `-D warnings` clean), 194 files / 1,380 frontend tests,
  27 JS regression guards, `pnpm verify:js` green including production build, DOCX fidelity, and
  dependency audit. Rust protocol tests cover parent-relative serving, range requests, a 9 MiB file
  past the old 8 MiB cap, symlink escape, `.env` refusal, revocation, and percent-encoded names.
- NOT verified on-device: the WebView's handling of `viewright-site://` subresources inside the
  opaque-origin sandboxed iframe was not confirmed visually (screen-control access was declined during
  this session). The inlining fallback is what makes that risk non-fatal — images resolve through the
  widened root regardless. Confirm on the installed build before publishing.
- Also in this working state: document toolbar Find/Replace buttons removed in favour of the
  shortcut-opened overlay FindBar (`DocumentToolbarFind.tsx`, `index.css`).
- Open gap (non-blocking): no "Choose Site Root" picker when no project marker is found; the
  document's own directory is used, which matches prior behaviour.
- Independent completion validation returned `PASS` against the raw request (gallery case traced end
  to end, per-tab grant/revoke checked for cross-tab leaks, no security or behavioural regression
  found).

## 0.1.87 mac installer (2026-08-17)

- Version bumped to 0.1.87 (`ccee9a75`) because 0.1.86 was already sealed from `8ba6563a`, which
  predates the site-root fix. Source commits: `b0316997` (fix), `ccee9a75` (version),
  `3a824500` (`@rightkit/release` 0.2.61 → 0.2.62).
- The first build attempts failed at the Cargo-contract check with `managed agent request has
  conflicting CARGO_HOME`. Root cause was a stale pin, not the broker: `@rightkit/release@0.2.61`
  injected its own temp `CARGO_HOME` into `cargo metadata`, which the managed shim rejects. RightKit
  fixed this on 2026-08-15 (`078990c66`, shipped as 0.2.62) and every other product already
  pinned it; ViewRight was the one repo left behind. Adopting 0.2.62 (with the matching
  `minimumReleaseAgeExclude` entry, per the established first-party pattern) cleared it.
- Gates cleared en route: `RIGHT_RELEASE_CACHE_ROOT` is exported only by the login profile (agent
  shells must use `zsh -lc`); a legacy real `src-tauri/target` of Rust test fixtures blocked the
  target bridge until removed; a stray non-ViewRight `ax_probe.swift` blocked the clean-tree gate
  and was moved to `/Volumes/D/claude/`.
- `legal/THIRD_PARTY_NPM_LICENSES.html` still says `Build provenance: ViewRight 0.1.86`.
  Regenerating it invalidates its sha256 in `legal/legal-manifest.json`; resealing that attestation
  is a deliberate release step and was left undone. Release gate passes 6/6.
- Post-fix verification from a login shell: 194 files / 1,380 frontend tests green.
- Installer built: `/Volumes/D/claude/viewright/ViewRight_0.1.87_universal.dmg`, universal, SHA-256
  `dcb8c13d11fa2037558ab5a0b9e6f183f312fd3c53fc9711ff635a34f0293846`, size `21,424,618` bytes.
  App and DMG both notarized and stapled; `stapler validate` passes and `spctl` reports `accepted`,
  `source=Notarized Developer ID`, `Developer ID Application: Adrian D'souza (6KLGD3LLKF)`.
  Hardening scan clean. RightKit seal: `viewright-0.1.87-3a824500`.
- Not done: no upload, no updater manifest, no GitHub Release — build only, as requested.
- Still unverified on the installed build: the WebView's handling of `viewright-site://`
  subresources inside the opaque-origin sandboxed iframe. Open the gallery in the installed 0.1.87
  and confirm images render before publishing.

## Windows 0.1.84 responsive search toolbar + Markdown first-paint installer (2026-08-15)

- Find + Replace are separate toolbar buttons. Open search stays inline to toolbar's right on wide
  windows, moves to second row below `64rem`, & clicking active Find/Replace button closes it.
- Markdown no longer exposes dark outer loading shell while lazy chunks load. Loader now prefetches
  both Markdown chunks, with readable source text on reader surface as first-paint fallback.
- Verification passes: focused Biome, TypeScript, 194 files / 1,368 tests, 27 JS regression guards,
  127 Rust tests plus fmt/check/clippy, production build, DOCX fidelity, dependency audit, hidden browser
  QA, release doctor, updater signing, hardening scan, & inspected wide/narrow screenshots.
- Source commits: `6ba0b33e` (search behavior, Markdown first paint, regression QA, 0.1.84 sync) &
  `7b9a46e6` (hash-bound 0.1.84 legal manifest).
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.84_x64-setup.exe`, SHA-256
  `7714A17E781E981BCFEE690F82EE6C3A117EC754C6C9B921FB95E56C57210EC4`, size `9,138,960` bytes,
  Authenticode `Valid`. RFC3161 timestamp present; silent install exited 0 after closing running 0.1.83.
- Installed binary reports product/file version `0.1.84`, SHA-256
  `7A38E32E5B6FEA3F89D484BB36956E6A73B395A7C2E5CF644C0307E8541C766D`, & Authenticode `Valid`.
- Installed WebView2 QA passed Markdown, rendered MDX, TXT, HTML, searchable PDF, & DOCX. Every format
  kept open search inline to toolbar's right at 1500px, active-mode click closed it, supported formats
  exposed Replace, matches resolved, & console warnings/errors/exceptions/log errors stayed zero.
- RightKit seal: `viewright-0.1.84-7b9a46e6`; public R2 upload verified at
  `https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/windows/0.1.84/ViewRight_0.1.84_x64-setup.exe`.
  No updater manifest or GitHub Release publication was requested.

## Windows 0.1.83 signed document-toolbar Find/Replace installer (2026-08-15)

- Find/Replace now lives in one flat, in-flow row inside each searchable Markdown, MDX, TXT/source,
  HTML, PDF, & DOCX toolbar. Visible `Find` triggers remain available without covering document content.
- Repaired MDX iframe runtime regex escaping discovered during installed QA; rendered MDX preview now
  loads, searches, highlights, & reports match counts. Parse regression coverage prevents recurrence.
- Verification passes: Biome, TypeScript, 193 files / 1,366 tests, 27 JS regression guards,
  127 Rust tests plus fmt/check/clippy, production build, DOCX fidelity, dependency audit, hidden browser QA,
  release doctor, updater signing, & hardening scan.
- Source commits: `02b8f8bf` (toolbar Find/Replace integration + 0.1.83 sync) & `ca1def63`
  (MDX runtime repair + parse guard).
- Installer: `D:\Claude\viewright\ViewRight_0.1.83_x64-setup.exe`, SHA-256
  `7526C3D94B9B2F9835C423697FD28D00F8B5F159F3B0C3E9D02639680256F258`, size `9,138,088`
  bytes, Authenticode `Valid` with RFC3161 timestamp. Silent install exited 0.
- Installed binary reports product/file version `0.1.83`, SHA-256
  `A2958AF30DE1C400BE49C05CF34F9F6D959950AAEA5192EDB1F651EE9E38DB34`, & Authenticode `Valid`.
- Installed WebView2 QA passed Markdown, rendered MDX, TXT, HTML, PDF, & DOCX search with exactly one
  static toolbar-owned row, matching text, clear content geometry, Markdown/TXT Replace controls, &
  zero console warnings, errors, exceptions, or log errors. Screenshots:
  `.gstack/qa-reports/screenshots/viewright-installed-0.1.83-mdx-find.png` &
  `.gstack/qa-reports/screenshots/viewright-installed-0.1.83-docx-find.png`.
- RightKit seal: `viewright-0.1.83-ca1def63`; build only, not uploaded or published.

## Windows 0.1.76 signed Markdown live-editor dogfood installer (2026-08-14)

- Markdown now opens as one live rendered editor. One Source action opens editable raw Markdown over
  the same `MarkdownDocumentCore` and history, then returns without remounting the live surface.
- Structural tables are scroll-contained, keep alignment through column changes, and expose exact-range
  Source fallback. Code, math, Mermaid, raw, and semantic blocks share Edit/Source, Done/Cancel, and
  accessible error behavior while preserving original source.
- Concurrent block drafts use range-scoped identities, so editing one protected block cannot update or
  commit another. Cached code warnings now survive cold remounts.
- Verification passes: Biome, TypeScript, 190 files / 1,358 tests, production build, Rust
  fmt/check/test/clippy, DOCX fidelity, dependency audit, and hidden production browser QA covering
  rendered tables, Mermaid Edit/Done/Cancel/Source, shared undo, tab switching, and scroll restore.
- Source commits: `ab72e6e1` (Markdown live-editor integration) and `9574a681` (0.1.76 release sync).
- Installer: `D:\Claude\viewright\ViewRight_0.1.76_x64-setup.exe`, SHA-256
  `BFB5545B912952B0E4E24BE66BDA33CE723339C3011A8FE12DBA450C5924F5AC`, size `9,136,464`
  bytes, Authenticode `Valid` with RFC3161 timestamp. Silent install exited 0.
- Installed binary reports product/file version `0.1.76`, SHA-256
  `0B8A889DF65846EF96F0986994B28E632A375195F0FE47F58C0115A4E6ED96AB`, and Authenticode `Valid`.
- Installed WebView2 QA proved one live surface, editable source escape hatch, styled/aligned table,
  Mermaid Edit/Done rendering, math/code/raw rendering, and 58 runtime events with 0 warnings/errors.
  Screenshot: `.gstack/qa-reports/screenshots/viewright-installed-0.1.76-markdown-live.png`.
- RightKit seal: `viewright-0.1.76-9574a681`; build only, not uploaded or published.

## Markdown + HTML editor implementation status (2026-08-14)

- Current source implements a reading-column-left-aligned toolbar, toolbar-height + 12px Markdown content inset, rendered select-all, URL-first
  link insert/edit/remove with local references, transactional image URL/local/paste/drop flows with
  alt/title editing, structural GFM tables, and Markdown source-range/history performance paths.
- Current HTML source implements scoped block editing in Safe + Interactive (pre-script source identity,
  trusted-user entry, exact current-source range + checksum validation, typography-preserving
  geometry overlay kept over rendered preview), inert raw islands, explicit sanitization, +
  one-patch-per-Done with one history entry + one rendered-revision preview update. Markdown H1/H2/H3
  use structural ProseMirror transactions instead of inserting visible marker text.
- Shared block drafts, Markdown protected-block routing, HTML Safe block targeting, lifecycle resolution, & performance counters are implemented in current working source.
- Mounted-tab resources now mount the selected router in the tab-click commit, never paint an empty
  active shell, then keep only active + recent ordinary routers live. Older inactive tabs hibernate;
  draft/dirty/saving protection, bounded Markdown/HTML caches, & per-tab view/scroll state remain intact.
  A 50-tab mixed stress test holds ordinary live-router plateau at two.
- Expanded sidebar keeps active-tab star + close actions visible while inactive-tab actions appear on hover or keyboard focus.
- Current-source verification passes: TypeScript, Biome, 190 test files / 1,358 tests, regression
  guards, production build, Rust fmt/check/test/clippy, DOCX fidelity, dependency audit, & hidden
  production browser QA. Prior signed Windows WebView2 Markdown/HTML inline-edit acceptance remains valid.
- Packaged Windows native clipboard/drop acceptance remains pending; current source-level drop routing suppresses duplicate native `open-file` events while preserving non-image drops. Installed WebView2 acceptance now proves Markdown structural headings plus Interactive HTML styled inline editing/commit.

## Windows 0.1.75 signed dogfood installer (2026-08-14)

- Restored inline-editor dialog semantics, made transparent computed block backgrounds resolve to opaque app panel colour, removed obsolete edit-fingerprint DOM stamping, & removed dead HTML view-change prop wiring.
- Biome, TypeScript, full HTML suite (10 files / 116 tests), release doctor, raw EXE + installer signing verification, updater signing, hardening, silent install, & installed WebView2 QA passed.
- Source commits: `e7bedcf8` (HTML overlay corrections) & `5bad6a74` (0.1.75 release sync), pushed to `origin/main`.
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.75_x64-setup.exe`, SHA-256
  `61CD2A14F9137A9F7CEEC4DBE0EC474637EF2DA415BE3B6161A76DA164A79AB8`, size `9,133,896` bytes,
  Authenticode `Valid` with RFC3161 timestamp.
- Installed binary reports product/file version `0.1.75`, SHA-256
  `7AAE66B84DCB20202C3922B452A3B8C64F2BB7126E37BDF5F86EB409139AF42C`, & Authenticode `Valid`.
- Installed QA proved `role="dialog"`, `aria-modal="true"`, opaque `rgb(17, 19, 24)` overlay background, rendered-style preservation, structural Markdown H1, & HTML Done application. Runtime sample: 67 info events, 0 warnings/errors, max 152 ms.
- RightKit seal: `viewright-0.1.75-5bad6a74`; build only, not uploaded or published.

## Windows 0.1.74 signed dogfood installer (2026-08-14)

- Restored rendered Markdown structural toolbar operations, left-aligned toolbar placement, & true styled inline HTML block editing in Safe + Interactive without full-page mode changes or refusal dialogs for editable blocks.
- Frontend suite passed 188 files / 1,337 tests; TypeScript, release doctor, raw EXE signing, installer payload verification, updater signing, hardening scan, & installed native QA passed.
- Source commits: `83336cb9` (rendered inline editing fixes) & `d81ff44a` (0.1.74 release sync); local only.
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.74_x64-setup.exe`, SHA-256
  `585973BBBA0FFDDFC6059667887175276A9F22D21969915C1EDE85788A1DCBEA`, size `9,134,496` bytes,
  Authenticode `Valid` with RFC3161 timestamp.
- Silent install exited 0. Installed binary reports product/file version `0.1.74`, SHA-256
  `F221670EC95B2FA6E1553F652847155EA85BA1E0C87BFCFB93965F521A46197E`, & Authenticode `Valid`.
- Installed WebView2 QA proved left toolbar alignment, paragraph-to-H1 structural conversion, Interactive HTML double-click inline entry, rendered typography inheritance, Done application, & editor exit. Runtime log sample: 243 info, 0 warnings/errors, p95 71 ms, max 153 ms.
- RightKit seal: `viewright-0.1.74-d81ff44a`; build only, not uploaded or published.

## Windows 0.1.65 signed installer (2026-08-11)

- Restored stable fused sidebar styling for active HTML documents, removed duplicate custom header tooltips, and added an accessible clear control to the filename filter.
- Granted the native background-color capability so maximize resize pixels match the selected reading surface; native background failures and settled resize duration/dimensions are now logged.
- Focused UI/HTML suites passed 54/54, TypeScript passed, hidden browser functional QA passed, and legal release contracts passed 6/6.
- Source commit: `118d938e` on `main`, pushed to origin.
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.65_x64-setup.exe`, SHA-256
  `EA7F9CE29AA8DE6017C184ED6464D771FD04E3DADBA35DA048003BE5CA4B5447`, size `9,051,000` bytes,
  Authenticode `Valid` with RFC3161 timestamp.
- RightKit seal: `viewright-0.1.65-118d938e`; raw EXE and installer signatures verified, installer payload matched the signed EXE, updater signature generated, and hardening scan passed. Build only; not uploaded or published.
- Silent install exited 0. Installed binary reports product/file version `0.1.65`, SHA-256
  `E739E3CB7AB5A7A43C56B44ACB6B516A5D8EB40103075038439B629E75AFC671`, and Authenticode `Valid`.

## Windows 0.1.63 signed installer (2026-08-11)

- Fixed every actionable gap in the attached Markdown v2 review: hybrid view starvation, structural block fallback, multi-paragraph list serialization, nested parent identity, deep nested caret restoration, dirty frontmatter preservation, and repeated marked-text source mapping. Soft-wrap normalization remains intentional.
- Replaced the right-side vertical Markdown controls with a horizontal top-right strip and placed the 320x637 inspector below it without content-plane reflow or horizontal scrolling.
- Independent Oracle review passed after its no-op Save regression was fixed. Focused Markdown suites passed 48/48; `pnpm verify` passed 166 frontend files / 1,148 tests plus TypeScript, lint, production build, Rust gates, DOCX fidelity, and dependency audit. Hidden browser QA passed with five warm Markdown switches at 61–81 ms.
- Source commits: `fecae0f5` (Markdown fixes) and `292ceca9` (0.1.63 release sync).
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.63_x64-setup.exe`, SHA-256
  `A6A2245E82BA38B160EB6D73A5532B7A6B82C8255BB315481F2CD44AFC063209`, size `9,050,760` bytes,
  Authenticode `Valid` with RFC3161 timestamp.
- RightKit seal: `viewright-0.1.63-292ceca9`; raw EXE and installer signatures verified, updater signature generated, and hardening scan passed. Build only; not uploaded or published.

## Windows 0.1.62 signed installer (2026-08-11)

- Kept rendered Markdown, MDX, and HTML panes paint-warm so switching tabs no longer visibly repaints older documents; hidden functional QA measured five Markdown switches at 49–82 ms.
- Added keyboard navigation and activation to the DOCX table picker, isolated print preview to four required Tauri permissions, and removed two unused diagnostics IPC aliases.
- `pnpm verify` passed: 165 frontend test files / 1138 tests, TypeScript, lint, production build, Rust fmt/check/test/clippy, DOCX fidelity, and production dependency audit. Hidden browser functional QA passed on rerun.
- Source commits: `c2eba7ee` (fixes) and `0778319f` (0.1.62 release sync).
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.62_x64-setup.exe`, SHA-256
  `AB57F9BC20D8F2FAB6FA6ECCF44E01BC0D5ACE3ED781FB6B120633A47CB90891`, size `9,050,280` bytes,
  Authenticode `Valid`.
- RightKit seal: `viewright-0.1.62-0778319f`; raw EXE and installer signatures verified, installer payload matched the signed EXE, and hardening scan passed. Build only; not uploaded or published.

## Markdown Architecture v2 integration (2026-08-07; scope corrected 2026-10-17)

- Correction (2026-10-17, issue #278): the August "complete" claim is withdrawn. The 14-packet Markdown Architecture v2 dispatch is **not complete**. Packet 13 (hardening and final gate) is not closed: no green run exists for the current tree and installed Mac and Windows QA has not run.
- Landed in the tree (evidence: `src/documents/markdown/` modules; Rust `save_markdown_asset`, `commit_markdown_asset`, `rollback_markdown_asset` in `src-tauri/src/commands/markdown_resources.rs`; `index_markdown_folder` in `src-tauri/src/commands/markdown_index.rs`): text buffer, change map, history, source map, ProseMirror projection, TypeScript analysis and diagnostics, transactional assets, folder/references index, frontmatter/outline, protected block editing, structured editors, export, HTML sanitization, and performance budgets.
- There is no Rust analysis orchestrator and no `run_markdown_analysis` command; analysis is TypeScript-only by decision.
- The August gate figures below are historical (2026-08-07 run, before later consolidation). They are not a current result: 146 frontend test files / 1051 tests, 103 Rust tests, TypeScript, lint, regression/icon/brand/font/DOCX gates, production Vite build, Rust fmt/check/test/clippy, and production dependency audit.
- UI shells landed for table, code block, math, and Mermaid protected editors, plus the insert menu and protected-block host.
- Fixed flaky Rust `logs_contract` test by making temp log filenames unique and removing stale files.
- Updated `pdfjs-dist` to `^6.2.108` and `mermaid` to `^11.16.1`; `mermaid@11.16.1` excluded from the 7-day `minimumReleaseAge` quarantine.
- Authority files (`docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `PRODUCT.md`, `docs/GO-TO-MARKET.md`) untouched.
- Ledger updated in `docs/plans/markdown-architecture-v2-status.md`.

## Centered modal Windows print preview + signed installer (2026-07-29)

- Restored a centered, decorated native print-preview modal sized just inside the parent window.
  ViewRight disables parent input until preview closes, then restores focus.
- Native Windows QA verified full titlebar/dialog top visibility, no horizontal scrollbar, blocked
  document-tab switching, Escape close, and restored parent input.
- `pnpm verify` passed: 103 JS test files / 720 tests, Rust guard 108 tests, production build,
  hardening checks, and production dependency audit.
- Source commit: `4635c800` (`fix(print): restore centered modal preview`); version commit:
  `8aec77b7` (`chore(release): bump to 0.1.48`).
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.48_x64-setup.exe`, SHA-256
  `D0141303EE3E87E711E6E57F7DAC31AD124E577C505792D232B94CFF0BE5F342`, size `8,935,144` bytes,
  Authenticode `Valid`.
- RightKit seal: `viewright-0.1.48-8aec77b7`; hardening scan clean.
- Published patch tier to `rightapps-downloads/viewright/installers/windows/current/ViewRight_x64-setup.exe`;
  RightApps registration `146a7cda-2b54-4749-83d6-75c063652526`.
- Live updater manifest returns `0.1.48` / `patch` with signature; public R2 re-download returned
  `8,935,144` bytes and matched local SHA-256 byte-for-byte.

## Clean Windows browser print preview + signed installer (2026-07-29)

- Restored WebView2 browser print preview through native `ShowPrintUI(BROWSER)`; Windows system
  dialog was rejected because it cannot preview WebView2 content.
- Added final `@page { margin: 0 !important; }` guard for every format, suppressing Chromium's
  ViewRight/date/time headers; Markdown/TXT now use cloned page padding, smaller type, and tighter
  leading to reduce page count and preview work.
- Print suite `12/12`, TypeScript, Rust format, and Windows `cargo check` passed.
- Source commit: `5c1d84fe` (`fix(print): restore clean Windows preview`).
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.46_x64-setup.exe`, SHA-256
  `81D5A80391ABFD065716909B7F31EDB388E6C30B66BFCA32AB7AB0B6CAB77E32`, size `8,923,952` bytes,
  Authenticode `Valid`.
- RightKit seal: `viewright-0.1.46-5c1d84fe`; hardening scan clean.
- Published patch tier to `rightapps-downloads/viewright/installers/windows/current/ViewRight_x64-setup.exe`;
  RightApps registration `c3f75143-4d97-474c-9394-a1e5a1ffe665`.
- Public R2 re-download returned `200` & matched local size and SHA-256 byte-for-byte.

## Windows native system print dialog + signed installer (2026-07-29)

- Replaced Wry's Windows `window.print()` browser-preview path with WebView2
  `ShowPrintUI(COREWEBVIEW2_PRINT_DIALOG_KIND_SYSTEM)`.
- System dialog removes Chromium's ViewRight/date/time headers, avoids embedded preview geometry,
  and opens without pre-rendering browser thumbnail sheets. macOS print path is unchanged.
- Print suite `12/12`, TypeScript, Rust format, and Windows `cargo check` passed.
- Source commit: `63ea8c6b` (`fix(print): use Windows system dialog`).
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.45_x64-setup.exe`, SHA-256
  `A770F2C3B8D9FC9DF421339769536D1DECAF4019DCB318C9D1272753B0464082`, size `8,925,200` bytes,
  Authenticode `Valid`.
- RightKit seal: `viewright-0.1.45-63ea8c6b`; hardening scan clean.
- Published patch tier to `rightapps-downloads/viewright/installers/windows/current/ViewRight_x64-setup.exe`;
  RightApps registration `f18b84b1-331a-42bd-b366-f1e7827350e1`.
- Public R2 re-download returned `200` & matched local size and SHA-256 byte-for-byte.

## Windows print host sequencing fix + signed installer (2026-07-29)

- Fixed Windows native print sequencing: every print now replaces any stale body-level print host
  before mounting current HTML, PDF, Markdown, TXT, DOCX, MDX, or image content.
- Regression coverage: sequential HTML -> text print without `afterprint` keeps exactly one current
  host; focused print suite `12/12`; `pnpm typecheck` clean.
- Source commit: `bdddcec5` (`fix(print): replace stale Windows print host`).
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.44_x64-setup.exe`, SHA-256
  `01BC3BD7E11CFD60BF3BA2E9FA86622116E0A935F7DE61683D0EFD81389C8A19`, size `8,924,928` bytes,
  Authenticode `Valid`.
- RightKit seal: `viewright-0.1.44-bdddcec5`; hardening scan clean.
- Published patch tier to `rightapps-downloads/viewright/installers/windows/current/ViewRight_x64-setup.exe`;
  RightApps registration `6491e437-9891-4525-94a5-e7ec55390796`.
- Public R2 re-download returned `200` & matched local size and SHA-256 byte-for-byte.

## 2026-07-29 — Windows 0.1.43 signed installer built (print repair)

- Fixed Windows printing so Markdown and TXT print document-only snapshots instead of app chrome,
  editor scroll containers, or virtualized editor DOM. Added white-paper typography and wrapping for
  code/tables; normalized HTML print margins and overflow while preserving dedicated DOCX, MDX,
  image, and PDF print routes.
- Focused print tests passed (**31/31**), adjacent HTML/MDX/DOCX/image/PDF tests passed (**43/43**),
  and TypeScript passed. Source/version commit: `4bbf0f9a`; RightKit
  `@rightkit/release@0.2.44`, seal `viewright-0.1.43-4bbf0f9a`; hardening scan clean.
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.43_x64-setup.exe`, SHA-256
  `CF63F1393D12223A80422A96863C342426CA3BE307C54B80C068712C5B9DC2D8`, size `8,921,880` bytes,
  Authenticode `Valid`. Signer `CN=Damned Ventures LLC`; RFC3161 timestamp verified.
- Published patch tier to `rightapps-downloads/viewright/installers/windows/current/ViewRight_x64-setup.exe`;
  RightApps registration `01843cc2-24c9-44db-9d70-a74492a129eb`. Public R2 re-download matched
  `8,921,880` bytes and SHA-256 exactly; live Windows updater manifest reports version `0.1.43`.

## 2026-07-26 — macOS 0.1.29 patch published (source preview repaint fix)

- Fixed the remaining Markdown/MDX source-editor repaint gap: source edits now update the local
  rendered pane synchronously while the source drawer stays open. Added a real CodeMirror-to-preview
  regression test; focused split-pane tests passed (**9/9**), adjacent Markdown/MDX/tab tests passed
  (**18/18**), browser QA passed while typing, and the full JavaScript gate passed (**101 frontend
  files / 698 tests**) with regression guards, fonts, DOCX fidelity, and production Vite build.
- Release source fix: `d0835832`; synchronized release bump: `66665a5d`; RightKit release
  `@rightkit/release@0.2.44`, seal `viewright-0.1.29-66665a5d`. Apple accepted and stapled app
  submission `2a2d4e83-eb6a-484e-adc1-ac4e7152e3da` and DMG submission
  `814e4cba-1d21-4d03-9b50-c8133f9a00d2`; hardening scan and DMG stapler validation passed.
- RightApps patch registration: `b0902ee9-230f-4fbc-83aa-37b68a4ce967`. Live public artifacts
  match the seal byte-for-byte: DMG `viewright/installers/mac/current/ViewRight_universal.dmg`
  — **21,125,125 bytes**, SHA-256 `bb0a5aa933b877a2d4bc1270d9fd44960c426174f971186c6b1c0bb3128fd96a`;
  updater `viewright/installers/mac/current/ViewRight.app.tar.gz` — **20,400,842 bytes**, SHA-256
  `5cec0e9c236647aa55b65e7c194a33d8f9f156409277511d2cf0441da95f3bb7`. Both public R2 objects
  were downloaded and compared against the sealed artifacts; both public updater manifests report
  version `0.1.29`, tier `patch`.
- Release caches are now externalized on this Mac through the existing RightKit
  `RIGHT_RELEASE_CACHE_ROOT` override; no RightKit code change was required.

## 2026-07-26 — macOS 0.1.28 patch published (live Markdown preview while typing)

- Fixed Markdown and MDX split panes so the rendered preview refreshes immediately as source is
  edited, without requiring focus to leave the source editor. The regression covered the external
  edit snapshot/subscription path introduced by the shared live-edit optimization. Source fix:
  `46290d95`; synchronized release bump: `c2ea44e4`.
- Focused split-pane tests passed (**11/11**); the full JavaScript gate passed (**101 frontend
  files / 697 tests**), and the release doctor, TypeScript check, production Vite build, and native
  macOS build all passed. RightKit release: `@rightkit/release@0.2.44`, seal
  `viewright-0.1.28-c2ea44e4`.
- Apple accepted and stapled the app submission `ac405992-7bcd-4616-9cf5-8b6f877c7b18` and DMG
  submission `5d839b5a-72e6-44bd-bcb0-6b8043a7eed3`; the RightKit hardening scan and DMG
  stapler validation passed. RightApps patch registration: `c9ba4dec-0361-4368-8f20-b7651a6f1a77`.
- Live public artifacts match the seal byte-for-byte: `viewright/installers/mac/current/ViewRight_universal.dmg`
  — **21,123,510 bytes**, SHA-256 `be8eef964b29b4ee2640c5249ed80b497bb9761208b207110da6e470038d5de5`;
  updater `viewright/installers/mac/current/ViewRight.app.tar.gz` — **20,401,205 bytes**, SHA-256
  `e524137ab73721db5a0e7378f42db0470b0ee90ae44c17ff4b227fc338e6d626`. Both public R2 objects
  were downloaded and compared against the sealed artifacts; both public updater manifests report
  version `0.1.28`, tier `patch`.

## 2026-07-26 — macOS 0.1.27 patch published (native Command shortcut labels)

- macOS shortcut labels now render the native Command symbol (`⌘`) instead of Control/Ctrl
  throughout the visible action bars, empty states, command palette, DOCX toolbar, Markdown/text
  toolbars, link actions, and shortcut toasts. Windows/Linux display remains unchanged. The shared
  formatter also uses native macOS Option, Shift, and Escape labels. Added platform formatter tests.
- Canonical `pnpm verify` passed on the released source from commit `6f3fdb61`: **101 frontend
  files / 696 tests**, **103 Rust tests**, TypeScript, lint, regression/icon/brand/font/DOCX/legal
  gates, production build, fmt/check/clippy, and production dependency audit. RightKit release
  doctor passed with `@rightkit/release@0.2.44` and `pnpm@11.12.0`.
- Sealed release `viewright-0.1.27-6f3fdb61` used the signed/notarized/stapled universal macOS
  lane. Apple accepted final app submission `52046c88-d354-4289-bdf7-39323f34f330` and DMG
  submission `1c6284d6-8ead-4fcd-9710-bce463fbc2b1`; Gatekeeper, codesign, stapler, and the
  RightKit hardening scan all passed. RightApps patch registration: `0f9f959a-929c-48bb-a7e6-bc035dd30ed2`.
- Live public artifacts match the seal byte-for-byte: `viewright/installers/mac/current/ViewRight_universal.dmg`
  — **21,125,160 bytes**, SHA-256 `d0fb5d74ae66460f007ea1934d81380afd9e9fc6fe15df59b00eacf66fdc3031`;
  updater `viewright/installers/mac/current/ViewRight.app.tar.gz` — **20,400,545 bytes**, SHA-256
  `25ad17830dd82ad105930f767266d8ecb10293f9f6bf98ba2763f9bb9be5fe4c`. Both public R2 objects
  were downloaded and compared against the sealed artifacts.

## 2026-07-21 — macOS 0.1.24 patch published (final compact Settings + sealed pipeline)

- Finished the compact Settings redesign. About now shows the version once, keeps identity and
  contact details at the top, and anchors the license and legal information along the bottom.
  Theme controls are four full-width stacked rows — Shell, Body, Interface accent, and Code accent
  — and the Settings shell/body now recolor live with the selected appearance.
- Hidden-browser QA covered all six Settings pages at the target viewport: every page fit its
  616-pixel content area without scrolling, About contained one version label, the license stayed
  bottom-aligned, and selected shell/body colors matched their computed styles. `designer-detect`
  returned no findings. Canonical `pnpm verify` passed on the released 0.1.24 source: **100 frontend
  files / 694 tests**, **103 Rust tests**, TypeScript, lint, regression/icon/brand/font/DOCX/legal
  gates, production build, fmt/check/clippy, and production dependency audit.
- Adopted the sealed RightKit release contract at `@rightkit/release@0.2.35` with
  `pnpm@11.12.0`: tier-neutral build, explicit patch/update upload commands, detached clean-source
  worktree, immutable sealed artifacts, and named-seal publication. The release source is
  `ddfbca80d295e176c502b2f1aad7d45122fd9670`; release ID
  `viewright-0.1.24-ddfbca80`; RightApps registration
  `7516134d-03d0-4ee3-98c2-77a09bbe13b3`.
- Apple accepted Tauri app submission `b388bf84-8e4a-410a-8eb5-bc1695c4e2c6`, final app
  submission `f973ffe2-bcb7-43c6-b340-5e1d9ce452c4`, and DMG submission
  `729ded45-c3ac-4c1e-b5c0-edd323789580`. Independent verification passed Minisign, Developer ID,
  Gatekeeper, app and DMG stapling, DMG checksum, mounted-app version, universal `arm64 + x86_64`
  architecture, and the standalone hardening scan.
- The live public artifacts match the seal byte-for-byte: DMG **21,121,549 bytes**, SHA-256
  `e2e8bdda7aa51c7f625770651c5fde96f993900e0c59daa75e98821d0baf1d4d`; updater
  **20,395,223 bytes**, SHA-256
  `b2e3fb8d02b35dbb6b5fb0e694bc25bc931756d0eb905b63bbd12d1c5ba056b5`; signature **408 bytes**,
  SHA-256 `f2b15df7c89ed9b3df42f8d93ff4a3526d9375673a3bdce4fd4a1f6560ceb04c`. The downloaded DMG
  remains Gatekeeper-accepted and stapled. The live updater API reports version `0.1.24`, tier
  `patch`, and the 408-character signature for both Mac architectures.

## 2026-07-21 — macOS 0.1.23 patch published (configurable themes + compact About)

- Replaced the fixed theme chooser with a finite, independently configurable appearance system.
  Users can start from Dark or Light, select a curated preset, then choose Shell, Body, Interface
  accent, and Code accent separately. Surface choices are Black, Night, Ink, lifted Obsidian,
  Paper, and Parchment; accents remain limited to the app palette and automatically use their
  contrast-safe dark/light variant. Added Black & Grey, preserved ViewRight Night, Ink & Copper,
  Obsidian & Iris, and Parchment & Sienna, and kept existing stored theme selections compatible.
- Folded update controls and lifetime-update licensing into the compact About page, removed the
  redundant Updates navigation/page title, and corrected the auto-update switch and check-button
  layout. Theme tokens now propagate through the app shell, document body, HTML, DOCX, appearance
  popover, and command palette.
- Hidden-browser QA passed for the normal and throttled app, including the Settings configurator,
  custom Black shell + Paper body + Iris/Teal combination, and compact About page, with no console
  errors or warnings. `designer-detect` returned no findings. Canonical `pnpm verify` passed on the
  released 0.1.23 source: **100 frontend files / 693 tests**, **103 Rust tests**, TypeScript, lint,
  regression/icon/font/DOCX/legal gates, production build, fmt/check/clippy, and production audit.
- Published from pushed commit `994b551` with `pnpm publish:patch:mac`. Apple accepted Tauri app
  submission `6a30fb64-dd07-4efa-84dd-68ef238a371d`, final app submission
  `8e6b6010-2013-4ce3-bba7-68482ba14166`, and DMG submission
  `57df7431-708a-4ffa-b7d6-236f5b5eaf11`; app and DMG staple validation passed and the RightKit
  hardening scan was clean. RightApps patch registration:
  `2f877c76-684f-40ad-982d-b7a3037c8711`.
- Independent live verification matched every registered artifact byte-for-byte:
  `viewright/installers/mac/current/ViewRight_universal.dmg` — **21,120,214 bytes**, SHA-256
  `9eead003c8b1ea22d8d0458345fec3287dae8d1bae460630501396436f26ee93`; updater
  `viewright/installers/mac/current/ViewRight.app.tar.gz` — **20,395,104 bytes**, SHA-256
  `ba59c0c69a40ea5057185f2d8304b000be338524cb7e2d22d0018646b78ca696`. Both live objects return
  HTTP 200 at those sizes; the live manifest reports version `0.1.23`, tier `patch`, and signed
  arm64/x86_64 entries. The published DMG is Developer ID accepted, notarized, and stapled.

## 2026-07-21 — macOS 0.1.22 patch published (Settings, clear recents, Open With diagnosis)

- Settings now opens on a redesigned, customer-facing **About** page. **About**, **Updates**, and
  **Diagnostics** are the first App items; Updates owns the explicit check action, auto-update
  switch, update status, and licensing. The internal git/build stamp was removed from the product
  entirely. The former `+dirty` suffix only meant the binary was built while its source checkout
  had uncommitted changes; it was developer provenance and never belonged in customer UI.
- The Recents popover now offers **Clear recent files**. The native command deletes the recent-file
  rows (including their view-position metadata) while preserving pinned files, open documents, and
  the restored session. A SQLite regression test pins that boundary.
- Corrected the reported macOS **Open With** diagnosis. The 0.1.21 app bundle's 12 document records,
  UTI claims, 82 extensions, and labeled icons were valid. The failing PDF itself also carried a
  stale `com.apple.LaunchServices.OpenWith` extended attribute pointing at `app.viewright`; macOS
  classified that as a redirected binding and rejected the document before ViewRight received an
  open event. Removing only that per-file override fixed `open -a ViewRight` while retaining the
  file's quarantine, provenance, and download metadata. This can affect **any supported format**
  whose individual file has the stale override; it is not a PDF decoder or six-format limitation,
  and an app update cannot rewrite arbitrary customer file attributes.
- Canonical `pnpm verify` passed on released source: **100 frontend files / 693 tests**, **103 Rust
  tests**, TypeScript, lint, regression/icon/font/DOCX gates, production build, fmt/check/clippy,
  and production dependency audit. Hidden-browser Settings QA passed in light and dark themes,
  including About/Updates/Diagnostics navigation, auto-update toggle state, and absence of the
  customer-facing build stamp. Native and component tests cover clear-recents behavior.
- Published from pushed commit `b788875` with `pnpm publish:patch:mac`. Apple accepted Tauri app
  submission `41d35c67-f32b-4c74-a130-01f481a5d332`, final app submission
  `fdc26451-ec1f-4c4c-83f4-3a481e84ee41`, and DMG submission
  `11ab6be9-fe58-470a-82a1-2d101a7a5944`; app and DMG staple validation passed and the RightKit
  hardening scan was clean. RightApps patch registration:
  `a690288d-2a36-473a-8fb4-e8405ccfe114`.
- Independent live verification matched every registered artifact byte-for-byte:
  `viewright/installers/mac/current/ViewRight_universal.dmg` — **21,120,087 bytes**, SHA-256
  `b343dd4a468cfae56ef6df2243da5701fa30e00ed774961f78741da46d559143`; updater
  `viewright/installers/mac/current/ViewRight.app.tar.gz` — **20,394,244 bytes**, SHA-256
  `3ceaf8354054a0a1df270111e941016a964935caa25b1bbac7ab62cbb6733fb6`. The live manifest reports
  version `0.1.22`, tier `patch`, and signed arm64/x86_64 entries. The mounted R2-identical DMG is
  Developer ID accepted, notarized, stapled, universal (`x86_64 arm64`), and contains version
  `0.1.22`, 12 Finder document records, 82 extensions, seven UTIs across six labeled icon groups,
  and all six packaged `.icns` resources.

## 2026-07-21 — macOS 0.1.21 patch published (Open With + Finder document icons)

- This release added the missing UTI registration records and labeled Finder document icons. Those
  bundle changes were correct, but they did **not** account for the warning on the reported PDF;
  the later file-level diagnosis and repair are recorded in the 0.1.22 section above.
- Added explicit UTI claims and kept them in separate `CFBundleDocumentTypes` records from the
  extension claims. macOS ignores `CFBundleTypeExtensions` when `LSItemContentTypes` is present in
  the same record, so the split is required to retain all **82 supported extensions**. “Six” means
  the six labeled Finder icon families — Markdown, text/code, PDF, HTML, DOCX, and images — not six
  supported formats. Each family points to its packaged ViewRight `.icns` resource.
- The release bundle was inspected after packaging and again after downloading from R2: version
  `0.1.21`, 12 document records (6 extension + 6 UTI), 82 unique extensions, and all 6 `.icns`
  resources. The canonical `pnpm verify` gate passed: **100 frontend files / 692 tests**, **102 Rust
  tests**, TypeScript, regression/icon/font/DOCX gates, production build, fmt/check/clippy, and the
  production dependency audit.
- Built and published from pushed commit `dda98e8` using `pnpm publish:patch:mac`. Apple accepted the
  final app submission `2d216003-fdb7-4a73-9309-d3ee2260dd73` and DMG submission
  `f7484869-788b-4660-aa1a-48038e5e5004`; both staple validations passed and the hardening scan was
  clean. RightApps patch registration: `e406a160-31fa-4698-830c-c6f8b1713b5d`.
- Live public artifacts were downloaded and matched the local release byte-for-byte:
  `viewright/installers/mac/current/ViewRight_universal.dmg` — 21,123,203 bytes, SHA-256
  `efb5d024ee54ae335805040a8ba3df18ab98dca0a07430fcf3fccb35daa2144b`; updater
  `viewright/installers/mac/current/ViewRight.app.tar.gz` — 20,391,827 bytes, SHA-256
  `854e5436992ed22a91a4af7597c6b4a77646361d955f4f7fc4e5e53d30aa7e8d`. The live arm64 and x86_64
  manifests both report version `0.1.21`, tier `patch`, the public updater URL, and its signature.

## 2026-07-20 — 0.1.20: macOS DevTools chord + GFM callouts in the hybrid editor

- **macOS had no working DevTools shortcut.** The only binding was bare `F12`
  (`useGlobalShortcuts.ts`), which macOS consumes as volume-up unless the user
  enables standard function keys — and for an HTML document `F12` is bound to the
  source drawer instead, so it never reached the inspector there either. Windows
  never showed this because WebView2 supplies its own F12/Ctrl+Shift+I; WKWebView
  supplies nothing. Added a chord accepting `Cmd+Opt+I` (macOS convention) and
  `Ctrl+Shift+I` (Windows/Linux), firing for every format. It matches `e.code`,
  not `e.key`: Option+I emits a dead-key circumflex on a US layout, so a key-based
  comparison compiles fine and never fires. Test pins that exact case.
- **GFM callouts rendered as literal `[!NOTE]` text in the editor.** The callout
  detector and `Callout` component both existed and were correct — but
  `markdownHybridMarkdown.ts` converted every blockquote into an editable
  `blockquote` node, bypassing `raw_block`, which is the only path that reaches
  `SemanticBlock`. Callouts rendered in `MarkdownView` and never in the hybrid
  editor users actually see. Callout blockquotes now take the raw_block path, the
  same route rich tables and steppers already use. Round-trip verified: markdown →
  ProseMirror → markdown is byte-identical, so nothing is lost on save.
- `ShortcutHelp.tsx` claimed to be the single source of truth for bindings and had
  drifted — `F12` was absent entirely and every combo rendered "Ctrl" even on macOS.
  It now renders ⌘/⌥/⇧ per-OS via the existing `isMac()` helper, plus an Inspect group.
- Typecheck clean. New tests: 6 callout regression cases, 1 devtools chord case.
  Two failures predate this work and reproduce on clean `main` — an `AppRoot`
  legal-gate test that only fails under cross-file pollution, and 3 Biome format
  complaints (this repo is deliberately unformatted).

## 2026-07-19 — Windows 0.1.19 patch published (named diagnostic events)

- Telemetry forwarded only `kind`/`surface`, so an exported bundle showed how
  often something happened but never what: every lifecycle event arrived as an
  anonymous `renderer_event`, every timing as a bare `duration_ms`. Confirmed
  against a real 0.1.18 export (85 events, all info, none identifiable). The
  static call-site label now rides along as `name`.
- `detail` stays stripped — it carries file paths, document names, and hrefs.
  Locked with a test that fails if it ever reaches telemetry; mutation-checked
  by forwarding it deliberately, which the test caught.
- Frontend suite **685 passed / 99 files**, typecheck clean.
- Published to
  `rightapps-downloads/viewright/installers/windows/current/ViewRight_x64-setup.exe`,
  registered at `/v1/admin/apps/patches` (id
  `f41ec8fe-1f61-406f-87a5-36f59c7f6038`). Verified by download: 8,913,008 bytes,
  sha256 `18393214297758f0fd2e78794cef22cb1cef4db03956c0d45f33b46707fe5ae4`,
  matching the local build and the registered manifest.
- Open: the 0.1.18 export showed repeated perf samples 1–3 ms apart with
  matching durations. They are distinct call sites, not re-sends, but were not
  diagnosable while events were anonymous. Re-check on the next 0.1.19 export.
- macOS 0.1.19 is **not** built or published — Windows only.

## 2026-07-19 — Windows 0.1.18 patch published (SQLite durability fixes)

- Shipped `313f2a0a` (database corruption recovery + atomic multi-statement
  writes) as the Windows 0.1.18 patch. Version bumped across `package.json`,
  `tauri.conf.json`, `Cargo.toml`, and `Cargo.lock`.
- Built with `pnpm release:patch:win`: Authenticode signed and verified,
  updater-signed, `hardeningscan: clean`, exit 0.
- Published with `pnpm publish:patch:win` to
  `rightapps-downloads/viewright/installers/windows/current/ViewRight_x64-setup.exe`
  and registered at `/v1/admin/apps/patches` (id
  `ff59f070-cd85-4b06-9ce2-5aec72039fb0`).
- Verified by download, not by exit code: the object fetched from the public
  r2.dev URL is 8,912,064 bytes with sha256
  `faa1f1ec57651564012da9d6747f1631d2a9c7434800e24416ea4e0653cf362b`, matching
  the locally built installer byte for byte.
- Rust suite at the released commit: **105 passed, 0 failed**. macOS 0.1.18 is
  **not** built or published — Windows only.

## 2026-07-19 — Windows 0.1.17 patch published (PDF link layer)

- Pulled and released from `main`; the release candidate includes the clickable PDF annotation/link
  layer and version bump at `7e3833db`, plus `c4f5ff4b`, which keeps the macOS-only Tauri open-event
  callback warning-free on Windows. That callback warning was the only real pre-publish blocker found.
- Canonical `pnpm verify` passed on the release source: 99 frontend files / 684 tests, TypeScript,
  Biome, regression guards, font and DOCX fidelity gates, Vite production build, Rust
  fmt/check/test/clippy `-D warnings`, and production dependency audit all green. The first frontend
  run hit three transient App-suite load timeouts; the exact three tests, the complete 53-test App
  file, the 684-test suite, and the final canonical gate all passed without a source workaround.
- Published through `pnpm publish:patch:win`: Azure Artifact Signing + RFC3161 timestamp verified,
  updater minisign emitted after Authenticode, `hardeningscan: clean`, public R2 replacement complete,
  and RightApps patch registration accepted as `4b6b73b9-ec25-43b4-93f7-b48d7fee8166`.
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.17_x64-setup.exe`, SHA-256
  `7F77902AF2F216BC4F2D278F4A83A46AAB0F146BCB7F6F1BBB6ACB9CBA847166`, size `8,911,240` bytes,
  Authenticode `Valid`. Signer `CN=Damned Ventures LLC`, `FileVersion 0.1.17`. The live R2 object
  `viewright/installers/windows/current/ViewRight_x64-setup.exe` was independently downloaded and
  matched the local/registered SHA-256 and size; its Authenticode status is independently `Valid`.
  The public updater manifest reports version `0.1.17`, tier `patch`, and the same public object URL.
## 2026-07-19 — 0.1.17 macOS patch published (PDF clickable links)

- Bumped `0.1.16` → `0.1.17` (package.json, tauri.conf.json, Cargo.toml, Cargo.lock) and pushed
  BEFORE building, so the Windows build produces the same version. 0.1.16 was already published on
  both platforms; R2 is replace-only and RightApps registers per version, so republishing 0.1.16
  would have shipped nothing to existing installs.
- macOS: `pnpm release:patch:mac` → Developer ID signed, Apple-notarized (submission
  `e64ff029-a6b5-4acb-99d2-1d2998ae360f`, status Accepted), stapled, validated, hardening-clean.
  `pnpm publish:patch:mac` → R2 upload + RightApps patch registration `ebdac405-b968-49da-863a-fe680b50a1bc`.
- Live artifacts (patch tier → `installers/` only, never `updates/`):
  `viewright/installers/mac/current/ViewRight_universal.dmg` SHA-256
  `ae40283ec9ffb8ef0190291b8386cf958fceec5064ceea0dee13b4de3b4182f5`, 21,121,550 bytes (matches the
  local DMG byte-for-byte); `viewright/installers/mac/current/ViewRight.app.tar.gz` SHA-256
  `1adf8bec2360e59c8e2d3d88881cc61e5f6406ec6dfbc9ffc4755fc433dca0c9`, 20,388,524 bytes.
  `https://api.spoares.com/v1/apps/viewright/releases/latest.json?platform=darwin-aarch64` returns
  version `0.1.17`, tier `patch`, with signatures for both Mac architectures.
- Windows leg published separately by Adrian at the same version — see the Windows block above.
- **Gotcha (cost one failed publish):** `CLOUDFLARE_API_TOKEN` is exported from `~/.zshrc`, which
  zsh sources for INTERACTIVE shells only. Agent/CI shells are non-interactive, so wrangler fails
  with "necessary to set a CLOUDFLARE_API_TOKEN" even though the token exists. Run publish through
  `zsh -ic '<cmd>'`, or move the export to `~/.zshenv`. Nothing partial was uploaded by the failed
  run — it died on the first object.

## 2026-07-19 — PDF links are now clickable (annotation layer wired)

- Gap: the PDF viewer rendered only canvas + text layer, so every link inside a PDF (external
  URLs, internal jump/TOC links) was dead. Found while scoping pdf.js annotation *editing*, which
  stays deferred — this is the view-only slice that belongs in a viewer.
- Fix: per-page pdf.js `AnnotationLayer` (DOM hit targets only; appearances still paint into the
  canvas) plus a minimal structural link service (`src/documents/pdf/pdfLinkService.ts`) covering
  external URI links, internal destinations (reuses the outline's `goToDest`), and page-navigation
  named actions. Gotcha fixed along the way: pdf.js 6.x sizes the layer with
  `--total-scale-factor`/`--scale-round-*`, which its own `.pdfViewer .page` CSS defines — our
  slots aren't one, so `renderPage` sets them or the layer computes 0x0.
- Security: document URLs never enter `href` (ctrl/middle-click in a webview would navigate the
  app shell); clicks route through `openExternal` with an http(s)/mailto allowlist on BOTH sides —
  the frontend gate matters because browser-QA mode falls back to `window.open`. Rust
  `open_external` remains the second gate in Tauri.
- Browser QA gained a `doc=pdf` fixture (`linked.pdf`, hand-built 2-page data-URI PDF with one
  external + one internal link) and `qaDocumentForPath` now passes `assetUrl` through.
- Verified live in browser QA: external link click → `openExternal("https://example.com/from-pdf")`,
  no app navigation; internal link click → viewer jumped to page 2. Full canonical gate green on
  the pushed tip: `pnpm verify` — TypeScript, Biome, vitest 684/684 (incl. new
  `pdfLinkService.test.ts` scheme-gate coverage), regression guards, Vite build, Rust
  fmt/check/test/clippy `-D warnings`, `pnpm audit --prod` clean. The Tauri leg
  (`invoke("open_external")`) is the same production-proven command shipped HTML/markdown links
  already use, so no new native surface was added. Shipped in the Windows 0.1.17 patch above.
  Annotation *editing* remains scoped but unbuilt (UIManager wiring is a
  medium feature, not a flag).

## 2026-07-18 — Windows 0.1.16 published (carries the relaunch fix as a real version)

- main was already at 0.1.16 (Mac bumped it); no re-bump. Built + published Windows 0.1.16 so the
  relaunch fix ships as a proper version (supersedes the republished-0.1.15) — existing 0.1.15
  installs now get it via the updater. Same verified code as the fixed 0.1.15 plus Mac's merged
  changes.
- Verify note: `pnpm verify` first run showed 4 test failures, all the known parallel-load timeout
  flakiness (SettingsPanel/AppRoot/HtmlViewer) — full rerun 678/678 green, and the trio + App tests
  pass 99/99 in isolation. Not a Windows regression from Mac's `useDocumentRuntimeEffects.ts` change.
- **PUBLISHED to R2** via `pnpm publish:patch:win`. Signed (Authenticode Valid), `hardeningscan:
  clean`, RightApps registration accepted, endpoint `latest.json?platform=windows-x86_64` returns
  `0.1.16`. Root installer SHA-256 `B75F1A53…` (updated below), verified by download vs the manifest.

## 2026-07-18 — macOS Finder/Open With fixed; 0.1.16 patch published and dogfooded

- Root cause: Finder, `open -a`, and agent file handoffs arrive through Tauri's macOS
  `RunEvent::Opened`, not process argv. ViewRight discarded all run events, so the app could launch
  or focus without receiving the selected document. A second startup race also allowed an emitted
  path to beat the renderer's asynchronous `open-file` listener.
- Fix (`4ffca6f`): macOS file URLs now route through the shared path broker; native open requests
  queue until the renderer registers its listener and atomically drains `initial_open_paths`.
  Second-instance argv opens use the same routing path. Non-file URLs are ignored.
- Verification on the exact pushed `main`: `pnpm verify` passed (98 frontend files / 678 tests;
  94 Rust unit + 2 integration tests; TypeScript, regression guards, Vite production build, Rust
  fmt/check/test/clippy, and production dependency audit all green). Focused lifecycle tests cover
  listener-before-drain ordering, queued cold-start paths, immediate warm paths, and macOS URL
  filtering.
- Published `0.1.16` via `pnpm publish:patch:mac`. The universal app and DMG are Developer ID
  signed, Apple-notarized, stapled, and RightKit hardening-clean. Publisher Apple submission IDs:
  Tauri app `d3fe0524-af50-400d-9a39-e6f7f056add2`, final app
  `a5ddc58d-67ec-4203-8143-cf9fd71d137f`, DMG
  `b8715f0c-f7a0-4df1-8532-0475c7e7f489`. RightApps patch registration:
  `0fa95693-31ba-459b-a2d1-26e7ee49e1fb`.
- Live R2 DMG `viewright/installers/mac/current/ViewRight_universal.dmg`: SHA-256
  `956879b06e494186edcecc912ea0c04c7461929c0236c583efecb4e854434328`, 21,118,421 bytes.
  Live updater `viewright/installers/mac/current/ViewRight.app.tar.gz`: SHA-256
  `18897dbba7318f08b0055dda6188013b0a35027b924b7d3b81f5c839451324a0`, 20,383,964 bytes.
  Independent downloads matched the local publisher artifacts byte-for-byte; the downloaded DMG
  passes Gatekeeper and staple validation, and the updater archive contains zero AppleDouble
  members. The public manifest returns version `0.1.16`, tier `patch`, with signatures for both Mac
  architectures.
- Customer-path proof on the regular `/Applications/ViewRight.app`: it updated from 0.1.15 to
  0.1.16 and is running as `app.viewright`, Team ID `6KLGD3LLKF`. LaunchServices opened the test PDF
  while ViewRight was already running, and a separate cold launch opened
  `viewright-cold-launch-proof-2.pdf` directly with its rendered PDF page visible. This exercises the
  same native document-open event Finder's **Open With > ViewRight** uses.

## 2026-07-17 — Windows relaunch fix; 0.1.15 republished (CONFIRMED via diagnostics log)

- Symptom: after an in-app update the app "did not reopen." **Actual root cause (corrected by the
  diagnostics export, NOT the RunAsUser-flakiness theory I first wrote):** the app DID relaunch, but
  through the `--restore-setup` deferred-show path, which stays HIDDEN waiting for a second launch
  from the installer's Finish page to reveal it. The passive updater SKIPS the Finish page, so that
  reveal never comes and the window sits hidden for the full `SETUP_RESTORE_DEFERRED_TIMEOUT_MS`
  (30 s) fallback. That is why my four direct-installer tests "passed": I waited 30–35 s and caught
  the window after the fallback fired; Adrian didn't wait, so he saw "didn't reopen." Proven in the
  export: four `app:shown` perf events of ~30 000 ms, all PRE-fix (16:59–17:20); zero after the fix
  (post-fix launches at 18:30 show in <250 ms).
- Fix (`d960ae74`, `src-tauri/windows/hooks.nsi`): `NSIS_HOOK_POSTINSTALL` does a VR-owned plain
  relaunch (no `--restore-setup`) gated on `$UpdateMode` (the `/UPDATE` flag). single-instance routes
  it through `on_second_instance`, which REVEALS the deferred window immediately instead of waiting
  the 30 s fallback. Manual installs (no `/UPDATE`) unaffected. Windows-only NSIS change.
- **Kept at 0.1.15, NOT bumped** (aligned with Mac's 0.1.15). Republished the Windows R2 object with
  the fix; root installer SHA-256 `FF71E042…` below. Tradeoff: an already-installed real 0.1.15 won't
  see this as an update (same version); the 0.1.14 fixture did. Real delivery to existing 0.1.15
  installs needs a later 0.1.16 bump.
- **CONFIRMED** by Adrian's real in-app 0.1.14 -> 0.1.15 update test + the diagnostics export above.

## 2026-07-17 — macOS 0.1.15 patch published; paid-license migration and in-app replacement proven

- Published from `main` at `ec69507` through `pnpm publish:patch:mac`. The universal app and DMG
  are Developer ID signed, Apple-notarized, stapled, and RightKit hardening-clean. Apple submission
  IDs: Tauri app `f28c5251-4f6a-49c3-bedc-ef6ff87c82f2`, final app
  `9710b41c-311b-4dad-800e-556d5f4f1ea8`, DMG `1e96fe1b-4c24-41b4-a6db-3d2b3e527c88`.
  RightApps patch registration: `307e3716-7890-420a-a1e2-fe659954c048`.
- Live R2 DMG `viewright/installers/mac/current/ViewRight_universal.dmg`: SHA-256
  `cb4fc0d63da74642e0c2c06b5fb7170776831a192a7035757745771a648bedcf`, 21,116,400 bytes.
  Live updater `viewright/installers/mac/current/ViewRight.app.tar.gz`: SHA-256
  `c98bf43dee68c6a8f2185deeda32a80f25e0d36950f7fb1dd7565b580ff5cda2`, 20,380,482 bytes.
  Both were independently downloaded and matched the local production artifacts byte-for-byte;
  the downloaded DMG passes `stapler validate` and Gatekeeper. The public RightApps manifest returns
  version `0.1.15`, tier `patch`, and a signature for both `darwin-aarch64` and `darwin-x86_64`.
- Root cause of the macOS replacement failure was AppleDouble metadata serialized by bsdtar. Tauri's
  updater extracted those `._*` records into the app bundle, breaking the code seal (`-67014`,
  unsealed bundle-root contents), after which macOS moved the replacement to Trash. Shared
  `@rightkit/release@0.2.31` now creates updater archives with `COPYFILE_DISABLE=1`; the published
  archive has 36 members and zero AppleDouble members. Shared pipeline fix: `15c78573`.
- Proved the real customer path with an installed 0.1.14 fixture: Check for Updates found the patch,
  Install & Relaunch replaced `/Applications/ViewRight.app` with 0.1.15, relaunched it, and left it
  present and running. The resulting app passes strict deep codesign verification, Gatekeeper
  (`Notarized Developer ID`), and staple validation.
- Fixed paid legacy-license migration: a stored paid activation can now bootstrap its first signed
  lifecycle token and secure clock online, while same-token replay and clock rollback remain rejected.
  The installed-upgrade UI now shows **Lifetime updates active on this device** instead of the false
  **A current signed update license is required** warning. Structured native errors are also rendered
  as readable messages rather than `[object Object]`.

## 2026-07-17 (latest) — Windows 0.1.15 PUBLISHED; update-install failures now diagnosable

- **Why 0.1.15 exists:** the published 0.1.14 (both platforms) has none of the post-publish fixes.
  0.1.15 carries them into a real version and supersedes 0.1.14 as the Windows patch. Bumped all
  four version files (`chore(release): bump to 0.1.15`, `cbc278c1`).
- **The substantive fix — capture WHY an update install fails.** `installPendingUpdate`
  (`src/state/updateLicense.ts`) collapsed every non-ready outcome to a bare `"failed"` UI state and
  DISCARDED the reason. `installAvailable()` returns `{ kind:"error", message }` on failure (verified
  in `@rightkit/updates` source: it catches `downloadAndInstall` and returns, does not rethrow), so
  the detail existed and was dropped. That is exactly what makes the macOS "update detected but
  install fails" case undiagnosable after the fact. Now `logError("update:install-failed", <reason>)`
  on the failure branch → lands as `renderer_error` in the diagnostics export. Purely additive on the
  failure path; does not change how the install runs, so it cannot mask the bug under test. Guarded
  by a test that drives a real failure (`downloadAndInstall` throws) and asserts both the `"failed"`
  state and the captured reason; verified it fails when the `logError` is removed.
- Also in 0.1.15: diagnostics `renderer_error` routing (`d5f41572`), legal-gate capability fix
  (`343ffd1f`), cross-platform storage-spy fix (`4017bf80`).
- **PUBLISHED to R2** via `pnpm publish:patch:win`. Signed (Azure Artifact Signing, RFC3161
  timestamped), `hardeningscan: clean`, RightApps registration accepted, updater endpoint
  `latest.json?platform=windows-x86_64` now returns `version: 0.1.15` with a signature.
- **REPUBLISHED after merge.** The first 0.1.15 R2 upload (`5EF4743A…`) was built from my pre-rebase
  tree — it had my diagnostics `logError` but NOT the Mac agent's install-failure recovery
  (`setInstallError` UI, `install-failed` state, public-installer fallback) that merged into main as
  `58d193da`. A live 0.1.15 that doesn't match the 0.1.15 source is an integrity gap, so I merged (the
  two `installPendingUpdate` changes are complementary — their UI surfacing + my durable diagnostics
  capture), pushed, then rebuilt and republished from merged main. R2 now matches `HEAD`.
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.16_x64-setup.exe`, SHA-256
  `B75F1A530EA58E362F9BEB5CF51F31352D444523CC02D259470AEBB33C5CC2AA`, size `8,909,520` bytes,
  Authenticode `Valid`. Signer `CN=Damned Ventures LLC`, `FileVersion 0.1.16`. R2 object
  `viewright/installers/windows/current/ViewRight_x64-setup.exe` verified by download: fetched bytes
  hash-match the local build and the registered manifest, and independently verify Authenticode
  `Valid`. Patch tier wrote ONLY to `installers/`, nothing under `updates/`.
- **Local 0.1.14 test fixture (NOT published, NOT committed):**
  `<scratchpad>/ViewRight_0.1.14_telemetry-fixture.exe`, SHA-256
  `81A220C77B140F1A3C2CC5DBF5A1741E729D0D55265CCBBF5410198DE5636D3E`, version 0.1.14, **unsigned**
  (built via `pnpm package:win` off the MERGED 0.1.15 tree stamped 0.1.14 — carries both the
  install-failure telemetry and the Mac recovery handling, so the from-version matches the target). Purpose: install it, trigger in-app update → it sees 0.1.15 on R2 → exercises the
  update-install path, and a failure is now captured in the diagnostics export. Unsigned = one
  SmartScreen "Run anyway" on manual install; irrelevant to the updater, which verifies the
  DOWNLOADED 0.1.15's minisign, not the running app's Authenticode. **Windows caveat: the macOS
  install-failure bug may not reproduce here at all** — Windows swaps via the NSIS installer, macOS
  via a `.app` bundle; different mechanisms.

## 2026-07-17 — handled failures now reach the diagnostics export (shipped in 0.1.15)

- **Not published, no version bump. `main` is ahead of BOTH live 0.1.14 builds (Windows and macOS)
  by this one commit.** The next release of either platform bumps to 0.1.15 and carries it. Do NOT
  republish 0.1.14 with this in it — 0.1.14 is live on R2 for both platforms, and two different
  binaries sharing one version is the problem, not the fix.
- New `logError()` in `src/state/diagnostics.ts`; AppRoot's resize-failure path uses it instead of
  `logEvent`. **Why it mattered:** the shared logs client is created with
  `allowedFields: ["kind","surface","duration_ms"]`, so `msg` is STRIPPED before telemetry. Only the
  level and the event NAME survive. A failure logged via `logEvent` therefore lands in an exported
  bundle as an anonymous info-level `renderer_event`, indistinguishable from hundreds of routine
  ones — its own kind of silence. The 2026-07-17 capability fix claimed to make the rejected resize
  "loud" but used `logEvent`, so it would have stayed invisible in exactly the export someone would
  check. `logError` lands as `renderer_error` at error level, which is what a reader scans for.
- Guarded by a routing test in `diagnostics.test.ts` that mocks `@rightkit/logs` and asserts
  `logEvent -> info/renderer_event` vs `logError -> error/renderer_error`. Verified it fails when
  `logError` is regressed to `kind: "event"` (the exact bug), rather than trusting a green pass.
- Full gate green at 671 tests (was 670 — the other session's macOS pass reports 670 because it
  predates this test).
- **Also fixed: `main` was RED on Windows.** `ed19caee` (macOS session) moved the Sidebar storage spy
  from `window.localStorage` to `Storage.prototype` to fix macOS, which red-builds Windows —
  `Sidebar.test.tsx` "persists resized width" asserted 0 setItem calls while the write plainly
  succeeded. Confirmed it fails at `dfc56c93` WITHOUT the diagnostics commit, so it was not this
  session's regression. Root cause probed, not guessed: under jsdom here `window.localStorage`
  carries its OWN setItem AND does not inherit from `Storage.prototype`
  (`getPrototypeOf(localStorage) !== Storage.prototype`, and the two setItem functions are different
  objects) — so a prototype spy can never observe the call. On macOS, Vitest's wrapper puts setItem
  only on the prototype. Either hardcoded target breaks the other platform; the spy now selects
  whichever object OWNS setItem. Windows verified green (39/39); the macOS branch is the same target
  `ed19caee` already proved works there, but was not executed on macOS from this machine.

## 2026-07-17 — macOS 0.1.14 patch published after DMG presentation repair

- Pulled and released from `origin/main` at `ae98b5a` after reviewing the in-app-only EULA gate,
  synchronized schema-2 legal snapshot, product schedule, privacy notice, pricing/device terms, and
  the shared RightKit legal contract. `pnpm verify` passed on the final source: 98/98 frontend test
  files and 670/670 tests, Vite production build, legal/brand/regression/DOCX guards, 92 Rust tests,
  fmt/check/clippy, and a clean production dependency audit.
- The first local 0.1.14 DMG was rejected before upload when Finder exposed white strips at its right
  and bottom edges. Commit `6bd8265` had accidentally replaced the Retina two-frame 72-DPI TIFF with
  a single 660x400 96-DPI frame; Finder therefore rendered the artwork at 75% of the intended point
  size. Rebuilt `background.tiff` as guarded 660x400 + 1320x800 72-DPI frames and added a deterministic
  brand-contract check that fails the broken asset. Fix committed as `ae98b5a`.
- Published through the canonical `pnpm publish:patch:mac` lane. Universal app and DMG are Developer
  ID signed, Apple-notarized, stapled, and RightKit hardening-clean. The corrected installed Finder
  presentation was pixel-inspected at native 1320x800 Retina resolution before allowing upload; the
  artwork fills the complete 660x400-point window with correctly positioned app/Applications targets.
- Current public DMG: `viewright/installers/mac/current/ViewRight_universal.dmg`, SHA-256
  `9b5e68be6eb8eec9d74792086470a18a2f1aa00fb0ed15e982bbe6696c098d43`, size `21,117,405` bytes.
  Updater payload: `viewright/installers/mac/current/ViewRight.app.tar.gz`, SHA-256
  `833640bfc92d76d0d1729857239ce9e743ca69fb022cd8907a57fd55ddf8d52b`, size `20,383,906` bytes.
  Independent downloads matched both local hashes; the downloaded DMG passed `stapler validate` and
  Gatekeeper (`accepted`, `source=Notarized Developer ID`). RightApps patch registration ID:
  `c8614b0d-4245-47f1-82eb-72c9bf356d6f`; the public manifest returns 0.1.14 with tier `patch` for
  both `darwin-aarch64` and `darwin-x86_64`.

## 2026-07-17 — Windows 0.1.14 patch PUBLISHED (legal gate + the capability bug that nearly shipped)

- **The gate shipped rendering at the full 1100x750 workspace instead of its own 960x560 window.**
  Tauri REJECTS `setSize`/`center` unless the capability grants `core:window:allow-set-size` and
  `core:window:allow-center`; `capabilities/default.json` never granted them. AppRoot's resize is
  best-effort by necessity (a failed resize must not block the reveal), so the rejection was
  swallowed by a bare `catch {}`. That combination is invisible: every unit test passed, and the
  browser QA screenshot was taken in a 960x560 viewport so it looked perfect — while the real app
  ignored the resize entirely. Adrian caught it by looking at the actual window. Fixed at `343ffd1f`:
  grant the two permissions, LOG the rejection instead of swallowing it, and assert the capability
  itself (no DOM test can observe a runtime capability rejection — the permission is the only thing
  that can catch this; verified the guard fails with the permission removed). Only `set-size` and
  `center` are granted — `innerSize` is never called, so it is not granted.
- **Verified in the REAL app, not a browser** (the whole point — green tests are what let this ship
  wrong): profile backed up, acceptance cleared, relaunched. Gate window CLIENT rect measured via
  Win32 `GetClientRect` = **960x560**; after restoring the acceptance receipt the app opens straight
  to the shell at **1100x750**. Both paths correct. Profile restored byte-for-byte (9 db files,
  135,977 bytes localStorage).
- **Gotcha for re-verification:** gating is material-digest-only, so a machine that already accepted
  `viewright-2026-07-17-v3` will NOT see the gate again on install. Testing the gate requires clearing
  the acceptance (localStorage at `AppData\Local\ViewRight\webview2\EBWebView\Default\Local Storage`
  AND the SQLite mirror at `AppData\Roaming\ViewRight\viewright.db`) — clearing only one lets the
  other restore it behind the gate.
- Known cosmetic warning: Vite reports `INEFFECTIVE_DYNAMIC_IMPORT` for AppRoot's lazy
  `state/diagnostics` import, because App.tsx and others import it statically so it can't move to its
  own chunk. The lazy import is still correct — it keeps diagnostics' module-load localStorage ring
  buffer out of `AppRoot.test.tsx`'s graph — but it buys no bundle split. Do not "fix" it by making
  the import eager; that breaks the acceptance-persistence test.

## 2026-07-17 — 0.1.14 patch: legal-gate work committed, clean signed installer built

- Version bumped `0.1.13` -> `0.1.14` across all four sync'd files (`package.json`,
  `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`). 0.1.13 was already
  published to R2 and is live in the field, so the gate work needed a NEW version — rebuilding
  0.1.13 in place would have stranded every existing 0.1.13 install without the legal gate.
  `check-release-truth.mjs` passes for 0.1.14.
- **Tier: `patch`.** The legal gate is a compliance surface for every user, Free and Pro — not a
  new/expanded Pro feature — so it ships through the public installer lane
  (`release:patch:win` / `publish:patch:win`), never `updates/`.
- **`@rightkit/release@0.2.29`** (up from 0.2.28): the shared legal gate now requires
  `bundle.licenseFile` to be ABSENT on **every** platform, not just Windows. 0.2.28's check was
  Windows-only, but a single `licenseFile` drives both the NSIS license page and the macOS DMG SLA —
  so a mac build could silently have reintroduced the SLA that this whole change removes.
- **Biome drift caught + fixed.** `@biomejs/biome` is `^2.5.2`; the committed lockfile had floated to
  `2.5.3`, which enforces `correctness/noUnsafeOptionalChaining` where 2.5.2 did not. A stale
  `node_modules` (still on 2.5.2) made `pnpm verify` pass locally while the committed lockfile state
  actually failed. Synced with `--frozen-lockfile`, then fixed the 5 real errors (`(x?.y as T).z`
  short-circuits to `undefined` then throws a confusing `TypeError` instead of failing the assertion)
  in `detectors.test.ts` (3), `intent.test.ts`, and `updateLicense.test.ts`; `biome.json` `$schema`
  moved 2.5.2 -> 2.5.3 to match the locked CLI. The caret is repo convention (ScrapeRight uses
  `^2.5.3`) and the lockfile is the real pin — the hole was the stale install, not the range.
- pnpm pin audit: `pnpm@11.12.0` matches the manifest; all 7 `@rightkit/*` deps exact; no
  `workspace:`/`link:`/`git+`/`github:` protocols. `minimumReleaseAgeExclude`'s
  `'@rightkit/release@0.2.27 || 0.2.28 || 0.2.29'` range syntax verified working by negative control
  (removing the exclude correctly fails with `ERR_PNPM_NO_MATURE_MATCHING_VERSION`).
- **PUBLISHED to R2** via `pnpm publish:patch:win` at commit `343ffd1f`. Authenticode signed via Azure
  Artifact Signing (Microsoft Trusted Signing) and RFC3161 timestamped; updater minisign signature
  emitted; RightKit `hardeningscan: clean`; RightApps registration accepted.
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.14_x64-setup.exe`, SHA-256
  `0276B60761015EB1B84410D90E7B88ED1CA3D2ACE078196EB074155A2D768798`, size `8,908,424` bytes,
  Authenticode `Valid`. Signer `CN=Damned Ventures LLC`, issuer `Microsoft ID Verified CS EOC CA 03`,
  `FileVersion 0.1.14`.
- R2 object `viewright/installers/windows/current/ViewRight_x64-setup.exe` in `rightapps-downloads`,
  live at `https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/windows/current/ViewRight_x64-setup.exe`
  (HTTP 200, 8,908,424 bytes). **Verified by download, not by trusting the uploader:** the fetched
  bytes hash to the same SHA-256 as the local signed build and independently verify Authenticode
  `Valid`. Patch tier wrote ONLY to `installers/` — nothing under `updates/`, per the tier contract.
  Note the hash differs from the pre-publish local build (`643C68D0...`): `publish:patch:win` re-runs
  `package:win`, and Rust builds are not bit-reproducible. Always take the hash from the publish run.
- Trusted Signing issues deliberately short-lived certs (this one's `NotAfter` is 2026-07-18, ~1 day
  out). That is by design, not a problem: the RFC3161 countersignature keeps the signature valid
  after the cert expires. Do not "fix" it.
- Installer contents verified by extraction (7-Zip): ships `viewright.exe`, the file-association
  icons, and `legal/` (EULA.md, LICENSE.md, THIRD_PARTY_*). `legal/` is `bundle.resources` — files
  the app reads — NOT an NSIS license page, and it shipped identically in 0.1.13. The license *page*
  is gone: `bundle.licenseFile` is the only thing that makes Tauri emit `MUI_PAGE_LICENSE`, it is
  absent, and `@rightkit/release@0.2.29` + both legal script suites now fail the build if it returns.
- Known flakiness (pre-existing, NOT caused by this pass): `SettingsPanel.test.tsx`
  ("applies font choices..."), `AppRoot.test.tsx` ("persists the acceptance receipt..."), and
  `HtmlViewer.test.tsx` ("updates theme styles...") intermittently time out under full-suite parallel
  load (6-13s durations). All 42 pass 3/3 runs in isolation; full suite green at 670/670 on re-run.
  Worth a real timeout fix rather than a retry.

## 2026-07-17 (later) — in-app legal gate reinstated; installer EULA removed (reverses the same-day "installer-only" decision)

- Adrian's decision update (2026-07-17, supersedes the "Right Suite desktop legal layer finalized"
  entry below): the in-app legal gate is the ONLY EULA acceptance surface for ViewRight — no
  duplicate installer clickthrough. The earlier installer-only architecture assumed the macOS DMG
  was an equivalent affirmative EULA surface to Windows NSIS; it is not (Tauri's `bundle_dmg.sh`
  call in `scripts/build-mac-notarized.sh` never wired an `--eula`/SLA resource, and never did), so
  DMG users were getting zero acceptance. Reversed rather than patched.
- Built the gate on the published shared `@rightkit/legal-ui@0.1.0` (`<LegalGate>`) + `@rightkit/legal@0.3.0`
  (build-time digest/manifest primitives, devDependency) — the same shared component HeardRight's
  `src/lib/legal.ts` pattern anticipated but had not yet wired into a UI.
- New: `src/app/AppRoot.tsx` (gate/app routing, owns the single `useReadyShow()` call for both paths,
  resizes the window to a locked 960x560 for the gate and back to `tauri.conf.json`'s 1100x750
  default after Agree — both read from config, never re-hardcoded), `src/state/legal.ts`
  (`legalAcceptanceCurrent`, `LEGAL_GATE_DOCUMENTS` sourced from `legal-manifest.json` publicUrl,
  never hardcoded), `scripts/sync-legal-acceptance-contract.mjs` (ported from HeardRight verbatim),
  `src/generated/legal-contract.json` (generated by `pnpm legal:acceptance:sync`, but **tracked** —
  `src/state/legal.ts` imports it, so a clean clone fails to build without it).
  `src/settings/settings.tsx` gained `legalAcceptanceVersion` / `legalAcceptedAt` /
  `legalEligibilityBasis` / `legalMaterialSha256` on the existing `Settings` blob — persisted through
  the SAME localStorage + SQLite `settings_kv` mirror every other setting already uses; no new Rust
  command. `src/main.tsx` now renders `<AppRoot/>` in place of `<App/>`; `useReadyShow` gained an
  optional `beforeShow` callback (backward compatible, existing `AppLifecycle.ts` call site
  unchanged) so the gate can resize-then-reveal instead of flashing full-size first.
- Gating is material-digest-only (`materialAcceptanceDigest` over license/eula/acceptable_use/
  product_schedule) — a privacy_notice or third_party_notices regen (routine dependency bumps) never
  re-prompts; only a material document change does. Covered by `src/state/legal.test.ts`.
- `src-tauri/tauri.conf.json` `bundle.licenseFile` removed — Windows NSIS no longer shows a license
  page. macOS DMG never had one. `scripts/test-legal-acceptance-contract.mjs` and
  `scripts/test-legal-release-gate.mjs` were rewritten to assert this new truth instead of the
  retired one (they used to assert the OPPOSITE: no in-app gate, installer-only).
- The published `@rightkit/release` legal-contract gate initially still enforced the retired
  invariant (required `bundle.licenseFile`); it was updated to the opposite (`bundle.licenseFile`
  must be ABSENT) and republished as `0.2.28` by the session owning `rightkit` while this work
  was in progress — `pnpm release:doctor` and `test-legal-release-gate.mjs` are green against it now.
- Verified: `pnpm exec tsc --noEmit`, `pnpm exec biome lint`, full `vitest run` (98 files, all
  green), `node --test` on both legal script suites, Rust `fmt`/`check`/`test`/`clippy`, `vite build`,
  `pnpm audit --prod`, `check-regression-guards.mjs`, `check-release-truth.mjs`, and
  `pnpm release:doctor`. QA: real static build served + browser-verified at 960x560 — Tanker
  wordmarks (ORTHIC LABS lockup centered top, ViewRight left-aligned with "Right" in `#0C6AA5`), all
  5 checkout-role documents linked from the real manifest `publicUrl`s, Agree correctly disabled
  until basis + checkbox, no scrollbar/clipping.
- Not done in this pass (unchanged from constraints): no commit, no installer/DMG rebuild, no
  publish. Legal document bytes, `legal-manifest.json`, and `acceptanceVersion` (`viewright-2026-07-17-v3`)
  untouched.

## 2026-07-17 — native license lifecycle + launch-critical file fixes

- ViewRight now mirrors HeardRight's native paid-update lifecycle: signed trial/term expiry works
  offline at the exact token boundary; provisional lifetime access works offline until its signed
  confirmation date; a final lifetime token remains active offline without recurring license
  checks. A keyring-backed high-water clock plus process monotonic anchor fails closed on clock
  rollback, and the explicit verification action refreshes/re-anchors through
  `https://viewright.cc/v1/licenses/refresh` with replay protection.
- Windows Credential Manager/macOS Keychain are authoritative for the license record, device ID,
  and license clock. Desktop storage errors no longer spill license or bearer material into
  WebView localStorage; they leave paid updates locked while all ViewRight document features stay
  Free. Browser QA keeps local-only test storage.
- Multi-file OS Open With now queues and opens every selected path on both cold and running-app
  launches. HTML Refresh, F5, and Ctrl/Cmd+R now force a disk/source reload, matching a browser hard
  refresh for changed local HTML.
- Windows uninstall now uses NSIS's compile-time uninstaller context instead of comparing `$EXEPATH`
  with the installed `uninstall.exe`. NSIS runs uninstallers from a temporary copy, so the old path
  check could misclassify removal as setup and enter ViewRight's snapshot/relaunch path.
- Final shared pins are installed: `@rightkit/license@0.1.6`, `rightkit-license@0.1.3`,
  `rightkit-tauri@0.1.1`, and `@rightkit/release@0.2.27`. The matching RightApps API is deployed with
  signing configured; ViewRight Personal (3 seats) and Household (5 seats) preserve their plan names
  while both normalize to the signed `pro` authorization tier.
- Canonical `pnpm verify` passed on the final pins and installer-only legal flow: 96/96 test files and 649/649 tests, lifecycle/
  regression guards, DOCX fidelity, Vite production build, Rust fmt/check/test/clippy, and production
  dependency audit. Focused installer/legal contracts passed 11/11 and affected settings tests
  passed 26/26.
- EULA acceptance now occurs only in the signed Windows installer and macOS DMG. The duplicate
  full-screen app gate, individual/enterprise selector, persisted receipt, and QA bypass were removed;
  signed license data remains the sole authority for paid plan/tier/device entitlement. About keeps
  permanent legal links. The synchronized legal snapshot is schema 2,
  `acceptanceVersion: viewright-2026-07-17-v3`.
- **Signed Windows 0.1.13 patch published to R2 and registered with RightApps.** The stable live
  object is
  `https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/windows/current/ViewRight_x64-setup.exe`;
  an independent public download matched the local release byte-for-byte. The live
  `https://viewright.cc/downloads/` Windows CTA resolves directly to that object, and the RightApps
  Windows patch manifest reports version `0.1.13` with registration ID
  `bfb02128-2a4d-4862-9eab-77516846f107`.
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.13_x64-setup.exe`, SHA-256
  `C2B9CE6E6F8F3814BCCED14DCE06FF0471F1DC492CECA1E6B9159BED8EF1B3C2`, size `8,901,432` bytes,
  Authenticode `Valid`; updater minisign and RightKit hardening both passed. Adrian activated a real
  Pro key, disconnected Wi-Fi, restarted ViewRight, and confirmed Updates still reported Pro. This
  proves native secure-storage persistence plus offline signed-entitlement validation on Windows;
  checkout-to-license stays a separate later commerce test.

## 2026-07-16 — locked blue propagated through app, storefront, and release sources

- Active ViewRight application tokens now use the surface-specific brand pair: `#3FA3DE` on dark
  surfaces and `#0C6AA5` on light surfaces. Search/MDX/interactive-HTML/Mermaid fallbacks were
  aligned, and `scripts/check-brand-contract.mjs` now rejects the retired `#3B82F6`, `#0066F1`,
  `#2C84BE`, and `#2880B8` values in active UI sources while pixel-checking the app ICO/ICNS,
  all six file-type ICO/ICNS families, the source mark, and DMG artwork.
- The shared RightSites ViewRight checkout theme now uses `#0C6AA5` on its cream flow and
  `#3FA3DE` on dark summary surfaces, with Tanker display/wordmark and Geist body typography. Its
  Tailwind/OG source templates are aligned and covered by
  `packages/storefront-apps/scripts/test-brand-contract.mjs`. The main marketing site and favicon
  chain were already on the locked pair.
- Recolored all three branded DMG background sources (`background.png`, `background@2x.png`,
  `background.tiff`) from the retired light blue to `#0C6AA5` without changing the Tanker lockup,
  copy, layout, or cream surface. The source app icon and Windows/macOS file-type assets already
  carried the correct `#3FA3DE` V and were preserved.
- **Windows 0.1.13 installer rebuilt and inspected locally (not published):** `pnpm build:exe`
  completed through Azure Authenticode signing, updater signing, copy-out, and a clean RightKit
  hardening scan. Both the installer and packaged `viewright.exe` embedded 32px icon frames contain
  exact `#3FA3DE` pixels and zero retired-blue pixels. The release staging directory contains all
  six ICO + ICNS file-type families, matching the guarded NSIS and `Info.plist` registrations.
- That 2026-07-16 root build is superseded by the 2026-07-17 activation-test installer recorded
  above.
- **Mac remains source-ready, not rebuilt:** app `icon.icns`, six document ICNS resources,
  `Info.plist`, and corrected DMG backgrounds are aligned. A new signed/notarized DMG must still be
  built on the Mac release lane. Windows 0.1.13 is now published; the current macOS R2 artifact
  remains 0.1.12 until the Mac release lane is run.

## 2026-07-16 — Per-file-type Explorer/Finder icons implemented

- Added six adaptive document-icon families while preserving the main ViewRight app icon:
  Markdown (`MD`), text/code (`TXT`), PDF (`PDF`), Word (`DOCX`), HTML (`HTML`), and images
  (`IMG`). Compact, borderless badges reuse the sidebar palette (green, gray, red, blue, orange,
  purple) and sit across the raised upper-center so the ViewRight V tip stays visible. Each ICO uses
  simplified markers at 16-24 px and fuller labels at larger sizes; matching ICNS assets carry the
  same system on macOS. Source generator:
  `src-tauri/icons/make_filetype_icons.py`; review sheet: `src-tauri/icons/filetypes/preview.png`.
- Windows NSIS now overrides the six Tauri-generated association classes' `DefaultIcon` values
  after registration and refreshes the shell. macOS merges `src-tauri/Info.plist` with matching
  `CFBundleTypeIconFile` entries. `scripts/check-filetype-icons.mjs`, called by the existing
  regression gate, locks extension groups, roles, resource mappings, registry class names, and
  multi-resolution asset integrity together.
- Verification: visual detector returned no findings; `pnpm verify` passed (97 files, 646 tests,
  TypeScript/lint/build, Rust fmt/check/test/clippy, production dependency audit). No installer or
  DMG was rebuilt in this implementation pass. Native proof remains the next signed installer/DMG:
  reinstall/re-register ViewRight, then confirm Explorer/Finder after its icon cache refresh.

## 2026-07-16 — Right Suite desktop legal layer finalized

- Full Right Suite Desktop License v1.0 legal layer implemented, mirroring HeardRight's completed
  version: `legal/` snapshot (`LICENSE.md`/`EULA.md`/`ACCEPTABLE_USE.md` byte-identical from
  `rightkit/legal/` masters; `PRODUCT_SCHEDULE.md`/`PRIVACY_NOTICE.md` authored for VR's real
  facts — no microphone/ASR/AI, free-forever-all-features + paid lifetime-update-access model, not
  HR's feature-gated Pro tier), generated `THIRD_PARTY_RUST_LICENSES.html`/`THIRD_PARTY_NPM_LICENSES.html`
  (`about.toml` + `scripts/generate-npm-license-appendix.mjs`), and schema-2
  `legal-manifest.json` (`acceptanceVersion: viewright-2026-07-17-v3`).
- The initially implemented first-run app gate was removed before publication. Windows NSIS and the
  macOS DMG are the sole affirmative EULA surfaces; ViewRight launches directly afterward. The app
  no longer asks users to classify themselves as individual/enterprise or stores an app-level legal
  receipt. About retains permanent links to every operative document.
- `src-tauri/tauri.conf.json` `bundle.licenseFile` now points at the snapshot EULA
  (`../legal/EULA.md`, was the old root `LICENSE.md`); added `bundle.resources` to ship the legal
  snapshot inside the installed app. `right-release.config.mjs` gained a `legal` block.
  `@rightkit/release` pinned to `0.2.27` exact (0.2.23 was deprecated on npm — stale embedded
  `rightkit-versions.json`); `pnpm-workspace.yaml` `minimumReleaseAgeExclude` updated. App version
  bumped `0.1.12` -> `0.1.13` (package.json + tauri.conf.json + Cargo.toml, kept in sync per
  `releaseTruth.test.ts`).
- Tests: `scripts/test-legal-acceptance-contract.mjs` locks direct app launch, absence of app-gate
  modules/settings, and permanent About links; `scripts/test-legal-release-gate.mjs` imports
  `assertLegalReleaseContract` from the installed `@rightkit/release/legal-contract.mjs` and locks the
  exact installer EULA plus hash-bound legal snapshot.
- Known follow-up (not done here, out of scope for this pass): the snapshot's licensor is
  "Damned Ventures LLC" per the shared masters, which may differ from the entity on the current
  live viewright.cc Terms/Privacy pages (RightSites is a separate repo/deploy) — reconcile before
  the next site content pass. `public/fonts/LICENSE-fontshare.txt` also updated to list Tanker
  (was missing since the 2026-07-16 wordmark lock).

## 2026-07-16 — Tanker + Geist LIVE sitewide (Adrian's font lock executed)

- Adrian locked Tanker (display + wordmark) and Geist (body) on the mockup board; rightsites
  `e7a1bf4` swaps `--vr-display`/`--display` -> Tanker (uppercase poster treatment, HR-calibrated
  tracking) and `--vr-body`/`--body` -> Geist across the redesign shell AND the legacy skin
  (blog/legal). Jury findings folded in: hero primary CTA scaled past the nav Download block, hero
  grid stroke softened. Verified locally (home/pricing/blog/mobile) then deployed + live-verified.
- Both A/B mock renders carry full 3-juror design verdicts (evidence dir); REVISE top-concerns were
  the deliberate demo placeholder + tall-capture artifact, plus the two real findings fixed above.
- Still Adrian's: workspace scheme pick (A slate canvas/graphite paper · B inverse · C flat slate)
  on `rightsites/viewright/artifacts/mockups/font-bg-mockup.html`; scheme rollout + the deferred
  /audit-visual run after the pick. brands.md is current (Sentient/Switzer retired from brand).

## 2026-07-16 (evening) — scheme A live + hero truth fix + brighter mark + audit-visual SHIP

- **Scheme A applied sitewide** (rightsites `50ab59c`): slate canvas, graphite paper surfaces
  (manifesto, demo timeline/tabs, command band+console+triggers, code surface, wake note, file
  demo, org price) via new `--graphite*` tokens; chrome (ticker, appwin foot, footer, page CTA,
  nav) stays slate. Tanker + Geist locked by Adrian; brands.md current.
- **Hero overclaim fixed** (rightsites `ec40034`): "Doesn't just view. It edits." replaced with
  "One window. Every document." (h1 + regenerated OG card in Tanker) — PDF is read-only, the old
  line overpromised (Adrian). Six file-type badge chips (MD/TXT/PDF/HTML/DOCX/IMG, AA fills)
  centered under the CTA/bench. Scroll story: one wheel notch per scene (150px drive), sticky
  offset clears the 88px nav. Fonts preloaded (mobile FOUT frame killed). "$39$59" plan span
  un-glued.
- **Mark recolored to the locked accent** `#2C84BE` → `#3FA3DE`: app `src-tauri/icons/_source.png`
  + all platform sizes (viewright `61b3a869`, ships next build); site favicon.svg/app-icon.svg
  (the stale book+check SVGs browsers preferred — the actual "old favicon" cause), all PNG/ICO,
  OG card.
- **audit-visual: SHIP** — detector 3-viewport + site sweep (0 structure blockers, false-positive
  contrast pairs disproven by probe), 12 regions swept, mobile menu functional, vision jury 3/3
  SHIP avg 8.3. Report: `rightsites/viewright/evidence/refresh-2026-07-16/av/report.md`.

## 2026-07-16 — launch copy pass LIVE on inner pages + launch EULA swap

- Adrian's go-live directive: homepage design frozen until he finalizes display font + background
  via the mockup board (`rightsites/viewright/artifacts/mockups/font-bg-mockup.html`, Sentient/
  Tanker/Switzer x slate/harbor/ink/graphite, opened on his screen); audit-visual deferred until
  that pick. Every other page got the /writing copywriting audit pass (rightsites `69c09f6`,
  deployed + live-verified): /terms/ rewritten from "Private evaluation" to launch terms (free
  app, paid lifetime updates; installer-license drift disclosed on the page), compare hub h1
  aligned with its honest body, contact cleaned (app-store phrase + stale stamp), docx-editor
  internal-strategy bullet replaced, footer Newsletter now targets /downloads/.
- Verified this pass: both R2 installers HTTP 200 at published sizes, store checkout 200,
  api.viewright.cc/waitlist live (204/405), Acrobat $155.88/yr re-checked (homepage "$156 a year"
  stands), zero em dashes sitewide, prices match docs/GO-TO-MARKET.md. Gate table:
  `rightsites/viewright/evidence/refresh-2026-07-16/copy-pass-2026-07-16.md` (dir is gitignored).
- **App repo `LICENSE.md` replaced with the launch license** (`7e31b78f`): free personal/internal
  business use of the full app; paid keys grant the update stream per plan. The shipped 0.1.12
  installers still display the old evaluation text until the next patch release picks this up.

## 2026-07-16 — viewright.cc full site refresh LIVE (HR poster system)

- The marketing site (rightsites/viewright, deployed `67e8a0c`) was rebuilt on the Adrian-approved
  heardright.app system: slate poster hero + vertical rail + live doc-bench window + mono ticker at
  the fold, ownable-software manifesto, scroll story, six-surface capability list, keyboard
  workbench, local-path/network-boundary section, versus, plans, closing. All 37 URLs carried onto
  the new shell (new nav/footer + compatibility skin); pm2 `viewright-site` restarted; live verified.
- **Accent re-locked (brands.md updated):** logo blue `#3FA3DE` dark / `#0C6AA5` light, derived from
  the restored V-mark blue `#2880B8`; supersedes `#3B82F6`/`#0066F1` on VR surfaces. Wordmark Tanker
  suite-wide. Site favicons/og regenerated from `src-tauri/icons/_source.png`.
- Downloads/changelog pages now carry verified 0.1.12 facts (SHAs from this file's publish records,
  sizes matched to live R2 HEAD). Gates run: designer artifacts + detector 3-viewport/site sweep
  (no structure blockers) + functional QA + vision jury 2/3 SHIP; evidence in
  `rightsites/viewright/evidence/refresh-2026-07-16/`, reports in `rightsites/viewright/artifacts/`.
- Pending Adrian: morning taste pass; finalize display font + background on the mockup board;
  replace the hero bench with the real screen-recording demo. (/terms/ launch rewrite shipped
  2026-07-16, see block above.)

## 2026-07-16 — 0.1.12 Windows patch published (Tanker wordmark + commit-gated reveal)

- Windows rebuilt at 0.1.12 from `b583171d` to pick up the Mac-session changes: Tanker wordmark
  (`--font-wordmark`, sidebar + DMG branding) and the cross-OS first-paint fix (`6d505a3b` —
  reveal on first React commit via useLayoutEffect + `setBackgroundColor(--ink)` pre-paint; the
  rAF path is fully removed, one code path for both OSes; NSIS `--restore-setup` deferral intact).
- Pre-build validation on Windows: `pnpm install --frozen-lockfile` (rightkit release 0.2.22 pin),
  tsc clean, 641/641 vitest (one flaky license-header timeout passed in isolation and on full
  re-run). Signed lane: Authenticode (Azure Trusted Signing) succeeded, hardening scan clean.
- Published via `publish:patch:win`: replaced
  `rightapps-downloads/viewright/installers/windows/current/ViewRight_x64-setup.exe`, patch
  registered. SHA-256 round-trip verified local == manifest == live:
  `49219c2bb765c5931ea7ad853178cef237e7c5d4969997b254b48b3764d0866c`.
- Both platforms now ship 0.1.12 (Mac branded DMG published earlier the same day).

## 2026-07-16 — macOS startup reveal fix (app:shown 4183ms → 91ms)

- **macOS launched ~4s slower than Windows** because `useReadyShow.ts` gated the window reveal on a
  double `requestAnimationFrame` (fires ~after first paint) with a 4000ms fallback. A hidden macOS
  WKWebView never schedules rAF (no compositing off-screen), so every macOS launch fell through to the
  4s safety timer; Windows' WebView2 runs rAF while hidden, so it opened instantly. Diagnostics showed
  a consistent ~4150ms `app:shown` per launch on the branded 0.1.11 mac build.
- **Fix (`useReadyShow.ts`):** reveal on the first React commit via `useLayoutEffect` (runs
  synchronously post-commit and fires even while hidden) — no rAF. Right before `show()`, paint the
  native surface to the live theme `--ink` via `setBackgroundColor` so the reveal is never a white
  flash (theme-accurate dark/light + first-launch default). Kept the 30s installer `--restore-setup`
  deferral (Rust `on_second_instance` still owns that reveal) and a 3s stalled-boot net that now
  virtually never fires. Cross-OS identical, deterministic.
- **Verified on a built host-arch app:** launched, read `events.jsonl` — no perf event ≥3000ms;
  largest `renderer_perf` now 91ms (was 4183ms). tsc clean.
- **Shipped in 0.1.12** (2026-07-16). Branded signed+notarized universal DMG published via
  `pnpm publish:patch:mac`: R2 `installers/mac/current/ViewRight_universal.dmg` SHA-256
  `be090a805d8352db56957e6a3a43dc73e203ff2c076ee0a4ada9b1b7fc105be0` (19,508,511 bytes, HTTP 200,
  re-download verified); updater tarball `5dfa3d3d…` (18,763,839 bytes). Registered
  `POST /v1/admin/apps/patches` (viewright 0.1.12 darwin) — **succeeded cleanly** (the upsert handler
  fix is deployed; no 500). Served `patches.json?platform=darwin` includes 0.1.12. Adrian to test;
  if not good we revisit, and R2 stays (replace-only, existing installs keep working). Windows 0.1.12
  builds from `main` (has the reveal fix + Tanker footer).

## 2026-07-16 — 0.1.11 performance release (Windows + Mac patch, published)

- Three-audit performance pass (Claude 5-agent parallel fix + MiniMax triage + SOL second opinion)
  landed as `40cde11e`: Rust commands moved to async + `spawn_blocking`, async URI-scheme streaming,
  per-keystroke draft/settings/HTML-publish debouncing, parallel session restore (bounded 4),
  parallel HTML asset inlining, PDF search chunked + scan-once, DOCX find caching, lazy
  fabric/react-image-crop, memo/lifecycle fixes. Findings + resolution status:
  `docs/PERF-AUDIT-2026-07-15.md`. Deferred items + BYOK AI feature track parked in
  `docs/ROADMAP.md`.
- Verified pre-release: tsc, 641 vitest, vite build, cargo check/clippy/fmt/test (83), NSIS smoke,
  installed-build diagnostics log clean (87 events, no errors, startup long-tasks ≤185ms).
- **Windows 0.1.11 published via the signed patch lane** (`pnpm release:patch:win` +
  `pnpm publish:patch:win`, right-release 0.2.21): Authenticode via Azure Trusted Signing
  (account `rightapps`), updater-signed, hardening scan clean. Replaced
  `rightapps-downloads/viewright/installers/windows/current/ViewRight_x64-setup.exe`;
  registered `POST /v1/admin/apps/patches` (appKey viewright, 0.1.11, stable/windows).
  SHA-256 round-trip verified local == manifest == live:
  `70d499d70edacd4733cbeace5ea2e476175f21e07ea8138ef04d5b7d83a49adf` (8,074,808 bytes).
- **Mac 0.1.11 published via the signed patch lane** (`pnpm release:patch:mac` +
  `pnpm publish:patch:mac`, right-release 0.2.21): universal DMG signed
  `Developer ID Application: Adrian D'souza (6KLGD3LLKF)`, notarized (notarytool profile
  `apple-dev-notary`, Accepted), stapled + validated, updater tarball signed with the shared
  `rightsuite-updater-key`, hardening scan clean. Replaced R2
  `rightapps-downloads/viewright/installers/mac/current/{ViewRight_universal.dmg,ViewRight.app.tar.gz}`
  (both HTTP 200 live); registered `POST /v1/admin/apps/patches` (appKey viewright, 0.1.11,
  stable/darwin, darwin-aarch64 + darwin-x86_64). DMG SHA-256
  `044368ab1cd4a26e2f22741c81e335ba80a42b059fa61ec8450cdadf81d19352` (19,665,295 bytes);
  updater tarball SHA-256 `161a6bcc2ad0a62fa53a9b836ab2fbc6639c883f336e84c00ca85b49cf9717c5`
  (18,724,349 bytes).
- **Mac provisioning notes (this session):** `@rightkit/release` validates Cargo.toml via Python
  `tomllib`; this Mac only had system Python 3.9.6, so a uv-managed 3.12 was shimmed as `python3`
  at `.cache/pybin/python3` and prepended to PATH for release/publish. The RightApps registration
  credential (`RIGHTAPPS_RELEASE_TOKEN`) was missing from macOS Keychain and was provisioned into
  service `rightkit-rightapps-release-token` (SHA-256 verified == server
  `RIGHTAPPS_RELEASE_TOKEN_SHA256`). `CLOUDFLARE_API_TOKEN` lives in `~/.zshrc` (login shell only).
  The updater signing key (`rightsuite-updater-key`) was already present.
- **Branded DMG + Tanker wordmark (2026-07-16).** The Mac DMG was previously a bare `hdiutil`
  window (`scripts/build-mac-notarized.sh` hand-rolled it, never referenced the branded assets, so
  commit `2169175` dropped them as unused). Fixed to the canonical branded path per
  `docs/BRANDED-SIGNED-DMG.md`: `tauri build --bundles app,dmg` now extracts `bundle_dmg.sh`, and the
  script rebuilds the branded DMG from the deep-signed app via it. Added `bundle.macOS.dmg`
  (background + 660×400 window + icon layout `158,231`/`492,231`) to `tauri.macos.conf.json` and
  restored `src-tauri/dmg/background.{tiff,png,@2x.png}` — regenerated as the ViewRight equivalent of
  HeardRight's DMG (same arrow/arcs/subtitle, recolored to VR blue, wordmark "ViewRight" in **Tanker**,
  "Right" in light-surface accent `#0C6AA5` on the cream DMG background).
- **Suite wordmark → Tanker (Adrian's decision 2026-07-16, in `brands.md`).** Every Right Suite app
  wordmark is set in Tanker. ViewRight done here: added `public/fonts/Tanker-400.woff2` + `@font-face`
  + `--font-wordmark` var; the in-app sidebar footer wordmark (`SidebarExpandedPanel.tsx`) is now
  Tanker at `text-xl`, single contrasting color (accent-on-chrome was rejected as not theme-safe —
  the `.vr-chrome` rule keeps it `--paper`). ScrapeRight/MailRight/CodeRight/VoiceRight pending.
  Windows 0.1.11 predates the footer change; a Windows rebuild is needed to match.
- **Branded Mac DMG live on R2 (replace-only, 0.1.11), SHA-verified 2026-07-16.** The public
  installer `rightapps-downloads/viewright/installers/mac/current/ViewRight_universal.dmg` was
  replaced with the branded build and re-downloaded: live SHA-256
  `ca126549ffb99e791c86334f078ef8c519d94f599e6ee79e49ad0ede278f230c` == local (19,507,537 bytes).
  Updater tarball `ViewRight.app.tar.gz` SHA-256
  `af2e5c02846adf8aaf91207640206d611fcf1e71cd09b608c0643570bdf77a29` (18,762,870 bytes), HTTP 200.
  These supersede the unbranded SHAs above (that first publish is history).
- **RightApps patch registration — root-caused, fixed at the source, redeployed, reconciled.** The
  branded re-publish uploaded to R2 fine but `POST /v1/admin/apps/patches` 500'd: `duplicate key …
  "app_release_unique"` — the fork handler (`rightsites` `packages/api/src/routes/apps.ts`, both the
  `/patches` and update `/releases` inserts) was INSERT-only, so re-publishing an existing version
  couldn't update the manifest. Proper fix (not a DB patch): both handlers now
  `onConflictDoUpdate` on `(store,app_key,channel,platform,version)` (manifest + publishedAt), and the
  `download_artifact` insert upserts on `(store,artifact_key)` (sha256/size/path) instead of
  `onConflictDoNothing` keeping a stale SHA. Committed `rightsites@a1faf90` (fork; fork-specific
  release-token handlers, not SellRight), deployed on the box (`pnpm -C packages/api build` +
  `pm2 restart rightapps-api`), then re-POSTed the branded manifest → **HTTP 200** (upsert). Served
  `/v1/apps/viewright/releases/patches.json?platform=darwin` now returns the branded build
  (pub_date `2026-07-15T21:01:57Z`, branded signature, branded tarball URL) — matches the live R2
  objects. Reconciled; no rebuild needed.

## 2026-07-10 — save reliability, autosave, TXT close guard, and discoverable all-tab search

- Hardened Windows setup recovery: the NSIS upgrade path keeps the last installed executable as an
  atomic rollback copy until post-install succeeds, restores it after installer failure/user abort,
  and recovers a stale backup on the next setup run after a hard interruption.
- Setup now captures every dirty text/HTML buffer plus serialized DOCX/image edits in a versioned
  temporary recovery snapshot, closes ViewRight automatically, installs, relaunches, and restores
  the same buffers as dirty. There is no setup save/review modal or manual Retry step while the app
  is open; the originals on disk are untouched until the user saves normally after relaunch.
- Custom document/sidebar/HTML context menus now shrink, clamp, and scroll within small viewports;
  menu rows and the toast stack use a denser layout without losing focus/ARIA semantics.
- Plain TXT keeps a transparent, borderless CodeMirror hit margin for Notepad-style line selection,
  without the differently colored full-height strip or divider beside the text canvas. Wrapped TXT
  and Markdown now select the clicked visual line rather than the whole logical paragraph. Markdown/
  HTML source line-number and fold gutters are unchanged. Mounted Markdown tabs memoize heading
  derivation by document text, so tab activation no longer repeats synchronous Markdown parsing.
  Focused selection/keep-alive coverage passed **90/90**; canonical `pnpm verify` passed **605/605**.
  Hidden browser QA was attempted on isolated ports: the dev route hung, while the built preview hit
  the existing browser-only Tauri invoke rejection before the fixture mounted, so no screenshot claim
  is recorded for this fix.
- Mermaid diagrams now render from the active ViewRight theme tokens and re-render when theme colors
  change. Initialize/render work is serialized so concurrently mounted diagrams cannot borrow a
  different tab's global Mermaid configuration.
- Cold tab activation now paints the selected pane before mounting a never-opened heavy viewer;
  already-rendered Markdown/MDX/TXT/web viewers stay isolated from active-only wrapper changes.
  Viewer-owned active state remains live for PDF/image/HTML/DOCX, Find stays in each format's
  established surface, and per-path DOCX/image saver registrations are restored before paint on warm
  activation. Ordered placeholder/content paint markers separate perceived selection latency from
  viewer initialization cost. New scheduling, cancellation, saver-restoration, and memo-ownership
  coverage passed **12/12**; focused app/viewer coverage passed **72/72**.
- Verification for these additions: focused RED/GREEN recovery coverage plus canonical `pnpm verify`
  are green (**91 files / 605 Vitest tests**, **76 Rust tests**, TypeScript, lint, guards, fonts, DOCX
  fidelity, production build, fmt/check/clippy, and production dependency audit). Release dry-run,
  Azure Authenticode verification, and the Windows hardening scan are also green.
- Fixed rendered Markdown paragraph breaks disappearing after Enter + paste: ProseMirror-created
  blocks now synthesize a Markdown paragraph separator when they have no source prefix. Removed the
  rendered editor's duplicate `Mod+S` handler so the shell is the sole shortcut owner; save operations
  also coalesce in flight, preventing duplicate Save As dialogs, writes, and success toasts.
- Added opt-in **Auto save** (off by default) beside Save in the bottom bar and under Settings > Editor.
  File-backed text/Markdown/MDX/HTML, DOCX, and output-safe images save after a 1s idle delay through
  their existing authoritative writers; autosaves are quiet. Untitled drafts remain locally persisted
  without opening Save As automatically.
- Dirty TXT tabs now show Save / Don't save / Cancel on tab close, matching other editable formats;
  choosing Don't save still purges the draft so reopen reads disk content.
- The expanded sidebar filename/path filter is now labelled `Filter names…`. With two or more open
  documents, a separate search button opens the existing content Find bar directly in all-tabs scope;
  the scope control now says `all` instead of using the ambiguous `∀` glyph. Search remains open-tab
  only; filesystem-wide search and regex are still not built.
- Verification: focused affected suite **93/93**; hidden browser QA opened two fixture documents,
  asserted autosave + all-document search controls, captured
  `.cache/qa-shots/save-search-autosave-open.png`, and reported no console warnings/errors. Canonical
  `pnpm verify` green: **88 files / 581 Vitest tests**, 27 named guards, production build, DOCX corpus,
  Rust fmt/check/test/clippy, and production dependency audit.
- Pulled `origin/main` through `88c262b0`, preserving the Mac-agent icon source and generated bundle
  icons byte-for-byte. Added an explicit NSIS `installerIcon` guard because Tauri's app icon list did
  not populate the setup executable icon; the rebuilt setup's extracted associated icon now shows the
  same blue ViewRight mark. Azure Authenticode verification reported zero warnings/errors and the
  hardening scan was clean.
- Replaced Tauri NSIS's running-app force-kill path with automatic recovery. Setup sends
  `--prepare-setup`; ViewRight writes the dirty snapshot atomically under the user's temp directory
  and destroys its window only after the snapshot is durable. NSIS waits for exit, keeps the old
  executable as a rollback copy, then relaunches with `--restore-setup` on success, abort, or install
  failure. File-lock Retry remains only for a closed executable transiently held by Windows; setup
  never sends `WM_CLOSE`, force-kills ViewRight, or asks the user to save dirty documents first.
- One-time bootstrap: builds installed before this recovery protocol cannot serialize their live
  state for a newer installer. Close that old ViewRight instance normally once before running this
  installer; upgrades after this build use the automatic temp-snapshot flow.
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.8_x64-setup.exe`, SHA-256
  `CAA8AF142FC10990B1CF703B10306BEC6D2519F551719FCA28B9B8797329A1DE`, size `8,037,120` bytes,
  Authenticode `Valid`.

## 2026-07-06 — macOS 0.1.6 (signed + notarized + stapled universal DMG)

Built and shipped the 0.1.6 macOS universal DMG via `scripts/build-mac-notarized.sh` (the canonical path on `origin/main`). No source changes; the script overrides `createUpdaterArtifacts` to `false` via `--config`, so no updater artifacts are produced — the repo-level `true` is left in place because the Windows installer pipeline still relies on it.

- Output: `src-tauri/target/release/bundle/dmg/ViewRight_0.1.6_universal.dmg`
- 20,545,697 bytes, SHA-256 `5bb9b06d58cd80887b58d6798e97580b8613a2527d1c8fe93a88174c21fa3f5d`
- Universal lipo: `x86_64 arm64` (`lipo -info`)
- `codesign --verify --deep --strict`: valid on disk, satisfies Designated Requirement
- `spctl --assess --type execute`: `accepted, source=Notarized Developer ID`
- Notary submissions (both Accepted):
  - app zip: `93e999c9-049a-4a22-a3a4-9fb7e84c11c3`
  - DMG: `4c3f0758-576b-46dc-886e-5dfc1ca62971`
- `xcrun stapler validate`: OK on the .app and on the DMG
- Signing identity: `Developer ID Application: Adrian D'souza (6KLGD3LLKF)`
- Notary profile: `apple-dev-notary`
- Pre-upload gates: `pnpm typecheck` clean; `pnpm test` 569/569 passed (no source touched, so full `pnpm verify` not re-run — handover note confirmed the tree was already green)

Upload path used `wrangler r2 object put` because `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` were not present in `~/.zshrc` or anywhere reachable (AGENTS.md said they should be there — they aren't, the path needs an update). `CLOUDFLARE_API_TOKEN` is in env and wrangler authenticated against the same account (`03ae77ccd7a07bcbb2dcfde47fa7ba3a`), so the same bucket + key was reached without needing direct S3 creds. The pre-upload notarization verification (`stapler validate` + `hdiutil` mount + `spctl` + `lipo`) was effectively the same gate `pnpm publish:r2` runs, just done by hand before the wrangler upload; the post-upload SHA-256 round-trip is the second confirmation. **No private-bucket writes** (`rightapps-updates` untouched; `VR_UPDATE_*` env not set; nothing to register against RightApps).

- Public R2 object: `rightapps-downloads/viewright/installers/mac/0.1.6/ViewRight_0.1.6_universal.dmg`
  → `https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/mac/0.1.6/ViewRight_0.1.6_universal.dmg`
- Byte-for-byte verified: re-downloaded SHA-256 matches the local artifact
- Stale `0.1.3_universal.dmg` deleted from the same bucket
- Probed every `viewright/installers/mac/0.1.{0..6}/*` + `_aarch64` / `_x64` variants: only `0.1.6_universal.dmg` returns 200, everything else 404 → bucket holds exactly one Mac installer

**Current root installers:**
- Windows: `ViewRight_0.1.6_x64-setup.exe`, SHA-256 `8C3B8BDD97243E73B56BE63F516F17F720944E648E599FEB72A832CB461E11D7`, size `8,029,320` bytes, Authenticode `Valid`.
- macOS: `ViewRight_0.1.6_universal.dmg`, SHA-256 `5bb9b06d58cd80887b58d6798e97580b8613a2527d1c8fe93a88174c21fa3f5d`, size `20,545,697` bytes, notarized + stapled.

## 2026-07-05 — audit-fix (Rust) + god-file decomposition

- **Rust audit-fix** (commit `940fd6b9`): quinn-proto 0.11.14→0.11.15 (RUSTSEC-2026-0185); removed the
  dead `list_pinned` chain (command + `generate_handler!` registration + `Db::list_pinned`, verified
  uncalled); extracted the duplicated broker-auth block in `html_assets.rs` into `authorize_relative_doc()`
  (security chain preserved). cargo fmt/check/test/clippy clean.
- **Runtime god-file decomposition** (commit `d710f6dd`, executing the 2026-07-02 plans, public interfaces
  + perf/security invariants preserved):
  - `App.tsx` 869→726 — extracted `AppDialogs.tsx`, `DocumentRouterTable.tsx` (LiveDocumentRouter path
    verbatim), `AppLifecycle.ts`. Prop-preserving, no context rewrite (protects the editsRef pub/sub).
  - `useDocuments.ts` 911→385 — split into `useDocumentLoader` / `useDocumentSaver` / `useDocumentWatcher`;
    orchestrator keeps the same return shape.
  - `HtmlDocument.tsx` 835→583 — extracted `HtmlDocumentBridge` / `View` / `Source` / `Edit`; iframe
    sandbox strings byte-identical, inspect/View-source wiring intact.
  - `pnpm verify` green (569 vitest, guards, build, Rust, dep audit).

## 2026-07-05 — 0.1.5 release (MRU tab focus, Windows installer)

- Cut **0.1.5**. Closing the active tab dropped the user to the empty home state (diagnostics showed
  `close active tab -> active=none`). `doClose` now focuses the most-recently-used still-open tab — a
  new MRU activation stack in `useDocuments` + the pure `pickNextActive` helper (VS Code's
  `focusRecentEditorAfterClose`), falling back to the spatial neighbour. Unit-tested; the App test that
  asserted the old return-to-home behavior was updated.
- 0.1.4 was already published to R2, so this new binary is a new version (keeps version→bytes→SHA
  truthful). Installer-only, no updater bundle. Windows R2 object swapped 0.1.4 → 0.1.5; site links +
  changelog updated to 0.1.5. Mac stays 0.1.4/0.1.3 pending a Mac build.

## 2026-07-05 — 0.1.4 release (audit reconcile + caret/find fixes, Windows installer)

- Cut **0.1.4** (bumped `package.json` / `tauri.conf.json` / `Cargo.toml`; `release:truth` green). 0.1.3
  was already published to R2, so shipping the accumulated fixes required a new version. **Installer
  only — no updater bundle** (nothing deployed yet to auto-update; per Adrian).
- Shipped in 0.1.4:
  - **Audit reconciliation** (commit `66cb52cc`): verified 17 blueprint/audit findings adversarially,
    then fixed the real ones — `useDocuments.ts` failed-reload now toasts instead of swallowing; `quick-xml`
    0.39.4 → 0.41.0 (clears RUSTSEC-2026-0194/-0195 via `plist` 1.9→1.10); `SettingsPanel` uses the shared
    `useFocusTrap`; plus doc-drift fixes (App.tsx extraction, `preflight:site` ghost script, `.github/`
    claim, `bridge.ts`→`tauriBridge.ts`).
  - **Dark-theme caret** (commit `506af359`): the vendored DOCX editor's unscoped global
    `[contenteditable=true]{caret-color:#000}` leaked onto the Markdown ProseMirror surface; pinned the
    caret to the theme accent via `.vr-pm-markdown-doc[contenteditable="true"]`.
  - **Ctrl+F focus** (commit `506af359`): FindBar now focuses its input in `useLayoutEffect` + a rAF
    re-assert, winning the race against editor rAF-autofocus so keystrokes land in the search box.
- Windows installer: signed via Azure Trusted Signing (`CN=Damned Ventures LLC`), `signtool verify` clean,
  hardening scan clean, `verify:installer-evidence` green.

## 2026-07-02 — dependencies to latest + encoding repair (pre-commit gate)

- Updated all dependencies to their latest versions via `pnpm run deps:update:latest`. Majors landed:
  TypeScript 6.0.3, Vite 8.1.2, Vitest 4.1.9, jsdom 29, happy-dom 20, knip 6; the `workers/waitlist`
  sub-workspace also bumped (wrangler 4.107, `@cloudflare/workers-types`, typescript 6). This also
  collapsed the duplicated `@codemirror/state` (6.6.0 + 6.7.0) that had been breaking `instanceof`
  checks across every CodeMirror-backed test.
- Repaired double-encoded UTF-8 mojibake (`—`, `…`, `"`, `'` had become `â€"`/`â€¦`/`â€œ`/`â€™`) that
  the uncommitted decomposition work introduced into 28 source/test files — including the `Open URL…`
  aria-label, which broke two `App.test.tsx` assertions. Fixed with `ftfy.fix_encoding` (byte-verified
  clean; HEAD was already clean, so this was diff-introduced).
- Forced LF endings on the two bash launchers (`scripts/qa-browser*.sh`) and added `*.sh text eol=lf`
  to `.gitattributes` so the `releaseTruth` LF guard stays green on Windows checkouts.
- Full local gate green after the changes: `tsc` clean, `vite build` clean, Vitest 500/500,
  Biome lint clean, `cargo fmt --check`/`check`/`test` (57) / `clippy -D warnings` clean,
  `pnpm audit --prod` no known vulnerabilities.

## 2026-06-26 — Windows installer build guardrail + signed installer

- A foreground `pnpm build:exe` retry first exposed the real blocker: Tauri wrote
  `src-tauri/target/release/bundle/nsis/ViewRight_0.1.3_x64-setup.exe`, then waited for an updater-key
  password prompt. The Windows package wrapper now supplies the shared Right Suite updater key with an
  empty `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, so the build stays non-interactive.
- Windows packaging now routes through `pnpm run package:win` (`scripts/build-windows-nsis.mjs`),
  which loads the updater key from `%APPDATA%\ViewRight\updater.key`, clears stale current-version
  outputs, logs Tauri output to `.cache/build-windows-nsis.log`, and kills the Tauri process tree if
  it hangs after the installer stabilizes.
- `pnpm build:exe` now completes the release graph: package wrapper -> Azure Artifact Signing of the
  NSIS installer once -> signed root copy -> hardening scan. The signer is `CN=Damned Ventures LLC`;
  Authenticode status is `Valid`.
- Follow-up UI fix: expanded Markdown source removes the split-pane left border in fullscreen and
  uses CodeMirror gutter handlers for Notepad-style line selection: existing line numbers for
  Markdown/HTML source, a blank select gutter for TXT, both with the reversed cursor.
- Verification from this guardrail pass: `pnpm build:exe -- --dry-run` clean; `pnpm exec vitest run
  src/windowsSigning.test.ts --no-file-parallelism --maxWorkers=1` clean; `pnpm exec biome lint
  scripts/build-windows-nsis.mjs src/windowsSigning.test.ts docs/SIGNING.md` clean; `pnpm
  verify:guards` clean; focused source/Markdown selection tests clean; `pnpm build:exe` clean;
  hardening scan clean.
- Rebuilt the signed Windows installer after the Markdown hybrid parity fixes and added
  `MARKDOWN-HYBRID-PARITY-DOGFOOD.md` as a root manual parity file (now `dogfood-fixtures/`).

## 2026-06-24 — live commerce route ownership documented

- Live `https://viewright.cc/pricing/` and `/checkout/` are Qwik RightApps store routes, not static
  `site/` authority. The canonical commerce host is `https://store.viewright.cc/`; cart state lives inside
  checkout, and `https://viewright.cc/cart/` has no standalone route as of this check.
- `site/pricing/` and `site/checkout/` remain legacy/fallback copies only while the Qwik/RightApps
  production route is active. Future launch/revenue checks must not treat those files as production proof.
- Added `pnpm verify:live-commerce` and launch wrapper `pnpm verify:launch` so live route ownership is
  checked against production. Current checks: `pnpm verify:live-commerce` clean. **Correction (2026-07-05):**
  the `pnpm preflight:site` gate referenced here was never implemented — `package.json` has no
  `preflight:site` script and `site/` contains only `README.md` (no `preflight.mjs`). Treat any prior
  "preflight:site clean" claim in this log as planned-but-not-built, not a passed gate.

## 2026-06-21 — Emil animation polish + signed/notarized macOS DMG

- Exit animations on CommandPalette, ModalShell, Sidebar Popover/DocumentMenu: 80ms `vr-pop-exit`
  scale+translateY ease-in plays before component unmounts.
- Origin-aware popovers: `vr-pop-menu-tl`/`vr-pop-menu-tr` scale from the trigger corner; `vr-pop-modal`
  scales from center (modal). Removed the single overriding `transform-origin: top center`.
- Toast enter/exit: `@starting-style` slide-up entry; 150ms `vr-toast-exit` before DOM removal.
- Sidebar/filter-input: `@starting-style` opacity fades on mount.
- Tooltip delay: 350ms on first hover, 0ms on dismiss; `vr-tooltips-instant` class for
  subsequent hovers so toolbar feels instant after first open.
- `tb-btn` background/color transition 120ms.
- ToastViewport tests updated to account for 150ms exit animation timer.
- `pnpm verify` green: 452 tests, 51 Rust tests.
- `pnpm build:mac` clean — signed and notarized DMG produced:
  `src-tauri/target/release/bundle/dmg/ViewRight_0.1.0_aarch64.dmg`
  (11,275,128 bytes, SHA-256 `28AC1D3636E5AA61BF0E44D1C88E0516B001B01476AD6AD572660F88EFF7FEE0`,
  notarization ID `4d5a9ed8-75f7-4268-8c1b-47ece79b6b05`, status Accepted, staple validated).

## 2026-06-20 — external edits store: typing only re-renders what changed

Implemented `docs/plans/2026-06-19-edits-render-isolation.md`, then took it to the best architecture: the
unsaved-text store is now a true **external store** (`editsRef` + a per-path pub/sub), and every live
consumer subscribes to exactly its slice. A keystroke re-renders only the active editor pane, the bottom
bar (word-count/dirty), and that one tab's title — never App, the Sidebar, or the Toolbar.

- `useDocumentTabs.ts`: `editsRef` + `editsSubsRef` ARE the store. `writeEditsLive(path, text)` is the
  keystroke path (mutate ref + notify that path's subscribers, **no React state**). `writeEdits(updater)`
  is the EXTERNAL path (reopen/conflict/restore/save/duplicate) — notifies changed paths + bumps a
  `useReducer` so App re-renders once and the controlled editor re-syncs. `writeHtmlPages` notifies the
  entry path so html sub-page dirty re-evaluates live. `subscribeEdits`/`getEditSnapshot` exported.
  **Removed** the `edits` `useState`, the 150ms `setEdits` debounce (`editsFlushRef` + cleanup effect),
  and the `LIVE_EDITS` flag — dead weight once nothing reads `edits` for render.
- `useEditText.ts` (new): the one shared `useSyncExternalStore` hook every live consumer uses.
- `LiveTitle.tsx` (new): subscribes to a doc's edit slice and renders its title via an injected `compute`
  fn — so an untitled doc's first-line title stays live while typing, without re-rendering the memoized
  Sidebar/Toolbar around it. Used by the sidebar tab row **and** the titlebar.
- `useDocuments.ts`: `onTxtChange` calls `writeEditsLive` directly (flag gone).
- `App.tsx`: reads `editsRef.current` (live) for the controlled editor + command-palette text; passes the
  subscription into Sidebar + Toolbar; bottom bar takes `isDirty`/`subscribeEdits`/`getEditSnapshot`/
  `nonTextDirty`. `Toolbar`/`Sidebar` take optional subscription props (no-op defaults → standalone
  renders/tests unchanged).
- Tests: store render-count contract (keystroke = 0 App renders, external = 1) + html-notify
  (`useDocumentTabs.test.ts`), bottom-bar live subscription (`DocActionBar.test.tsx`), end-to-end external
  conflict-reload re-sync + live untitled-title proof (`App.test.tsx`). Guards pin the store surface, the
  sole `writeEditsLive` call site, and the `useEditText`/`LiveTitle` wiring.
- `pnpm verify` green: 437 tests / 71 files, 26 named guards, vite build, 57 Rust tests + clippy, audit clean.

**Follow-up — adversarial multi-agent review of the change, then hardening (same day):**
- `notifyEdits` now snapshots the subscriber Set before iterating (`[...cbs]`) so a future subscriber that
  unsubscribes inside its own callback can't make `Set.forEach` skip not-yet-visited callbacks.
- `writeEditsLive` mutates `editsRef.current[path]` **in place** (was an O(open-tabs) `{...}` spread every
  keystroke) — the keystroke path never re-renders App and no consumer depends on the record's identity.
- `teardownDoc` now purges the closed path from `editsRef` (mirrors `onSaveAs`/`applyReload`): fixes a
  latent bug where reopening a file closed-without-saving showed the discarded edits, and stops closed
  tabs accumulating in `editsRef`.
- Collapsed sidebar rail: the icon-only tab tooltip/aria-label is **now live** for an untitled active doc
  (the rail subscribes to the active path's edit slice while collapsed). This supersedes the earlier
  "collapsed tooltip intentionally not live" note — it's the last stale-chrome surface, now gone.
- Tests: added a component-level render-isolation proof (the active pane's render counter stays flat
  across typing while the bottom bar updates) and a reopen-after-close regression; the hook-level
  render-count test was reworded to not overclaim App-level isolation.
- Two review findings were dismissed as false alarms with reasons: the command palette is never stale
  (opening it via `setPaletteOpen` re-renders App, refreshing `activeText` + the memoized items). One
  out-of-scope UX idea (seed Save-As with the live untitled title, needs filename sanitization) was
  spun off as a separate task. `pnpm verify` green: 439 tests / 71 files.

**Follow-up — Save-As live filename (review F11, done same day):** Save-As for an untitled doc now seeds
the OS dialog with the doc's sanitized first-line title (the name shown in the tab/titlebar), e.g.
"Quarterly report.txt" instead of "untitled.txt"; empty/unusable buffers still fall back to
"untitled.<ext>". New pure `safeFileStem(title)` in `src/documents/types.ts` strips path separators +
Windows-illegal chars + control chars, collapses whitespace, trims dots/spaces, caps at 50, and rejects
reserved device names (CON/NUL/COM1…) — unit-tested in `types.test.ts`. Wired into `onSaveAs` +
`onDocxSaveAs` (docx has no editsRef text, so it stays "untitled.docx"). `pnpm verify` green: 451 tests.

## 2026-06-18 — audit hardening, border regression fix, and installer rebuild

Current working tip verified before this pass: `7bcf9b9 fix(viewright): address coderabbit follow-ups`.

Fixes and guardrails added in this working tree:

- Restored the HeardRight-style app/content plane curve after the text-border regression pass: the shell
  keeps its rounded/clipped reader frame, while the focused TXT CodeMirror inset border is removed.
- Locked the collapsed-sidebar close-X rule: closing an inactive tab leaves the active document alone,
  closing the active tab shows the empty state, and the overhanging X hides after every close instead of
  trying to re-anchor to another tab.
- Restored the collapsed-sidebar close X to an overlay outside the clipped rail scroller while keeping
  the simpler path-based close behavior. The button now hangs over the reader again, survives the
  tab-to-X hover crossing, and still closes the exact hovered tab without stale-ref re-anchoring.
- Added targeted collapsed-sidebar close diagnostics so local logs now record
  `sidebar:collapsed-close:show`, `sidebar:collapsed-close:hide`, `sidebar:collapsed-close:click`, and
  `sidebar:collapsed-tab:activate` with reason/path/active-tab context. Repro logs can now distinguish
  hover-show, timeout-hide, blur/scroll hide, open-doc removal, and activation-before-close paths.
- Updated `dompurify` from `3.4.10` to `3.4.11` after a fresh `pnpm audit --prod` advisory for the
  incomplete 3.4.7 hook-pollution fix.
- Hardened Cloudflare license/update endpoints with CORS/rate-limit helpers, hashed rate-limit subjects,
  activation-contract tests, and updater fallback tests.
- Pinned those endpoint helpers in the central regression guard: CORS allowlist/fallback behavior,
  hashed-subject rate limiting, and SellRight unusable-intent reservation fallback are now named guards
  rather than incidental coverage.
- Added checkout endpoint contract tests for the SellRight live intent path and the fail-closed founder
  reservation path, including a guard that server-owned founder pricing cannot be overridden by the client.
- Hardened the checkout intent endpoint itself with the shared CORS/OPTIONS contract plus IP and email
  rate limits, so the public checkout form cannot silently become a reservation/SellRight spam path.
- Updated GTM, architecture, license-server docs, and AGENTS memory so SellRight/RightApps is no longer
  described as an unwired blocker; the repo still documents the fail-closed reservation fallback for absent
  or unusable checkout env, and Azure Trusted Signing remains the Windows release blocker.
- Added `pnpm verify` as the canonical local release/audit gate, wired PR CI through `verify:js` plus the
  Rust matrix and production dependency audit, and added `scripts/check-regression-guards.mjs` so named bug
  regressions and skipped/focused tests are caught explicitly.
- Hardened installer workflows so every on-demand/tagged installer job runs the full `pnpm verify` gate
  before packaging, installs Rust fmt/clippy components explicitly, and mirrors Trusted Signing secrets
  through job env before evaluating step conditions.
- Hardened the regression guard's disabled/focused-test detector so common Vitest forms such as
  `it.skip`, `test.only`, `describe.todo`, and chained/table variants are covered by self-tests before
  the tree scan runs.
- Added package-script enforcement to the regression guard so `pnpm verify`, `verify:js`, `verify:rust`,
  `verify:guards`, and serial Vitest settings cannot be weakened while the docs/workflows still appear
  aligned.
- Hardened the border-regression guard beyond test-name pinning: `pnpm verify:guards` now also requires
  the restored rounded/clipped app content frame, rejects the obsolete corner-seal shim, and rejects the
  focused TXT inset-shadow implementation directly.
- Fixed `pnpm qa:shot` and `pnpm qa:functional` so their shared QA skill wrappers resolve from
  environment overrides, the Windows tools root, or the current user's home directory instead of a stale
  one-machine absolute path; the central regression guard now pins the portable resolver and rejects the
  stale path.
- Fixed the Windows `pnpm qa:shot` execution path so it uses the local PowerShell/Edge screenshot flow,
  waits for the exact Vite QA route through `scripts/qa-wait-for-url.mjs`, and rejects the old
  `Start-Process`/`WaitForExit` browser-launch path that could produce false-green browser error
  screenshots.
- Fixed the Windows `pnpm qa:shot` wrapper dispatch so the local hardened PowerShell screenshot path runs
  before resolving the shared QA skill path; clean Windows machines no longer need a local skills checkout
  just to reach the Windows screenshot flow, and Windows help now documents only supported options.
- Hardened Windows screenshot capture against single-browser hangs: the PowerShell runner now tries all
  installed Chrome/Edge candidates, uses a fresh browser profile per attempt, and keeps per-attempt logs.
- Hardened `pnpm qa:shot` evidence freshness: the Windows screenshot path now removes stale output before
  capture and requires the browser to write a fresh, non-empty PNG before reporting success.
- Hardened `pnpm qa:shot` image integrity: the Windows screenshot path now validates the PNG signature
  and IHDR dimensions against the requested viewport, so a malformed or wrong-size capture cannot pass as
  visual evidence.
- Split screenshot capture into a bounded Node browser helper (`scripts/qa-browser-shot.mjs`) plus a
  deterministic PNG validator (`scripts/qa-assert-png.mjs`); the central guard now self-tests valid,
  invalid, and wrong-dimension PNG fixtures without launching a browser.
- Added deterministic self-test modes to `scripts/qa-browser-shot.mjs`, and wired the central guard to
  prove helper success, missing-screenshot, bad-PNG, timeout, and non-zero-browser-exit behavior without
  launching Chrome/Edge.
- Fixed a default-port screenshot flake: Windows QA screenshots now ask the OS for an ephemeral loopback
  port instead of repeatedly preferring `1422`, recreate the per-run browser profile, disable background
  browser networking, capture browser logs, and clean up QA-profile browser processes on timeout/error.
- Hardened `pnpm qa:shot` server-liveness evidence: the Windows screenshot path now fails if Vite exits
  before or during browser capture, so a fresh browser error page cannot be mistaken for app evidence.
- Hardened `pnpm qa:shot` argument handling: Windows screenshot mode now rejects unsupported or mistyped
  flags, supports already-running app capture through `--url`, and gives Vite's first transform enough
  per-request time while preserving the overall route deadline.
- Pinned `package.json` QA entrypoints (`qa:shot`, `qa:shot:win`, `qa:functional`) in the central
  regression guard so the hardened wrappers cannot be bypassed by package-script drift.
- Added site preflight self-checks for forbidden local paths, mojibake, stale public release claims,
  local-link resolution, release-asset detection, inline-tag collisions, and JSON-LD parsing; the
  regression guard now also pins the preflight self-check harness.
- Added a preflight self-check floor, pinned to the current known-good **35** site preflight self-checks,
  and pinned that floor from the central regression guard.
- Added guard coverage for ghost tests: any non-vendored, non-generated `*.test.*` / `*.spec.*` file
  outside the collected `src/**` and `functions/**` TypeScript Vitest patterns now fails
  `pnpm verify:guards`.
- Added a collected-test-file floor to the regression guard, pinned to the current known-good **65**
  Vitest files, so future config drift cannot silently drop whole test files while the suite stays green.
- Added a collected-test-case floor to the regression guard, pinned to the current known-good **395**
  Vitest cases from `vitest list --json`, so individual test deletions cannot hide behind a green run.
- Added a Rust test inventory guard, pinned to the current known-good **57** collected Rust tests from
  `cargo test -- --list`; `verify:rust` and the 3-OS Rust CI matrix now fail if Rust tests are silently
  deleted while `cargo test` remains green.
- The Rust guard also rejects `#[ignore]` test markers under `src-tauri/src`, so Rust coverage cannot be
  quietly disabled while the test command still exits successfully.
- Expanded the central regression guard to pin the load-bearing HTML security/rendering split: Safe HTML
  preview stays no-network, Interactive HTML keeps browser-parity remote resources, and the iframe remains
  opaque-origin sandboxed rather than relying on CSP as the app/OS boundary.
- Fixed a Browser QA/empty-state regression found during visual verification: the empty-state **New text**
  tile now calls `onNew()` explicitly instead of passing the React click event as the document format,
  so it reliably creates a TXT draft and mounts the CodeMirror editor.
- Added that empty-state New text regression to the named guard list, so the canonical guard fails if the
  test is deleted or renamed away.
- Fixed an image save/save-as registration race found during the full gate: image export callbacks now
  register in a layout effect, so Ctrl+S/Ctrl+Shift+S cannot observe a rendered image tab before its save
  handler exists.
- Pinned the image save-as race guard and the Settings/update-license manual release-page behavior in the
  central regression guard, so future green runs cannot silently lose those tests.
- Updated canonical docs and AGENTS memory so Mac release status is not treated as blocked by Windows/Azure
  signing; local signed/notarized Mac builds remain wired through `pnpm build:mac`.
- Removed stale README installer download/hash claims after verifying GitHub has no latest release asset yet;
  the site preflight now rejects unverified `releases/latest` download claims and hard-coded README installer
  hashes so local handoff evidence cannot drift from public release copy again.
- Removed stale public download-availability copy from site checkout/blog pages; the site preflight now
  rejects free-download, app-details-and-download, and checkout download-button claims unless an actual
  public release path is wired.
- Fixed checkout confirmation default copy so direct visits stay neutral until Stripe returns
  `redirect_status=succeeded`; the site preflight now rejects payment-success default copy on that page.
- Aligned waitlist CTAs that implied immediate app availability (app-get, trial, try-now, and download-ready
  wording) to current release-status/waitlist copy and added those exact phrase patterns to the public-claim
  preflight.
- Aligned the waitlist success message with Windows+Mac positioning and added a preflight guard against
  stale Windows-only waitlist-success copy.
- Aligned broad platform-availability blog copy to distinguish Mac runtime readiness from public rollout
  status, and added preflight guards for ambiguous platform-availability phrasing.
- Removed remaining public copy that implied immediate app availability via action-style CTAs, immediate
  platform-availability wording, and generic onboarding-as-availability wording; pinned those phrase
  classes in the site preflight so generated blog copy cannot reintroduce them silently.
- Aligned stale public/memory claims after the diagnostics rename and SellRight/RightApps clarification:
  README now says "no remote telemetry", `CLAUDE.md` no longer says SellRight/Cloudflare secrets are a
  remaining revenue blocker, and site preflight now scans `CLAUDE.md` plus rejects unqualified
  telemetry-zeroing copy that omits "remote".
- Aligned over-narrow outbound-network wording across README, features docs, and the privacy page: local
  file workflows stay offline, while update/license checks, web preview, external links, and remote
  content resources are documented as user-driven network paths; the site preflight now rejects drift back
  to the narrower claim.
- Fixed CodeRabbit follow-ups from the whole-repo audit: PNG test fixtures now emit complete PNGs with
  IHDR/IDAT/IEND chunks and CRCs, and Cloudflare rate limiting now trusts only `CF-Connecting-IP` instead
  of falling back to spoofable `X-Forwarded-For`.
- Applied Ponytail simplifications in the endpoint/test-helper layer: removed the extra document-deps
  module, kept native `Response.json` where possible, and left shared CORS helpers only where they carry
  endpoint behavior.
- Removed stale public Markdown copy that implied ViewRight has WYSIWYG Markdown editing. The Markdown
  page now states the actual behavior - source editing with a live rendered preview - and site preflight
  rejects the stale WYSIWYG claim shapes in page body or JSON-LD.
- Added focused diagnostics regression tests for legacy telemetry migration, the local diagnostics privacy
  toggle, legacy console aliases, idempotent install, and clearing current plus legacy logs.
- Added `pnpm verify:installer-evidence`, a local post-`build:exe` guard that compares `state.md`'s current
  installer path/hash/size/Authenticode evidence against the root `ViewRight_0.1.0_x64-setup.exe`.

Verification from this pass:

- `pnpm verify` clean: TypeScript, Vitest **425/425 (70 files)**, regression guards **26/26**, Vite build,
  site preflight **35** self-checks, Rust fmt/check/test/clippy with Rust tests **57/57**, and
  `pnpm audit --prod` clean.
- Focused sidebar diagnostics checks clean:
  `pnpm exec vitest run src/app/Sidebar.test.tsx src/app/App.test.tsx src/state/diagnostics.test.ts --no-file-parallelism --maxWorkers=1`
  (**64/64**).
- `pnpm exec vitest run src/state/diagnostics.test.ts --no-file-parallelism --maxWorkers=1` clean:
  **4/4**, covering migration from `vr.telemetry`, the diagnostics privacy toggle, legacy console aliases,
  and clearing current plus legacy logs.
- `pnpm verify:guards` clean after pinning the exact border-regression implementation constraints in the
  central guard.
- Focused close-X/Ponytail regression suite clean:
  `pnpm exec vitest run functions/_lib/rateLimit.test.ts functions/_lib/cors.test.ts functions/api/licenses/licenseEndpoints.test.ts functions/api/checkout/intent.test.ts src/documents/image/imageSave.test.ts src/documents/html/HtmlDocument.test.tsx src/documents/html/HtmlViewer.test.tsx src/app/Sidebar.test.tsx src/app/App.test.tsx --no-file-parallelism --maxWorkers=1`
  (**110/110**).
- `node scripts/qa-shot.mjs --help` and `node scripts/qa-functional.mjs --help` both resolve and execute
  the shared QA engine on Windows.
- `pnpm qa:shot -- --route '/?qa=1&doc=txt' --out '.cache\qa-shots\txt-wrapper-httpwait4.png' --width
  390 --height 844` clean twice against the same output path; produced a fresh real TXT editor screenshot
  with the QA route preserved.
- `pnpm qa:shot -- --route '/?qa=1&doc=txt' --out '.cache\qa-shots\txt-png-assert.png' --width
  640 --height 360` clean after adding PNG signature and exact-dimension validation; the screenshot was
  visually inspected and shows the border-free TXT surface.
- `pnpm qa:shot -- --route '/?qa=1&doc=txt' --out
  '.cache\qa-shots\txt-node-png-assert-default.png' --width 640 --height 360` clean through the default
  OS-assigned-port path after splitting browser capture into the bounded Node helper; the screenshot was
  visually inspected and shows the border-free TXT surface.
- `pnpm qa:shot -- --route '/?qa=1&doc=txt' --out
  '.cache\qa-shots\txt-browser-helper-selftested.png' --width 640 --height 360` clean after adding
  deterministic `qa-browser-shot` self-tests; the screenshot was visually inspected and shows the
  border-free TXT surface.
- `pnpm qa:shot -- --route '/?qa=1&doc=txt' --out
  '.cache\qa-shots\txt-browser-fallback-isolated.png' --width 640 --height 360` clean after adding
  multi-browser fallback and per-attempt browser profiles; the screenshot was visually inspected and shows
  the border-free TXT surface.
- `node scripts/qa-shot.mjs --bogus` and `node scripts/qa-shot.mjs --start 'pnpm dev'` fail loudly on
  Windows instead of silently running a different screenshot scenario.
- `node scripts/qa-shot.mjs --url http://127.0.0.1:<port>/?qa=1&doc=txt --out
  '.cache\qa-shots\txt-wrapper-urlmode.png' --width 390 --height 844` clean against an already-running
  Vite server; produced a fresh TXT editor screenshot.
- `pnpm qa:functional:browser` clean after the close-X rule update: MD/TXT/HTML/image QA routes all kept
  the rounded/clipped content plane; inactive collapsed-tab closes left the active document unchanged,
  hid the overhanging X after each close, and closing the active collapsed tab showed the empty state.
- `pnpm verify:installer-evidence` clean against the current root installer: SHA-256
  `1FE5F536842D0819EA25D468CCC182E71762704CCA55B3F763CDAD83131599BF`, size `7,932,723` bytes,
  Authenticode `NotSigned`.
- Focused App workflow checks clean after the image save registration fix:
  `pnpm exec vitest run src/app/App.test.tsx --no-file-parallelism --maxWorkers=1` (**28/28**) and the
  image save-as test in isolation.
- The Windows NSIS installer was rebuilt again after aligning Markdown Hybrid editable typography
  with the old rendered Markdown view: headings, paragraphs, blockquotes, lists, inline code, and
  link styling now share the rendered-view sizing/spacing instead of a separate ProseMirror look.
- Rebuilt once more after fixing Markdown Hybrid left-margin line selection: clicks in the padded
  document shell now route to the block selector instead of only focusing ProseMirror.
  Azure Trusted Signing signed the NSIS installer as
  `CN=Damned Ventures LLC`; hardening scan was clean.
- Current root installer: `D:\Claude\viewright\ViewRight_0.1.6_x64-setup.exe`, SHA-256
  `A27E81DB119FC0BA67E01C192E8FD25152769B8296DB65A2A9B5C157A3E025A9`, size `8,101,264` bytes,
  last written `2026-07-05 13:40`, Authenticode `Valid`.
- Public R2 installer upload verified byte-for-byte:
  `https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/windows/0.1.6/ViewRight_0.1.6_x64-setup.exe`.
- Public R2 DMG upload verified byte-for-byte:
  `https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/mac/0.1.6/ViewRight_0.1.6_universal.dmg`,
  SHA-256 `5bb9b06d58cd80887b58d6798e97580b8613a2527d1c8fe93a88174c21fa3f5d`, size `20,545,697` bytes, notarized + stapled.

## 2026-06-13 — canonical docs cleanup

The `docs/` folder was consolidated into a small canonical set:

- `docs/README.md`
- `docs/ARCHITECTURE.md`
- `docs/FEATURES.md`
- `docs/COMPETITORS.md`
- `docs/MARKET-PLACEMENT.md`
- `docs/MOAT-AND-DISRUPTION.md`
- `docs/GO-TO-MARKET.md`

Old audits, fable strategy docs, implementation plans, handovers, launch drafts, and QA evidence files were
removed from the live docs tree. Operational appendices remain for license server and signing/macOS
notarization. `docs/launch/assets/` remains because the README uses the hero image.
Historical references below may mention deleted docs; treat the canonical index above as the current source.

## 2026-06-12 — launch-prep text/code, updater, PDF/DOCX dogfood

Current working checkpoint after the tab-reorder docs sync: launch-prep changes added broad
Notepad-style text/code file support and app-side signed updater plumbing.

App changes:
- **Text/code opens as TXT.** Common Notepad-style and developer text files now route through the safe
  `txt` editor path instead of `unknown`: JSON/JSONC, XML, YAML, TOML, INI/config/env, logs, CSV/TSV,
  CSS/SCSS/Less, JS/TS/JSX/TSX, shell/PowerShell/batch, SQL, Python/Ruby/PHP/Java/C#/C/C++/Rust/Go/Swift,
  Dockerfile/Makefile, and related dotfiles. Binary Office/archive/media formats remain blocked.
- **Installer associations expanded.** The NSIS bundle now registers the text/code extension set as
  `ViewRight Text and Code Document`. Installed-app registry proof showed `.json`, `.ts`, `.ps1`, and
  `.log` mapped to that ProgID after silent install.
- **Real updater plumbing.** Added `@tauri-apps/plugin-updater`, `@tauri-apps/plugin-process`, Rust plugins,
  updater/process permissions, and `plugins.updater` config pointing at
  `https://viewright.cc/releases/latest.json`. About now attempts a signed in-app update
  (`check` -> `downloadAndInstall` -> `relaunch`) and falls back to the GitHub latest-release check if the
  updater manifest is unavailable. The updater public key is committed; the private key was generated
  outside the repo at `%APPDATA%\ViewRight\updater.key` and is required for signing update artifacts.

Dogfood evidence:
- `ViewRight_0.1.0_x64-setup.exe` rebuilt with updater signing environment
  (`TAURI_SIGNING_PRIVATE_KEY_PATH=%APPDATA%\ViewRight\updater.key`), SHA-256
  `DDFB18CEB196AE32DF60C4F615C997DC62A648BFF965302A15AD2F77D27FB04B`.
- Installed exe SHA-256:
  `ABDE5CBE750EC7530449F409D945FEECB1E9C17BC307A9FDE3541F0FD0BD4BE6`.
- Installed app opened disposable `.json`, `.ts`, `.ps1`, and `.log` fixtures as `txt`; SQLite
  `recent_files` and `session_tabs` recorded the format as `txt`.
- Explicit `.env` opens remain supported, but HTML relative-link grants reject `.env` and common dot-config
  files so a local HTML page cannot silently open neighboring secrets through the app.
- PDF dogfood covered the real scanned/rotated `real-pcr.pdf`, the real 26-page incorporation PDF, and a
  generated 130-page stress PDF derived from that real document. The stress file opened as PDF and stored
  view metadata. testfile.org direct downloads were attempted but returned 403 from this environment.
- Word COM verified the real CJK `real-wechat-docx-copy.docx` opens in Word with 1,232 chars, 1 table, and
  62 paragraphs. ViewRight opened the same file and showed both editable text and the existing extracted
  text fallback instead of blank content.
- Word-authored DOCX round-trip was proven: Word created a DOCX, ViewRight edited/saved a sentinel
  (`VR_SAVED_ROUNDTRIP_2026_06_12`), and Word reopened the saved file with the sentinel present.
- Disposable QA files and session rows were removed afterward; SQLite integrity check remained `ok`.

Verification:
- `pnpm exec vitest run src/documents/types.test.ts src/app/App.test.tsx src/settings/SettingsPanel.test.tsx`:
  **36/36**.
- `pnpm exec vitest run src/documents/types.test.ts src/documents/capabilities.test.ts src/settings/SettingsPanel.test.tsx`:
  **21/21**.
- `pnpm exec tsc --noEmit` clean.
- `pnpm exec vite build` clean.
- `cargo fmt --manifest-path src-tauri/Cargo.toml --all --check` clean after formatting.
- `cargo test --manifest-path src-tauri/Cargo.toml documents::tests`: **9/9**.
- `cargo check --manifest-path src-tauri/Cargo.toml` clean.
- `pnpm build:exe` clean with updater signing key path set.

## 2026-06-12 — full audit-remediation and mac DMG

Pulled latest `main` to `32240b1` (`docs(viewright): record final installer smoke`) and ran a full app
audit with extra attention on macOS readiness. At that 2026-06-12 checkpoint, the code audit found no
new macOS compile blocker and the mac build produced a `.app` and `.dmg`, but the artifact still needed
Developer ID signing/notarization before it could be treated as a public Mac release. Current Mac release
status is superseded by the 2026-06-18 notes above and the canonical signing docs.

Fixes landed in this pass:
- **Tab keep-alive correctness.** Open tabs now keep a stable `tabKey`, so image sibling paging no longer
  remounts the whole pane when `doc.path` changes. Inactive HTML panes ignore app-wide reload/source/select
  events, and inactive image panes ignore Delete/Backspace and Arrow sibling-paging shortcuts.
- **Format and broker naming cleanup.** Unknown extensions now classify as `unknown` instead of silently
  becoming `txt`; unknown formats do not expose edit/save-as/print shell actions. Recent-file grants were
  renamed from `open_known_file`/`openKnownFile` to `grant_known_file_token`/`grantKnownFileToken`.
- **Backend allowlist convergence.** Rust document MIME/openability checks now share
  `OPENABLE_EXTENSIONS`, `document_mime`, and `is_openable_format` instead of duplicating extension lists
  across binary streaming, HTML relative links, and dialogs.
- **State namespace migration.** Renderer-local storage moved from the old `rr.*` keys to `vr.*` keys with
  legacy migration/cleanup for drafts, file drafts, session tabs, sidebar state, and diagnostics. Console
  helpers are now `vrDiagnostics`, `vrDiagnosticsText`, and `vrClearDiagnostics`, with legacy
  `vrTelemetry`/`rr*` aliases preserved for compatibility.
- **Naming/dead-file cleanup.** Shared toolbar primitives moved out of `docx/ui` to
  `src/documents/toolbarPrimitives.tsx`; `eptheme` became `eigenpalTheme`; the root `newaudit.md`
  backlog moved to `docs/history/newaudit-2026-06.md`; dead `postcss.config.js` and
  `scripts/qa-smoke-actions.json` were removed; site font duplication was intended to gain a hash guard
  wired into `pnpm preflight:site` — **that gate does not exist in this tree** (no `preflight:site`
  script in `package.json`, no `site/preflight.mjs`; `site/` holds only `README.md`), so this was planned
  tooling, not a shipped guard.
- **Docs sync.** Handover, architecture, find/replace, dogfood, DOCX, diagnostics, site, and release docs
  now describe mounted-open-tab behavior, `vr.*` diagnostics, the moved historical backlog, installer
  dogfood evidence, and the current mac signing/notarization status.

Verification after fixes:
- `node ./node_modules/typescript/bin/tsc --noEmit` clean.
- `node ./node_modules/vitest/vitest.mjs run`: **287/287** across 57 files.
- `cargo fmt --manifest-path src-tauri/Cargo.toml --all --check` clean.
- `cargo check --manifest-path src-tauri/Cargo.toml` clean.
- `cargo test --manifest-path src-tauri/Cargo.toml`: **51/51**.
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` clean.
- `node ./node_modules/vite/bin/vite.js build` clean.
- `pnpm preflight:site` — **correction (2026-07-05): no such script exists** (`package.json` has no
  `preflight:site`; `site/` contains only `README.md`); the site font hash guard was never built.
- `pnpm build:mac` clean at this checkpoint (2026-06-12); superseded by 2026-06-21 build
  (11,275,128 bytes, notarization ID `4d5a9ed8-75f7-4268-8c1b-47ece79b6b05`).

Remaining release gates:
- Run current signed/notarized macOS release dogfood before distributing broadly; the Developer ID
  signing/notarization path itself is wired through `pnpm build:mac`.
- Continue real-file dogfood: broader PDF corpus/performance, DOCX fidelity/round-trip, installed image
  external-edit/save-as, and Explorer/Finder default-app behavior after user opt-in.

## 2026-06-12 — tab drag-reorder placement follow-up

Current pushed checkpoint: `cddc7f5` (`fix(viewright): support before and after tab drops`).

The tab reorder UX now treats the target tab's upper half as "drop before" and lower half as "drop after".
This fixes the installed-app case where the indicator appeared between the third and fourth tabs but the
drop landed in the wrong slot, and it restores the ability to drop at the fourth/end position. The active
tab's left accent is hidden while it is the drag source or drop target so the drop indicator is only the
horizontal top/bottom line.

Verification:
- `pnpm exec vitest run src/app/App.test.tsx src/app/Sidebar.test.tsx`: **35/35**.
- `pnpm exec tsc --noEmit` clean.
- `pnpm build:exe` clean.
- Silent install succeeded for `ViewRight_0.1.0_x64-setup.exe` (SHA-256
  `68B064087EDE9F606EE84538E9298A98140A1B30FB2E75884AA1D7818A71644B`).
- Installed-app WebView2 CDP dogfood confirmed: second tab dragged to the upper half of the fourth tab
  lands between third/fourth; second tab dragged to the lower half of the fourth lands at the end; the
  drop target had no active vertical accent during the indicator state.

## 2026-06-12 — native release-exe six-format dogfood

Current pushed checkpoint before this follow-up: `a761941` (`docs(viewright): record loopback browser
dogfood`). The worktree still contains pre-existing uncommitted `site/` redesign/font changes; this pass
did not touch or stage them.

Native release-exe dogfood found and fixed a real cold-open gap: `.txt` files launched from the native
process were rejected because the Rust document classifier only treated extensionless files as `txt`.
The backend now recognizes `.txt`/`.text`, captures pending cold-start file args before plugin setup, and
drains them through the broker. Frontend error display now normalizes structured Tauri errors instead of
showing `[object Object]`.

Evidence recorded in `docs/qa-evidence/2026-06-12-audit-remediation.md`:
- Rebuilt the frontend and release exe with `pnpm exec vite build` + `cargo build --release`.
- Cold-launched `src-tauri\target\release\viewright.exe` with a disposable `notes-copy.txt` fixture;
  before the fix it showed a modal error, after the fix it opened as an editable TXT document and
  persisted to `recent_files` and `session_tabs` as `txt`.
- Second-instance native launches added Markdown, HTML, PDF, PNG, and DOCX fixtures. SQLite showed all six
  disposable files in both `recent_files` and `session_tabs`, with PDF view metadata recorded; the app
  closed cleanly via `CloseMainWindow()`.
- Verification after the fix: `cargo fmt --all --check`, `cargo check`, `cargo test` **56/56**,
  `pnpm exec tsc --noEmit`, focused Vitest for App/HTML surfaces **37/37**, `pnpm exec vite build`, and
  `cargo build --release`.

Remaining release gate:
- Installed desktop dogfood is still required before public release claims: installer lifecycle, Explorer
  file associations, real PDF edge cases/performance, real DOCX fidelity/round-trip, image
  external-edit/save-as, and macOS CI/runtime behavior. Loopback Browser and release-exe dogfood now cover
  the mocked app shell, settings, HTML interactive/source surface, image toolbar polish, native startup
  args, and native recents/session persistence for txt/md/html/pdf/image/docx.

## 2026-06-12 — installed-app lifecycle dogfood

Current pushed checkpoint before this follow-up: `8b505bf` (`fix(viewright): open text files from native
launch`). Built a fresh NSIS installer from that tree with `pnpm build:exe`: repo-root artifact
`ViewRight_0.1.0_x64-setup.exe`, 6,610,640 bytes, SHA-256
`A997F9BFED80286125B7CAB0BF9541D5D520DA3CF2C0E5D7EA03E081CCAC1F24`.

Installed-app evidence recorded in `docs/qa-evidence/2026-06-12-audit-remediation.md`:
- Silent install exited 0 and replaced the old installed binary with
  `%LOCALAPPDATA%\ViewRight\viewright.exe` (9,486,336 bytes, SHA-256
  `D6C5116187AEBE8D28E763EBFE5E6FBAAC2D959F5F52704D80D0B5A95F0CCEE0`).
- Start Menu shortcut was created at `%APPDATA%\Microsoft\Windows\Start Menu\Programs\ViewRight.lnk`;
  launching it opened the installed app and closing via `CloseMainWindow()` exited cleanly.
- Installed executable accepted disposable txt/md/html/pdf/png/docx fixtures. A rapid six-file handoff
  persisted five immediately; Markdown persisted when retried in isolation, so the format path is good but
  rapid second-instance timing remains worth watching. Screenshots captured under
  `.cache/dogfood/installer-2026-06-12/`.
- Silent uninstall exited 0 and removed the executable, Start shortcut, and uninstall registry entry;
  silent reinstall exited 0 and restored all three; a post-reinstall Start shortcut launch/close was clean.
- ViewRight ProgIDs and open commands were registered for text/markdown/html/pdf/image/docx. Windows
  `UserChoice` still preserved existing default apps for common extensions, so Explorer double-click is
  not ViewRight unless the user chooses ViewRight as the default/Open With handler.
- The app profile database was backed up before fixture smoke and restored afterward.

Remaining release gate:
- Real PDF side-by-side fidelity/performance, real DOCX round-trip fidelity, image external-edit/save-as,
  macOS CI/runtime behavior, and subjective release-readiness/product feel remain. Explorer double-click
  as default app is blocked by Windows `UserChoice` until the user selects ViewRight; Open With registration
  is present.

## 2026-06-12 — real-corpus PDF/image/DOCX dogfood

Follow-up from installed checkpoint `2e3a0d1`. Copied local real files into
`.cache/dogfood/installer-2026-06-12/real-corpus/` before opening them in the installed app:
- `real-pcr.pdf` (345,231 bytes) opened and rendered as a 2-page scanned PDF; screenshot:
  `.cache/dogfood/installer-2026-06-12/real-pcr-pdf.png`.
- `real-scan-page.jpg` (222,369 bytes) opened in the image viewer with fit/100%/zoom controls visible;
  screenshot: `.cache/dogfood/installer-2026-06-12/real-scan-image.png`.
- `real-wechat-docx-copy.docx` (14,107 bytes) opened the DOCX editor shell but rendered a blank page.
  The source DOCX contains 70 `w:t` text runs (`装箱单（Packing List）`, seller/company/address fields,
  etc.), normal paragraphs/tables, black text, and no obvious altChunk/drawing-only body. Screenshots:
  `.cache/dogfood/installer-2026-06-12/real-corpus-docx-active.png` and
  `.cache/dogfood/installer-2026-06-12/real-corpus-docx-after-pagedown.png`.

Release blocker newly proven:
- **DOCX real-file fidelity is not release-ready.** Synthetic/minimal DOCX opens, but at least one real
  DOCX with extractable text renders blank in the installed app. Treat this as a P0 for public release:
  either fix the DOCX engine/render path or ship an explicit fallback/read-only text extraction path
  instead of a blank editor.

Still not fully proven:
- DOCX round-trip against Word/LibreOffice/default handler, image external-edit/save-as, PDF side-by-side
  comparison against another reader, macOS runtime, and subjective release-readiness.

## 2026-06-12 — DOCX blank-render fallback mitigation

Follow-up from real-corpus blocker checkpoint `dc0794d`. Diagnosed the failing
`real-wechat-docx-copy.docx` through the vendored DOCX pipeline: package parsing, ProseMirror conversion,
and flow-block conversion all contain the expected Chinese/English text, so the failure is in the
editable renderer/paint path rather than DOCX extraction.

Implemented a guarded read-only fallback in `src/documents/docx/DocxPane.tsx`: when ViewRight has parsed
DOCX text but the rendered page is blank, or when a CJK document hits the known blank-render risk, the
app keeps the DOCX editor mounted and overlays extracted text instead of showing an apparently empty
document. The fallback logic lives in `src/documents/docx/docxFallback.ts` with focused tests in
`src/documents/docx/DocxPane.test.tsx`.

Verification:
- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run src/documents/docx/DocxPane.test.tsx src/documents/docx/docxFind.test.ts src/documents/docx/vendor-upgrade-guard.test.ts`
- `pnpm exec vitest run` (276/276 across 57 files)
- `pnpm exec vite build`
- `cargo build --release`
- Release-exe dogfood on the same failing real DOCX copy showed the extracted-text overlay; screenshot:
  `.cache/dogfood/installer-2026-06-12/real-docx-cjk-fallback.png`.

Remaining DOCX caveat:
- This mitigates the P0 "real DOCX looks empty" failure, but it is not a WYSIWYG render fix and does not
  prove DOCX edit/save round-trip fidelity against Word or LibreOffice.

## 2026-06-12 — PDF intrinsic rotation and image save coverage

Follow-up from checkpoint `a33dd19`. The real scanned PDF side-by-side pass compared
`.cache/dogfood/installer-2026-06-12/real-corpus/real-pcr.pdf` against Adobe Acrobat. Acrobat rendered
the hospital header upright; ViewRight's earlier screenshot showed the page upside-down. `pypdf`
confirmed both pages have `/Rotate 180`, and the bug was in ViewRight's renderer: passing
`rotation: 0` to `page.getViewport()` overrode pdf.js' intrinsic page rotation instead of adding the
user's rotation on top of it.

Fixed PDF rendering and thumbnails to use `viewportRotation(page.rotate, userRotation)`. Added
regressions in `src/documents/pdf/pdfShared.test.ts` and `src/documents/pdf/PdfViewer.test.tsx` so a
fresh `/Rotate 180` PDF renders with rotation 180, while ViewRight's rotate controls remain additive.

Also hardened image workflow coverage in `src/app/App.test.tsx`: image Save As now has shell-level
coverage for binary export, active-tab replacement, and broker grant release; dirty image Save writes
in place through `writeDocumentBytes`; the `paint` action routes through `editImageExternal`.

Evidence:
- Adobe comparison screenshot: `.cache/dogfood/installer-2026-06-12/real-pcr-adobe.png`.
- Earlier upside-down ViewRight screenshot: `.cache/dogfood/installer-2026-06-12/real-pcr-pdf.png`.
- `pypdf` reported page rotations: page 1 = 180, page 2 = 180.
- `pnpm exec vitest run src/documents/pdf/pdfShared.test.ts src/documents/pdf/PdfViewer.test.tsx`
- `pnpm exec vitest run src/app/App.test.tsx`
- `pnpm exec tsc --noEmit`
- `pnpm exec vite build`
- `cargo build --release`

Remaining caveat:
- PDF side-by-side is no longer blank for scanned/JBIG2/JPEG2000 and now preserves intrinsic rotation,
  but long text PDFs, mixed orientation, search alignment, and scroll-feel comparisons still need broader
  corpus dogfood before a public release claim.

## 2026-06-12 — final Windows installer build after audit remediation

Built the final requested Windows installer from pushed checkpoint `7a18368` with `pnpm build:exe`.
Artifact copied to repo root:
- `D:\Claude\viewright\ViewRight_0.1.0_x64-setup.exe`
- Size: 6,610,769 bytes
- SHA-256: `A9E7582412BE9687BCFBEC0C690C40D8542C4DDD8503D3E6A70BD5F2697D1BC2`

Final installed-artifact smoke after docs checkpoint `28f37b3`:
- Silent install `/S` exited 0.
- Installed binary: `%LOCALAPPDATA%\ViewRight\viewright.exe`, 9,487,360 bytes, SHA-256
  `347B844B0AEC86A52C0E3A7A53E557A193C87221714CA8A585DB3458E866AD3B`.
- Installed exe launched and closed cleanly via `CloseMainWindow()`.
- `%APPDATA%\ViewRight` was backed up before launch smoke and restored afterward.
- Evidence log: `.cache/dogfood/final-installer-20260612-045908/final-installer-smoke.txt`.

Pre-build verification from this checkpoint:
- `pnpm exec tsc --noEmit`
- `pnpm exec vitest run` (282/282 across 57 files)
- `pnpm exec vite build`
- `cargo check`
- `cargo test` (56/56)
- `cargo build --release`

## 2026-06-12 — loopback browser dogfood follow-up

Current pushed checkpoint before this follow-up: `02d8c54` (`fix(viewright): use native macOS menu
items`). The worktree still contains pre-existing uncommitted `site/` redesign/font changes; this pass
did not touch or stage them.

Added runtime evidence to `docs/qa-evidence/2026-06-12-audit-remediation.md` using Vite on
`http://127.0.0.1:5188/?qa=1` and the Codex in-app Browser:
- Markdown QA doc opened; `Ctrl+F` opened the shared FindBar; searching `ViewRight` produced `1 / 1`
  with next/previous enabled.
- Settings dialog opened; Privacy session-restore controls toggled off and back on; Theme showed the
  locked `#0066F1` primary accent.
- HTML QA doc opened in Interactive mode; scripts toggle, navigation/reload, viewport controls, iframe,
  and source drawer were present; source drawer exposed the HTML source while the iframe remained mounted.
- Image QA doc opened; structured image toolbar controls were present (fit, 100%, zoom +/-, percent
  presets, crop/adjust/text/size, rotate/flip/reset) and zoom interaction kept the toolbar stable.
- In-app Browser console reported no warnings/errors after the run.

## 2026-06-12 — audit P0/P1/P2 remediation pass

Pulled latest `main` to `dccefc9` (`fix(viewright): make macOS menu bar actually compile`) and ran a
whole-app audit pass. Verification from this tree: `pnpm exec tsc --noEmit` clean, `pnpm exec vitest
run` **272/272 (56 files)**, `pnpm exec vite build` clean, `cargo check` clean, `cargo test` **54/54**,
`cargo fmt --all --check` clean, `cargo clippy -- -D warnings` clean. **Correction (2026-07-05):**
`pnpm run preflight:site` as logged here does not correspond to a real script — `package.json` has no
`preflight:site` entry and `site/` holds only `README.md`; this entry should have read as a planned check.

Fixed:
- **Broker grant cleanup for Save As tab replacement.** Text, DOCX, and image Save As replace the active
  tab with the newly saved path; the old file-backed path is now released via `revokePath` (unless it is
  the same path, untitled, or a virtual web tab). This keeps the broker authorization set aligned with
  the tab model after replacement. Added App-shell regressions: existing-file Save As revokes the old
  grant; untitled first-save does not revoke a fake path.
- **Docs synced to current find behavior.** `docs/FIND_REPLACE_PLAN.md` now records the shipped
  cross-document search scope across mounted/warm tabs instead of listing it as out-of-scope.
- **Cold-start docs synced.** `docs/HANDOVER.md`, `docs/VIEWRIGHT_DEEP_DIVE_HANDOVER.md`, and
  `docs/viewright-v1-finished.md` now point at the current verified tip and verification counts, and no
  longer list the old PDF `window.prompt` password gap.
- **Keep-alive wording corrected.** `docs/TAB_LIFECYCLE_ARCHITECTURE.md`, `App.tsx`, and
  `HtmlDocument.tsx` now consistently describe the `visibility:hidden` inactive-pane invariant.
- **Fresh Windows installer built from the remediated tree.** `pnpm build:exe` succeeded and copied
  `ViewRight_0.1.0_x64-setup.exe` to the repo root (6,608,838 bytes, SHA-256
  `9AD9207E3EDDFDCD6B482DEE57889A3B7E175143B5A97BD6191FDE09A52E2864`). Automated evidence recorded in
  `docs/qa-evidence/2026-06-12-audit-remediation.md`.

Accepted / still intentional:
- **Image sibling paging grants.** Same-folder image paging pre-grants sibling image paths so the user can
  page forward and backward without repeated dialogs. Do not revoke the previous image on each sibling
  replacement; doing so breaks back-navigation. Revoke/cleanup remains bounded by tab/session teardown
  and is a documented trade-off, not an immediate P0.

Remaining release gate:
- Installed/native desktop dogfood is still required before public release claims: installer lifecycle,
  file associations, real PDF edge cases/performance, real DOCX fidelity, image external-edit/save-as,
  and macOS CI/runtime behavior. Loopback Browser dogfood now covers the mocked app shell, settings,
  HTML interactive/source surface, and image toolbar polish, but not those native/file-backed paths.

## 2026-06-08 — comprehensive-audit remediation (committed AND pushed per fix)

Triaged a 5-lens audit; fixed the real issues, **rejected the findings that contradict intentional
design or misread the code**. Each fix is its own commit on `origin/main`. Verification now: `pnpm
vitest run` **246/246 (53 files)**, `cargo test` **48/48**, `tsc` clean, `cargo clippy -D warnings` clean.

**Rejected (intentional / misread — do NOT "fix"):**
- **Main-webview CSP `http:`/`https:`** (audit's #1 HIGH): intentional browser-parity — a sandboxed
  `srcdoc` iframe INHERITS the embedder CSP, so restricting it re-breaks CDN interactive previews
  (regression `e6fbbe4`, guarded by `tauriCsp.test.ts` + `HTML_SECURITY_INVARIANTS.md`).
- **PathBroker stream-token TOCTOU** (1.4): misread — `grant_stream_token` holds the `allowed` lock
  across the token insert, and `revoke_path` deletes the path's tokens. Not a bug.
- **No App-root error boundary** (4.5): stale — `main.tsx` already wraps `<App/>` in `<ErrorBoundary>`.
- **Add Playwright/Puppeteer E2E** (#23): conflicts with the CLAUDE.md QA contract (the `/qa` CDP
  harness is the sanctioned path). The only real sliver — no runtime test in CI — is addressed by the
  new lifecycle-hook tests, not a heavy browser driver.
- **Biome lint/format CI gates** (#6): the repo deliberately keeps Biome formatting opt-in; `src/`
  alone has 289 lint + 130 format violations. Gating would break CI or force a 130-file reformat. Same
  "intentional decision" category as the CSP. (`cargo audit`/`pnpm audit` already run informational —
  vendored `file:` overrides blind them, so failing on upstream advisories is wrong.)

**Fixed (real):**
- **Atomic text saves** (`bbdf23a`): `documents::write` now uses `write_binary_with_backup` (temp→fsync→
  rename + `.bak`) instead of a bare `fs::write` — a crash mid-save can't truncate the file.
- **Mutex-poison recovery** (`bbdf23a`): `persistence::Db::conn()` recovers a poisoned lock; 8 sites.
- **Atomic `toggle_pin`** (`bbdf23a`): one lock across check+write (was a TOCTOU double-INSERT risk).
- **Stream-token dedupe** (`bbdf23a`): drop prior tokens for a path on re-grant (was leaking until close).
- **`dib_to_bmp` offset guard** (`bbdf23a`): reject a DIB whose pixel offset lands past EOF.
- **Clippy gating** (`757338d`): CI now runs `cargo clippy -- -D warnings`.
- **`Sidebar.copyText`** (`16ed1bb`): catch clipboard rejection + toast feedback (was an unhandled rejection).
- **Accessibility** (`a75c3e4`): shared `ModalShell` (role="dialog", aria-modal, focus trap + restore,
  Escape, `max-w-[calc(100vw-2rem)]`) for all 8 confirm/prompt dialogs; `useFocusTrap` gained an
  `autoFocus` opt; LinkDialog labels associated (htmlFor/id); PdfPasswordPrompt input aria-label; menu
  roles on docx `Dropdown`/`Item` + sidebar `Popover`/`PopItem`; SettingsPanel responsive max-width.
- **Lifecycle-hook tests** (`7ae0ce1`): `useDocumentTabs` (ref mirrors vs 150ms debounce) + `useHtmlSession`
  (sub-page dirty/discard) — the data-loss surfaces the audit named; `useDocuments` save/close/dirty
  already covered via `App.test`.
- **Docs**: this block + test/clippy counts synced across CLAUDE.md / AGENTS.md / HANDOVER.md.

## 2026-06-07 — sidebar "Close all" + rich clipboard paste + empty-state redesign (installer rebuilt)

Three dogfood asks, all on `main` (installer `ViewRight_0.1.0_x64-setup.exe` rebuilt from this tree):

- **"Close all" in the sidebar right-click menu.** `useDocuments.closeAll` closes every clean tab immediately and routes the first dirty one through the existing unsaved-guard (`requestClose`) — resolve it, Close all again clears the next. No silent data loss, no stacked dialogs. Threaded `App → Sidebar (Props.onCloseAll) → DocumentMenu`; new `<MenuItem>Close all</MenuItem>` after "Close".
- **Clipboard paste now handles text + image, not just files.** The Rust command `open_paths_from_clipboard` (CF_HDROP only) was replaced by **`read_clipboard_content`** returning a tagged `ClipboardContent` enum: **files** (CF_HDROP → granted paths, win first), **image** (CF_DIB → `dib_to_bmp()` prepends a 14-byte BITMAPFILEHEADER → granted temp `.bmp` in `%TEMP%/viewright-clipboard/` → opened as an image; `.bmp` is already supported so no image-encoding crate), then **text** (CF_UNICODETEXT → new untitled draft via `duplicateAsDraft(text, "Pasted from clipboard")`). `dib_to_bmp` computes `bfOffBits` past the info header + BI_BITFIELDS masks + palette; 2 new unit tests (valid header math for 24/8/32-bit; rejects short/legacy BITMAPCOREHEADER). Cargo gained the `Win32_System_Memory` feature (GlobalLock/Size/Unlock). Bridge: `readClipboardContent()` + `ClipboardContent` type; `App.openFromClipboard` switches on `kind`; Ctrl+Shift+V unchanged.
- **Empty-state redesign.** `chrome.tsx` `EmptyState` gained a `DocStackMark` SVG hero (offset document cards + accent sheet), four icon **tiles** (Open file = primary, New text, Open URL, From clipboard) each with an inline SVG glyph + keyboard hint, and a row of format chips (md/txt/pdf/html/docx/images) above the drag hint. All inline SVG (offline), existing tokens (`copper` = VR blue `#244a73`, `paper`, `line`, `muted`), accessible labels/titles preserved.
- **Gated:** `tsc --noEmit` clean · `cargo fmt --all --check` clean · `cargo clippy` 0 warnings · `cargo test` 47/47 (incl. 2 new `dib_to_bmp`) · `vitest` Sidebar 6/6. Installer rebuilt.

### Follow-ups (same day, after dogfood feedback)
- **"Close all" only closed one tab — fixed (stale-closure bug).** `doClose` did `setOpenDocs(remaining)` from a captured `openDocs` snapshot; called in a loop, every iteration computed "all-except-this" from the *same* snapshot and the last `setState` won → one tab closed. Extracted a shared `teardownDoc(path, doc)` (drafts/grants/docx-image-html session cleanup, no tab-list mutation) reused by both `doClose` and a rewritten `closeAll` that removes every closeable tab in **one functional `setOpenDocs((prev) => prev.filter(...))`**. A tab "needs prompting" only if `isDirty && format !== "txt"` (txt persists to localStorage + closes silently like single-close; web/pdf never dirty); prompting tabs stay open and the first raises its unsaved dialog. New App-shell regression test (`App.test.tsx`: 3 untitled tabs → Close all → empty state, no rows left).
- **Ctrl+V now opens clipboard content (not just Ctrl+Shift+V).** `useGlobalShortcuts` plain Ctrl/Cmd+V → `openFromClipboard` when **not** in a text field (editors keep their own paste); guarded by `isTypingTarget`. So on a viewer / the empty state, Ctrl+V opens text (→ new draft), image (→ temp `.bmp`), or files. New shortcut test mirrors the Shift+V one.
- **"From clipboard" added to the sidebar `+` menu** (`NewOpenMenu`) alongside New text / Open file / Open URL; threaded `App → Sidebar.onOpenClipboard`.
- **Image-into-md — paste-to-embed shipped (self-contained, Adrian's pick).** Pasting an image into the md/html **source editor** now embeds it as a base64 **data URI** — `![](data:image/…;base64,…)` for Markdown, `<img src="data:…">` for HTML — so the document carries its own pixels (no external file, no broken links). Implemented as a CodeMirror `EditorView.domEventHandlers({ paste })` in `TxtEditor.tsx` (`imagePasteExtension(language)` + exported `buildImageEmbed`): the clipboard image rides in on the DOM paste event (WebView2 exposes it as a file item) → `FileReader.readAsDataURL` → inserted at the caret; a non-image paste falls through to normal text paste; plain-text source is skipped. Renders unchanged — md preview is React `<img src={node.url}>`, and both HTML CSPs already allow `img-src data:`. The "img" toolbar button still inserts `![alt](url)` by URL via `LinkDialog` (kept). New `buildImageEmbed` unit tests. (Note: this is the in-editor paste path; the global Ctrl+V "open clipboard as a tab" only fires *outside* a text field, so the two don't collide.)
- **Gated:** `tsc` clean · `vitest` Sidebar 6/6, shortcuts 13/13, chrome 2/2, App-shell (incl. new Close-all + Ctrl+V tests), txt toolbar (incl. new `buildImageEmbed`). Installer rebuilt.

### Second dogfood round (same day — now committing AND pushing per fix for an audit trail)
The 12:33 installer build failed twice on a **corrupted Rust incremental cache** (killing earlier builds mid-`cargo` left metadata-only `.rmeta` stubs → "can't find crate `std`/`tauri`", "cannot find macro `vec`/`format`"). Fixed with `cargo clean` + full rebuild (15:38, `BUILD_EXIT=0`). Lesson: the background `cmd | tail; echo` masked the real exit; builds now log to `.cache/build.log` and check `BUILD_EXIT=`. From here, each fix is its own commit AND pushed to `origin/main`.
- **Plain-txt spell/wrap moved into the Edit menu (`a55e6b5`).** Removed the second toolbar row (`PlainTextToolbar`); both toggles are now checkable items in the app **Edit** menu (shown when there's no View menu — i.e. plain txt; md/html keep word-wrap in View + spell in the source toolbar). Replaced the obsolete "toggle spellcheck from the source toolbar" test.
- **HTML links: open in a new tab on Ctrl/middle-click (`5325855`).** Interactive disk preview (bridge `auxclick`/Ctrl-click → `linkType {newTab:true}`), safe HTML (parent `auxclick`), and the URL preview (Rust `route_new_windows_to_tabs` now opens **external** new-windows in the browser, loopback → VR tab). `useHtmlNavigation.handleHref(href, newTab)`: a local file (even `.html`) opens as its own document tab instead of navigating in place. New nav test.
- **Native context menu: dead "Open link in new window" → working "Open link in new tab" (`743874c`).** `context_menu.rs` removes the engine's `openLinkInNewWindow`/`openLinkInNewTab`/`openLinkInNewBackgroundTab` and, on a link right-click, grafts "Open link in new tab" (loopback `LinkUri` → VR tab, external → browser; srcdoc uses the bridge-captured raw href via `viewright:context-open-link-tab` → `bridge.onContextOpenLinkTab`).
- **Image + text clipboard paste confirmed working in the build** (Adrian).
- **Gated (this round):** `tsc` clean · `cargo check` clean · `vitest` txt editor 16/16, useHtmlNavigation 4/4, html 66/66. Installer rebuild pending at end of round.

Current checkpoint: latest `main`; **always verify the working tip with `git log -1 --oneline`** (doc-sync commits land after code, so a hash here is a milestone not the tip). Last *code* checkpoint = `bb96ec4` (image folder paging + HTML scripts toggle in the action bar + /audit fixes), with a follow-up dead-code/doc-drift cleanup committed on top. Source/workflow changes are committed (not pushed); local build outputs, `site/blog/` (parallel agent), and `.gstack/` appear as untracked.
Prior historical checkpoints: `bfe516c` (settings interaction states), `42e28c3` (Windows shell icon refresh), `0ed3b3d` (`pnpm build:exe` packaging).

## 2026-06-06 — interactive HTML: browser-parity CSP + native inspect menu (pushed through `10e123c`)

Dogfooding the HTML preview as a dev tool. Decisions (all on `main`, installer rebuilt):

- **Browser-parity CSP (the headline).** The interactive `srcdoc` preview now loads remote CDN scripts/fonts/network like a browser tab, so CDN-driven pages (GSAP/ScrollTrigger/Lenis, three.js — coderight, mailright) animate. Two layers had to change because a sandboxed `srcdoc` iframe **inherits the embedder (app) CSP** and intersects it with its own meta CSP: (1) interactive meta CSP in `htmlInteractive.ts` (`script-src 'unsafe-inline' blob: http: https:`, `connect-src http: https:`, `media-src …`) + stop stripping remote `<script src>`; (2) the **Tauri app CSP** (`tauri.conf.json` `csp`/`devCsp`) `script-src`+`connect-src` now allow `http:`/`https:`. **The release build exposed this** — dev didn't enforce the inherited CSP, so CDN was silently blocked only in packaged builds (`e6fbbe4`). Security wall is unchanged: the opaque-origin sandbox (`allow-scripts`, never `allow-same-origin`). Rationale + guard locked in `docs/HTML_SECURITY_INVARIANTS.md` + `tauriCsp.test.ts` (fails loud if re-locked). `274daeb`.
- **Native context menu for interactive preview.** Right-click no longer shows VR's custom menu; it lets WebView2's **native** menu show (engine "Inspect element" = element-accurate on the opaque-origin iframe) with a **"View source"** item grafted via `ContextMenuRequested` (`src-tauri/src/context_menu.rs`), scoped to `about:srcdoc`. Empty "More tools" submenu dropped (for `about:srcdoc` + loopback URL previews). Safe mode keeps VR's custom menu. `717df3f`.
- **Dead-ends recorded:** the app-driven CDP "arm the picker" spike (`Overlay.setInspectMode`) was **reverted** — janky on real test (inspected the app shell, sticky picker) (`92d5878`); a Shift+right-click→native gate was an interim, superseded by the native menu above (`3f650c7`).
- **URL preview (`LivePreviewPane`):** "browser" button → **"devtools"** (opens DevTools); More-tools tidy applies here too; no View-source graft (served page, not VR-editable).
- **Also:** View source / Inspect robustness + preview scroll-back + chrome spacing; 5 clippy nits cleared; `Inspect` menu label note — WebView2 default items have no label setter, so the engine's "Inspect" can't be renamed. `c0c78f0`.
- **Gated throughout:** `tsc` clean · `cargo fmt`/`0 clippy`/`cargo test` · `vitest` (interactive/CSP/HtmlDocument/LivePreview) green. Installer `ViewRight_0.1.0_x64-setup.exe` rebuilt from this tree.

## 2026-06-05 — image folder paging (Windows-Photos style)

Scroll/arrow through the other images in a folder without re-opening each file.

- **Rust.** New `list_sibling_images(path)` command (`commands/document_io.rs`): requires the input image to already be authorized (scopes it to a folder the user chose), reads the parent dir, filters to `format_of == "image"`, **natural-sorts** (`natural_cmp` — `img2` before `img10`, case-insensitive; 4 unit tests), grants each sibling so it can be read without a fresh OS grant, and returns the list (current image included, so the UI finds its index by path match). Registered in `lib.rs`.
- **Navigation is in-place.** `useDocuments.openImageSibling(current, target)` REPLACES the current image tab's doc (same tab slot, no pile-up — scrolling a 200-image folder never spawns 200 tabs). Guards: a current image with **unsaved edits** opens the neighbour as its own tab instead (never discards edits); a neighbour already open elsewhere just activates it.
- **Gestures (`ImageViewer`/`ImageViewerStage`).** Horizontal trackpad swipe or Shift+wheel pages (accumulator + cooldown so one flick = one image); Left/Right arrows page when the image fits (a zoomed image keeps arrows for panning); hover-revealed prev/next chevrons (disabled/dimmed at folder ends) + a `n / total` counter. All paging is suppressed when zoomed past fit, in crop/text tools, or focused in an input.
- **Threading.** `bridge.listSiblingImages` → `ImageViewer.onOpenSibling` ← `DocumentRouter.onOpenImageSibling` ← `App` ← `useDocuments.openImageSibling`. Returns `[]` outside Tauri (no chevrons in browser QA).
- **Gated:** `tsc --noEmit` clean · `cargo fmt --all --check` clean · `cargo test` document_io 4/4 (natural sort) · `pnpm vitest run` 223/223 (50 files). Fresh installer built (Rust changed → full recompile + dist re-embed).

### Follow-ups (same day, after dogfood feedback)
- **Seamless paging (was jarring "load + resize").** Root cause: the image viewer was keyed by file path → paging **remounted** it (viewport re-measured from 0, image re-decoded → blank → snap-to-fit). Fix: `DocumentRouter` now keys the image viewer by its **folder** (`imageInstanceKey`), so same-folder paging keeps one mounted instance; and `ImageViewer` **decodes the next image off-screen** (`new Image()` + `.decode()`) and only swaps it in once ready, resetting per-image edit/view state in the same beat — so the current image stays put until the replacement paints, no blank/resize. Cross-folder images still remount.
- **HTML scripts toggle moved to the action bar (md-style).** Per request, the `scripts ON/OFF` control left the URL chrome and now lives in the top action bar as a label + sliding knob, styled like md's preview/source switch — **ON = red (Interactive), OFF = green (Safe)**; the red/green knob carries state (no redundant ON/OFF word). New `ScriptsSwitch` in `DocActionBar` (its `interactive = view !== "preview"` mirrors HtmlDocument's `mode` exactly); removed the chrome button + `interactive`/`onToggleScripts` props from `HtmlNavChrome`/`HtmlDocument`; dropped the now-unused `onChangeView` thread through `DocumentRouter` (HtmlDocument only reads `view` now). **Source button stays far-right in the URL chrome** (unchanged); device-frame icons kept.

### `/audit` remediation (same day)
Ran the 7-auditor `/audit` over the changed surfaces. No high-severity bugs; refactors confirmed sound (folder-keying safe — image viewer registers no search provider and resets per-image state internally; `onChangeView` cleanly single-sourced; arg/prop contracts aligned end-to-end). Fixed:
- **Security (the one real code gap):** `list_sibling_images` now post-canonicalizes each sibling and drops any whose real path escapes the folder (symlink containment), mirroring `html_assets::resolve_contained_asset`; also switched to the shared `authorize_existing_for_read` and dedups symlink↔target collisions.
- **Stale comments** my changes invalidated: `DocActionBar` ViewSwitch ("lives in the nav chrome" → now ScriptsSwitch here) and `DocumentRouter` keying block (now documents the image folder-key exception + a "don't revert to doc.path" warning).
- **`onSibling`→`onPageSibling`** (stage prop takes a delta — disambiguated from `onOpenSibling` which takes paths); `bridge.listSiblingImages` silent-catch now documented.
- Docs synced: `HANDOVER.md` per-format line (paging + ScriptsSwitch), this block.
- **Accepted trade-off (documented, not fixed):** sibling grants aren't revoked until the tab closes (only the current path is) — bounded to user-opened, image-typed files; the broker `allowed` set is uncapped. Low blast-radius per the security auditor.
- **Deleted (stale external-tool cruft):** `.commandcode/` (7 CommandCode review docs referencing removed code, no live refs) + the two `COMMANDCODE_FEATURE_GAP_PLAN.md.{input.md,verdict.json}` review sidecars. Kept the substantive `COMMANDCODE_FEATURE_GAP_PLAN.md` plan and `newaudit.md` (completed backlog, still referenced by HANDOVER).
- **`PreviewMessage` de-duplicated** + `interactiveCsp.test.ts` → `tauriCsp.test.ts` (committed `bb96ec4`).

### Full-repo `/audit` + cleanup (same day)
Re-ran `/audit` across the WHOLE repo (7 specialists, ~200 files), not just the diff. Key outcome: **the scariest findings were false positives, verified and dismissed** —
- 8 "broken Tauri commands" (camelCase↔snake_case) — **false**: Tauri v2 auto-converts camelCase→snake_case by default and no command uses `rename_all`; pinning/recents/view-state/DOCX-save all work. ([Tauri docs](https://v2.tauri.app/develop/calling-rust/))
- `list_sibling_images` `dedup()` "broken on symlinks" — **false**: canonicalize runs before the sort, so symlink+target collapse to one path and dedup correctly.
- `nodeStream.ts` "dead" — **false**: it's a Vite alias shim. `dialog` capability "missing" — **false**: dialogs are custom Rust commands, not the JS plugin.

Real findings fixed this batch (all TS-only, gated by tsc + 223 vitest):
- **Dead code:** deleted unused `formatColor` (types.ts); unified the duplicated `previewBootHtml` into `htmlInline.ts` (was copy-pasted in HtmlDocument + HtmlViewer); removed dead `ViewMode` members `split`/`edit` and dead `SearchProvider.kind` `"txt"` — added `normalizeViewMode()` at the bridge read boundary so legacy persisted `split`/`edit` coerce to `source`/`preview`; removed the spurious `edits` dep from `titleFor` (reads `editsRef.current`; Sidebar isn't memoized so live untitled titles still update via the parent re-render).
- **Doc drift:** checkpoint hash `59240b5`→`bb96ec4` + test count 222→**223** across CLAUDE.md/AGENTS.md/state.md/HANDOVER.md; Known Product Gaps PDF items marked built; `docs/DOCX_UI_REBUILD_PLAN.md` + `docs/viewright-v1-finished.md` got SUPERSEDED/staleness banners.
- **Deferred with cause (no-regression):** `ChromeButton` dedup (the two diverge in styling — merging shifts the live-preview buttons' look, an unrequested visual change); `record_recent`/`toggle_pin` dead `_format` param (IPC-signature change not battle-testable headlessly); `inspectActive` removal (it's a *tested* Safe-mode inspect capability, not pure slop). Larger architecture items (useDocuments god-hook split, per-image view-state accumulation, `keyFor` helper, LivePreview render-time URL re-validation) noted for a dedicated pass.

### DevTools / F12 — browser-parity inspect (phase 1)
Decision: bring HTML/localhost preview inspection to **browser parity** by unifying on the engine's
CDP inspector rather than the JS-injection bridge. Phase 1 (this commit) = enable the **real WebView2
(Chromium) devtools in release** + bind **F12** to open them. The inspector sees the whole webview, so
it covers BOTH the disk-HTML srcDoc preview and the cross-origin localhost iframe (which the in-app
JS-injection inspect structurally can't reach — same-origin policy; that's why "open in browser" exists).
- **`Cargo.toml`:** `tauri` gains the `devtools` feature (enables `open_devtools` in release, not just
  debug). macOS App-Store caveat noted (private API) — fine for ViewRight's direct-download distribution.
- **Rust:** `open_devtools(window)` command (`commands/external.rs`, cfg-gated real impl + no-op fallback
  so `generate_handler!` always resolves), registered in `lib.rs`.
- **Frontend:** `bridge.openDevtools()`; `useGlobalShortcuts` opens it on **F12** (meta action — fires
  regardless of focus; open-only so a possible native-accelerator double-fire is idempotent; close via
  the devtools panel).
- **Gated:** tsc clean · cargo check (with feature) clean · cargo fmt clean · vitest 223/223.
- **⚠ Release-only bug FIXED (caught by `tauri dev`, not by cargo check/build):** the first cut gated
  `open_devtools` on `#[cfg(any(debug_assertions, feature = "devtools"))]` — but `feature = "devtools"`
  is **viewright's** crate feature namespace (which has no such feature), NOT tauri's. So in RELEASE
  (`debug_assertions` off) the gate was false → the **no-op fallback** compiled → **F12 did nothing in
  the 17:13/17:30 installers** (worked in dev only, where `debug_assertions` masks it). cargo
  check/build passed because the no-op compiles fine. Fix: tauri's `devtools` feature (Cargo.toml)
  makes `WebviewWindow::open_devtools` available in all builds, so the cfg gate was removed entirely —
  call it unconditionally. Lesson: a working **release** build does not prove a release-gated code path
  runs; launching the actual app is what caught it.
- **Right-click → "Open DevTools (F12)"** added to the HTML inspect context menu (`HtmlDocument`), so
  right-click offers both ViewRight's "Inspect" (→ source-drawer → edit → save, disk) and the raw
  Chromium inspector. Localhost's cross-origin iframe shows the native WebView2 menu (with Inspect)
  directly, since ViewRight's app-level context-menu blocker can't reach into a cross-origin frame.
- **Integrated CDP overlay inspector: DECLINED** (see `docs/INSPECTOR_PLAN.md`) — two `/review` rounds
  both NEEDS-REVISION (4/4) on ROI: F12 already delivers localhost inspect/live-edit, so a custom
  overlay is polish, not capability. Stop at F12.
- **Phase 2 (future, not done):** custom integrated overlay inspector — element-pick from the preview,
  click→source range, driven by CDP, converging disk + localhost onto one engine with source-mapping as
  the disk-only adapter (reusing `sourceMap.ts`). Needs runtime iteration.

### Live-Preview device viewports + shared ViewportSwitch
Closed the gap Adrian flagged: the localhost **Live-Preview pane now has pc/tablet/phone viewports**, same
as the HTML chrome (pure iframe-width constraint — no cross-origin barrier). Extracted the device toggle
to a shared `src/documents/previewViewport.tsx` (`Viewport`, `ViewportSwitch`, `viewportWidthPx`,
`viewportForPreviewWidth`) and pointed BOTH `HtmlDocumentChrome` and `LivePreviewPane` at it (one
component, no duplication). HtmlDocument's inline width map + local `viewportForPreviewWidth` now use the
shared helpers; the test imports it from the new module. Gated: tsc clean · vitest 223/223 · prod build clean.
- **ChromeButton unified** (`src/documents/ChromeButton.tsx`): the rich HTML-chrome button is now the
  single shared toolbar button; `HtmlDocumentChrome` + `LivePreviewPane` both import it, so Live-Preview's
  reload/browser buttons match the HTML chrome exactly (px-1.5, centered, copper hover). With `PreviewMessage`
  + `ViewportSwitch` already shared, the Live-Preview and HTML chromes now share all their primitives — the
  only divergence left is the deliberate control SET (localhost has no source-drawer / in-app inspect / in-site
  back-forward, by cross-origin necessity).

## 2026-06-04 — find/UX polish + cheap-wins audit backlog + dev baseline (committed + pushed)

Verification this session: `pnpm vitest run` **222/222 (50 files)** · `tsc --noEmit` clean · `cargo test` ok · `cargo fmt --all --check` clean · `cargo clippy` (non-gating, 6 nits).

- **Find highlight rewritten to match Chrome (`#2`).** HTML find (interactive bridge + Safe `HtmlViewer`) now wraps matches in inline `<span>`s — a span background paints the text content-box (tight to the glyphs) instead of the CSS Custom Highlight API's full line-box, which overlapped neighbouring lines on generous-line-height pages. `searchUtils.applySpanHighlights`/`clearSpanHighlights`; the bridge has its own copy (runs as an injected string inside the opaque iframe). Markdown preview intentionally stays on `::highlight` (React owns that DOM). Verified live (spans wrap exact match text, one active, clearing restores text intact).
- **Source find visibility + scroll.** Source-editor search highlights bumped from copper 30/46% to 42/78% + outlines (a lone far-down match read as "not highlighted"); active-match scroll moved to the canonical `scrollIntoView` flag.
- **Source font determinism (`#6`).** Source editor size/leading/padding moved out of the per-instance CodeMirror `EditorView.theme` (whose generated class could be live while its StyleModule was unmounted → fell back to inherited 16px) into stable global CSS keyed by `data-vr-density` on the editor host; theme also memoized.
- **Find bar fixes.** Floats below the HTML nav chrome (was overlapping it); match counter widened (no `1 / 665` clipping); inspect-from-closed-drawer now reveals the range past the saved-scroll restore frame.
- **Cold start (`#9`).** Branded CSS spinner paints with `boot.js` before the bundle parses; `boot.js` reveals the launch-hidden window as soon as it paints (best-effort via Tauri internals; `useReadyShow` still the fallback). First-launch macOS slowness is most likely Gatekeeper on an unsigned `.app` — build-side, not code.
- **Drag-drop diagnostics (`#7`).** Rust `DragDropEvent` handler logs Enter/Drop/Leave to stderr + emits a `drop-debug` event (devtools) so the reported "sidebar drop doesn't open" can be traced in the real app.
- **Cheap-wins audit backlog (`newaudit.md`).** Implemented the clearly-correct items: keyboard — Ctrl+Tab/Shift+Tab, Ctrl+1–9, Ctrl+Shift+T (reopen closed, bounded grant-retaining stack), Ctrl+E (sidebar), Ctrl+0 (reset font), Alt+Z (wrap), `?` (help overlay), F3/Shift+F3 (find next/prev); middle-click close tab; copy document contents; sidebar tab filter; untitled "draft saved" indicator; skip-to-content link; **toast + aria-live system** (`toastBus` + `ToastViewport`, wired to save/save-as/copy); duplicate-as-draft; PDF invalid-page shake. Command palette surfaces reopen/help/copy.
- **Dev baseline adopted.** `biome.json`, `.editorconfig`, `.gitattributes`, package scripts + `@biomejs/biome`; CI gained `cargo fmt --check` + `cargo clippy` (one-time `cargo fmt` over `src-tauri`). Formatting stays opt-in.
- **Audit remediation.** Removed dead exports (`searchUtils.escapeRegExp`, `bridge.onDragDropFiles`, `htmlInteractiveProtocol.postInteractiveInspectMode`); fixed undefined `text-text` Tailwind token in the HTML zoom HUD.

> NOTE: several older sections below predate this session — test counts (113/149/175), the `App.tsx.bak` backup (deleted), and "no command palette / no markdown export / find-shortcuts missing" gaps are stale. This block + `git log` are authoritative on conflict.

## 2026-06-02/03 — PDF scanned-page fix + audit cleanup + UI polish (committed)

- **PDF blank scanned pages FIXED.** Root cause: pdf.js fetches its image decoders (`jbig2.wasm` for B&W scans, `openjpeg.wasm` for JPEG2000, `qcms_bg.wasm` for color management) by exact filename, but Vite content-hashed them (`jbig2-CNFLgX9F.wasm`) so the requests 404'd and scanned pages painted blank. Fix: new `pdfjsWasmAssets()` plugin in `vite.config.ts` serves them verbatim at `/pdfjs/` (dev middleware + build `emitFile`); `PdfViewer.tsx` sets `wasmUrl: "/pdfjs/"`. The narrow `pdfImageFallback.ts` workaround (only handled single-image grayscale pages, threw "Requesting object that isn't resolved yet" on the rest) was **deleted** along with its callers in `PdfViewer.tsx` + `PdfThumbnails.tsx`. Verified at build-artifact level (`dist/pdfjs/*.wasm` present with correct names); runtime confirmed working by Adrian.
- **View-first de-scope: dead rich-text `.txt` cluster removed.** `ViewRightTextEditor.tsx` (contentEditable WYSIWYG for `.txt`, round-tripped md↔html via marked/turndown) had zero production callers — `DocumentRouter` routes `txt` to the CodeMirror `TextEditor`. Deleted it + `RichTextToolbar.tsx`, `richTextMarkdown.ts`, `useRichTextSearch.ts`, `sanitize.test.ts`, `src/types/turndown-plugin-gfm.d.ts`. Removed deps `marked`/`turndown`/`turndown-plugin-gfm`/`@types/turndown` + their Vite chunk/optimizeDeps entries. **Kept `LinkDialog.tsx`** (live CodeMirror editor uses it).
- **Security (safe batch).** Shiki output in `markdown/CodeBlock.tsx` now `DOMPurify.sanitize`d (verified DOMPurify preserves `--shiki-light`/`--shiki-dark` CSS vars → colors intact). KaTeX output in `markdown/Math.tsx` also `DOMPurify.sanitize`d (verified preserves KaTeX HTML + MathML + SVG layers). Parent→iframe `postMessage` in `htmlInteractiveProtocol.ts` correctly uses `"*"` — opaque-origin iframes have a null origin that cannot be expressed as a URL, so `"*"` is the only valid and correct target; this is not a bug. `allow-same-origin` in `web/LivePreviewPane.tsx` is required and correct — the framed page is a cross-origin loopback dev server, not ViewRight's own origin, so the sandbox-escape vector doesn't apply; `allow-same-origin` is needed for the previewed server's cookies/storage/HMR.
- **Audit run + remediation (2026-06-03).** Whole-codebase audit (doc-drift/architecture/ai-slop/naming/dead-file/schema/security) completed; all findings resolved. Docs fixed: FIND_REPLACE_PLAN rewritten, viewright-v1-finished HTML mode/sidebar/deferred-list corrected, state.md postMessage + interactive-find notes clarified, TxtEditor.tsx readOnly JSDoc updated. `App.tsx.bak` deleted. `full_audit_report.md` moved to `docs/history/`. Code fixed: `lastScrollPos` removed end-to-end (TS types/bridge/library + Rust struct/persistence/commands — DB column stays dormant, harmless); `DocActionBar` capability sets deduped against `capabilities.ts` (`SAVEABLE`→`cap.canEdit`, `VIEW_SWITCH`→`cap.canSwitchView`). Remaining low-priority: three independent IntersectionObserver loops (Outline/PdfThumbnails/PdfViewer) — acceptable for V1, consolidate when any changes. Gated after the UI polish pass: `pnpm vitest run --testTimeout=15000` 175/175, `pnpm exec tsc --noEmit` clean, `cargo check` 0 warnings.
- **Minimal premium UI pass (2026-06-03, `bfe516c`).** Settings now uses first-level Theme, Typography, Editor, Privacy, and About sections instead of nested Appearance tabs. Toolbar/find/settings controls gained accessible labels, hover/focus/pressed states, pointer cursors, and settings dialog keyboard containment. Desktop installer workflow now includes a Windows job alongside Linux and macOS jobs.
- **Gated:** `pnpm vitest run --testTimeout=15000` 175/175 (42 files), `pnpm exec tsc --noEmit` clean, `pnpm build` clean, `cargo check` 0 warnings. `pnpm build:exe` rebuilt `ViewRight_0.1.0_x64-setup.exe`; GitHub Actions Apple Silicon and Windows installer jobs succeeded for `bfe516c`.

## Product Principle

Adrian is not optimizing ViewRight around a rushed release date. Do not frame clearly positioning-improving work as "defer until after release" by default. If a feature, polish pass, or architecture upgrade materially improves ViewRight's competitive position or prevents it from feeling inferior, treat it as release-shaping work unless Adrian explicitly says it is out of scope.

Working tree note: built installers (`/*-setup.exe`), `dist/`, and `target/` are gitignored build artifacts. Re-check `git status --short` before editing; preserve user and other-agent changes.

## Latest release-prep checkpoint (2026-06-01, committed + pushed)

- **Theme source is self-contained.** Runtime app themes live in `src/settings/themes.ts` and are applied by `src/settings/settings.tsx`; ViewRight no longer depends on MailRight/ReadRight theme files.
- **Default brand theme.** New installs/default resets use `viewright-paper` (blue ink on paper) with `viewright-night` as the dark counterpart; old uncustomized copper defaults migrate forward.
- **AA contrast guard.** `src/settings/themes.test.ts` checks readable semantic text tokens (`paper`, `muted`, `muted2`, `chromePaper`, `chromeMuted`, `chromeMuted2`) against their app/chrome surfaces at WCAG AA 4.5:1. The previously weak metadata tokens were corrected.
- **Icon refresh.** Windows resources and installer hooks were updated so Start/menu/native window icons use the approved ViewRight mark and the installer refreshes the shell icon cache.
- **Cross-platform packaging.** GitHub Actions has desktop installer jobs for Windows, Linux, Apple Silicon macOS, and Intel macOS. macOS test builds are unsigned unless Apple Developer notarization secrets are configured.
- **Verification.** Historical checkpoint: `pnpm test` clean: 149/149. `pnpm build` clean. Windows installer build uses `pnpm build:exe`.

## Maintainability refactor + warning cleanup + `pnpm build:exe` (2026-05-29, committed + pushed)

Behavior-preserving decomposition of the largest frontend files (from a maintainability review), a
warning-clean build, and a packaging convenience. **No runtime behavior change** — every extraction is
verbatim (deps/effects preserved) and gated by the existing suites. Commits: `eb3264e` (splits) →
`6a19db8` (warnings) → `0ed3b3d` (`build:exe`).

**Component splits** (sizes are before→after lines):
- `useDocuments.ts` 850→612 → new **`useHtmlSession.ts`** owns the HTML site-session engine (navigated
  sub-page buffers, save/discard/dirty model, page-aware close chooser, sub-page conflict + reload
  reconciliation). Dialog state (`htmlConfirm`/`htmlConflict`) stays in `useDocuments` because
  `requestClose` opens the chooser before the hook is constructed; `reload`'s sub-page branch is now
  `useHtmlSession.reloadHtmlSubpage`.
- `htmlInteractive.ts` 374→152 → split into **`htmlInteractiveProtocol.ts`** (postMessage constants +
  senders + guards) and **`htmlBridgeScript.ts`** (the ~150-line in-iframe bridge script).
  `htmlInteractive.ts` keeps the DOM builder + `extractInlineStyleCss` and **barrel re-exports** the
  protocol, so importers (`HtmlDocument`, `htmlInteractive.test.ts`) are unchanged.
- `HtmlDocument.tsx` 495→371 → new **`useHtmlNavigation.ts`** (history / local-link resolution /
  blocked-link prompt) and **`useHtmlPreviewFind.ts`** (the in-frame `html-preview` find provider +
  `resolveFindResult`; the component keeps its single `message` listener and delegates FIND_RESULT to
  the hook). The tuned preview-build effects (applied-snapshot → srcDoc, CSS hot-apply, live rebuild)
  are deliberately **left in `HtmlDocument`** (highest-risk to move).
- `Sidebar.tsx` — the New/Open + Recents popovers (previously rendered verbatim in BOTH the collapsed
  rail and the expanded header) deduped into shared **`NewOpenMenu`** / **`RecentsMenu`** (one
  definition, four call sites).

**Warning cleanup** (`6a19db8`): removed the dead `display_name_for_path` method (`persistence.rs`,
zero callers — was the long-noted "pre-existing dead-code warning"); added `chunkSizeWarningLimit`
to `vite.config.ts` (since raised to 1300; the >500KB chunks are vendored, lazy-loaded format islands — eigenpal docx core
~900KB, mermaid, shiki grammars, pdfjs — never in the cold-start path; a >1MB chunk still warns). The
build is now **warning-clean at both the Rust and Vite stages**.

**Packaging** (`0ed3b3d`, superseded by the RightKit port): originally **`pnpm build:exe`** = `tauri build` +
`scripts/copy-installer.mjs`, which copied the NSIS installer to the repo root. Current Windows path: the
`right-release.config.mjs` `win.postSign` runs `right-release mirror-root-artifact --platform win`, which
mirrors the installer to `RIGHT_RELEASE_ARTIFACT_DIR` outside the repository. No root installer copy exists,
so `/*-setup.exe` is no longer ignored and `scripts/copy-installer.mjs` is deleted.

Gated: `cargo check` **0 warnings** · `tsc --noEmit` clean · `vite build` clean (no chunk warning) ·
`vitest` **113/113** · `tauri build` clean. Clean NSIS installer rebuilt + verified on disk. Later suite status: `pnpm test` **149/149** and `pnpm build` clean after CodeMirror/source-editor, theme, icon, installer, and docs work.

Review follow-ups NOT done (deliberate): `PdfViewer.tsx` (448 lines — Med-High risk, tuned
virtualization shares refs, left alone); the `useHtmlPreviewBuild` extraction (tuned effects); the
`htmlBridgeScript` `?raw`-typed-module upgrade (needs a `?raw`-in-vitest decision for modest payoff).

## Find in Interactive HTML preview (2026-05-29) — SUPERSEDES the "interactive find is deferred" notes below

Interactive-mode find now works, closing the long-documented gap. Two parts:

- **Native-find leak fixed.** The sandboxed opaque-origin interactive iframe never intercepted Ctrl+F, so it fell through to WebView2's native find (visible bug). The injected bridge (`htmlInteractive.ts` `bridgeScript`) now intercepts Ctrl/Cmd+F (and Ctrl+G), `preventDefault`s, and posts `INTERACTIVE_HTML_FIND_OPEN` to the parent to open the app FindBar — the same outcome Safe mode already had via its in-iframe key listener.
- **In-frame find engine.** The parent can't read the opaque iframe DOM, so search + highlight run INSIDE the frame (injected script): a TreeWalker builds a text index, literal match honoring match-case/whole-word, highlights via the CSS Custom Highlight API (`::highlight(search-match)` / `-active`, themed copper), scrolls the active match into view, posts back `{count, activeIndex}`. `HtmlDocument` registers an async `html-preview` `SearchProvider` driving it over postMessage (requestId-correlated, 1.5s timeout). `canReplace:false` — the rendered page is generated from source, so replace stays in the drawer.

**Find routing (Option 1, Adrian's pick 2026-05-29):**
- Interactive + drawer CLOSED → find searches the RENDERED page (the iframe provider above).
- Source drawer OPEN → find searches the SOURCE (the drawer TextEditor's `source` provider); the iframe provider deregisters while the drawer is open.
- Safe mode → unchanged (HtmlViewer's scriptless `html-preview` provider).

Live web preview (URL/loopback tabs) find is STILL absent (no file/DOM authority there). `useSearchController.canOpenFind` now includes interactive HTML. Gated: tsc clean · vitest 106/106 · vite build clean. **Runtime dogfood owed (jsdom can't execute the injected script):** in the app, confirm Ctrl+F in interactive shows the ViewRight FindBar (not WebView2's), highlights matches in the page, next/prev cycles + scrolls, and that opening the source drawer switches find to the source.

**Dogfood fixes (2026-05-29, same session — interactive find confirmed working in the live app):**
1. **HTML always opens Interactive.** It previously restored a persisted `lastView:"preview"`, so a file once viewed in Safe reopened in Safe (`useDocuments` open). Now HTML ignores the persisted view — Interactive is the default, Safe is a within-session toggle only.
2. **Source-editor find no longer steals focus.** The old textarea search path used to focus the editor on every match, yanking focus out of the FindBar so the next keystroke edited the source. The current CodeMirror source provider selects + scrolls matches while preserving FindBar focus. Regression coverage now lives in `sourceSearch.test.tsx`.
3. **Sidebar: manual toggle, no hover auto-open/close.** The unpinned sidebar used to auto-expand on hover and collapse on mouse-leave (`Sidebar.tsx`). Removed — open/close is a single explicit toggle now (panel icon, persisted in `rr.sidebar.pinned`). The collapsed rail also lists the open documents as type-icon buttons with the active one marked by the copper bar (it previously showed only new/recent/settings, never the open files). Tests in `Sidebar.test.tsx`. vitest 108/108.
4. **Source find highlighting.** The current source editor uses CodeMirror's search decorations, so matches stay visible without relying on unfocused textarea selection rendering. This covers TXT, Markdown source, and the HTML source drawer.
5. **Sidebar collapsed-rail reorder.** The action icons (open/new/recents, with right-anchored popovers) moved to the TOP of the rail with the open-doc tabs below and settings at the bottom — the previous bottom-pinned `+` read as jarring scanning top-to-bottom.
6. **Source find provider churn fixed.** The HTML drawer and other source editors keep a stable search provider even when App passes a fresh `onChange` identity. Regression coverage lives in `HtmlDocument.test.tsx` ("survives an onChange that changes identity every render").

## HTML live editing redesign + startup show-gate (2026-05-29) — SUPERSEDES the "Code mode" notes below

Self-verified (tsc clean · vitest 101/101 · cargo test 37/37 · vite build · Tauri build, one
pre-existing `display_name_for_path` dead-code warning). **Runtime dogfood in progress with Adrian** —
confirmed save-to-disk works (an in-app edit persisted to `site/formats/index.html`).

**HTML editing model changed.** The top-level **`Code` view mode is removed**; HTML is now
**Interactive / Safe** only, with an in-place **source drawer** (the `source` button in the page
chrome) layered over either preview. This supersedes the older "Interactive/Code/Safe" +
"navigated pages read-only" + "Find inside Interactive NOT implemented" notes further down — find now
works in the drawer's source editor, and every page is editable.

- **Per-page editable buffers (App level).** Sub-page buffers live in `useDocumentTabs.htmlPages`
  (entryPath → pagePath → {original, edited, encoding, fingerprint}), NOT in `HtmlDocument` — only the
  active doc is mounted, so component state would be lost on a tab switch and invisible to the quit
  guard. Entry page keeps using the shared `edits` buffer. `isDirty(html)` = entry OR any sub-page
  dirty.
- **Live preview (browser-style).** The preview rebuilds from the live buffer ~250ms after typing
  stops (no Save needed); inline `<style>` CSS hot-applies instantly with no reload via a
  session-scoped `postMessage` bridge (`htmlInteractive.ts` `INTERACTIVE_HTML_APPLY_CSS`); a CSS-only
  edit skips the rebuild. Scroll is preserved across rebuilds (the bridge reports `scrollY`,
  `INTERACTIVE_HTML_SCROLL`, restored via `buildInteractivePreviewHtml(..., scrollY)`). A structural
  rebuild restarts the page's scripts — inherent to the opaque-origin sandbox.
- **Save / close.** `Ctrl+S` / Save persist the active page to disk (entry via the existing text save;
  subs via `writeDocument` with a save-time fingerprint guard against clobber). Multiple dirty pages →
  a page-aware chooser (`HtmlCloseConfirm`: Save current / Save all / Discard all / Cancel), used for
  both tab-close and multi-dirty Ctrl+S. Window-quit still uses the existing 2-button guard (now
  correctly triggered by dirty sub-pages).
- **Sub-page external-change watcher.** `watcher.rs` reworked from single-file to a multi-path watcher
  (`watch_many` / `watch_files` command) emitting the specific changed path; App arms it over
  entry + visited sub-pages (keyed on the path set, not buffers). `reload` routes a changed sub-page to
  an HTML conflict prompt (dirty) or silent buffer refresh (clean). `doClose` now revokes sub-page
  grants too. **No Rust broker capability change** — the broker has no read/write split, so a
  navigated sub-page is already write-authorized.
- **Chrome.** Resizable drawer splitter (drag to resize); desktop/tablet/mobile **viewport switch**
  (mobile 390 / tablet 768, centered device frame; desktop full). Stale persisted `lastView:"source"`
  migrates to `interactive` on open.

**Startup:** the launch-hidden window (`tauri.conf.json visible:false`) is now shown after first paint
(`useReadyShow` — double rAF + 4s fallback) instead of the old blind `setTimeout(2000)` in `main.tsx`,
which both wasted time on fast boots and risked a blank window on slow cold WebView2.

**Website review (2026-05-29) — follow-ups:**
- ✅ RESOLVED: privacy + terms pages now exist (`site/privacy/index.html`, `site/terms/index.html`) and all site email uses `hello@viewright.cc` (no longer `hello@heardright.app`). Verify footer links if changing site.
- **Site undersells HTML** — home/formats say "open saved HTML documents," no mention of the live
  editable local-site preview that's now a headline feature. (Still open.)
- Minor (verify against current `site/`): `site/llms.txt` image "view" vs app's view+edit; `mailto:`
  forms depend on the user's mail client (no backend) — a waitlist Worker exists under `workers/waitlist/`.

## Interactive HTML blank — root cause + fix (2026-05-25)

The `90ad820` "Rename app to ViewRight" commit also rewrote the Tauri security layer (asset:// →
`viewright-stream://`, removed `assetProtocol`, added `'unsafe-inline'` to `script-src`). That broke the
Interactive HTML preview: the page rendered blank, the hero button was dead, and clicking a nav link did a
native anchor navigation to `about:blank#blocked`.

Mechanism (confirmed via WebView2 CDP + `/review` council): the Interactive iframe is a sandboxed
(`allow-scripts`, opaque-origin) **`srcdoc`** document, which INHERITS the embedder's CSP. Tauri
auto-injects a script nonce/hash into every `script-src` NOT listed in `dangerousDisableAssetCspModification`
(only `style-src` was). Per CSP3, once a nonce/hash is present `'unsafe-inline'` is IGNORED — so the
iframe's no-nonce inline scripts (the link-bridge + the page's own JS) were blocked. Dead scripts → the
link-bridge couldn't `preventDefault` → native anchor nav → blank. (Not a size limit; srcdoc commits at
900KB+.)

Fix (`src-tauri/tauri.conf.json` `app.security`):
- Added `"script-src"` to `dangerousDisableAssetCspModification` → authored `'unsafe-inline'` stays
  effective for the inherited srcdoc CSP, so inline scripts run again.
- Added `data:` to `font-src` so inlined base64 fonts load (were silently blocked before).
- Kept `viewright-stream:` throughout → image viewer untouched.
Do NOT switch the Interactive iframe to a `blob:` URL — blob + sandbox(allow-scripts) does not execute
inline scripts and re-navigation hits `about:blank#blocked`. `srcdoc` is correct.

2026-06-03 recurrence note: an audit-driven CSP cleanup reintroduced this class by removing the
`script-src` exception/inline allowance, and a later bridge hardening pinned child postMessage to a
nonexistent concrete origin. The hard invariants now live in `docs/HTML_SECURITY_INVARIANTS.md`.
Future audits must not flag this as a simple "remove unsafe-inline" fix; replacement requires a new
interactive runtime plus packaged WebView2 proof.

Also fixed: Safe-mode (`HtmlViewer`) now receives `rootPath={entryPath}` and passes it to
`buildPreviewHtml`, so a navigated subpage's `../assets/site.css` (sibling of the subpage under the site
root) inlines instead of being rejected as a containment escape → subpages render styled in Safe mode.

## Image editor integration — implemented 2026-05-24 (uncommitted)

Common image files (`png/jpg/jpeg/webp/gif/bmp/svg/ico/avif`) now open as `image` documents. Images
open in a lightweight viewer by default, with toolbar feedback for zoom %, fit/100%, zoom in/out,
rotate, flip, crop, adjustments, text, export sizing, and reset; mouse wheel zooms around the pointer,
drag pans when zoomed, double-click toggles fit/actual size, and keyboard `+`/`-`/`0`/`f` cover the
common view actions. Crop is a focused inline `react-image-crop` tool with Apply/Cancel/Clear draft
semantics. Text layers use Fabric.js objects inside the same viewer shell (move/scale/rotate/edit),
without a separate shell-level Edit view. The native export path writes crop/rotate/flip,
brightness/contrast/saturation/hue/grayscale/sepia/blur, Fabric-backed text layers, and optional
downsize through browser canvas. App-level Save/Save As own persistence: original `png/jpg/jpeg/webp`
files can be overwritten, while non-output-safe formats route Save through Save As to `png/jpg/webp`.
The action bar includes Paint/system-editor handoff.

Self-verified for the Fabric replacement: `tsc --noEmit` clean · focused image/capability vitest
13/13 · full `pnpm test` 87/87 · `pnpm build` clean with expected Vite warnings · Tauri debug build
clean with one pre-existing Rust dead-code warning. Runtime dogfood still owed: open real
`png/jpg/webp/gif/svg`, crop/flip/adjust/text, Save/Save As, reopen output, close dirty prompt, and
Paint handoff.

## Audit Remediation 2 — `full_audit_report.md` (2026-05-24, self-verified; runtime dogfood deferred)

Worked the audit's "Practical Next Steps" + the §1.4 hardening. All gated (tsc clean · vitest 70/70 ·
vite build clean · cargo 27/27 incl. new tests). **Done (code):**

- **Async Tauri listener leak (§3.4):** the OS/drag-drop/watcher effect in `useDocuments.ts` now uses
  the same `disposed` guard as the window-close effect — an unlisten that resolves after cleanup is
  called immediately instead of being lost.
- **`open_external` trim (§1.4):** validates AND opens the same `trim_start()`'d string (no divergence
  between the checked scheme and what's handed to the OS opener).
- **Broker grant revocation on close (P1):** new `revoke_path` command + `revokePath` bridge; `doClose`
  revokes a closed file's broker authorization (tabs are unique by path). Follow-up hardening replaced
  Tauri asset-scope streaming with revocable OS-random `viewright-stream` tokens, so closing a
  PDF/DOCX/image tab also kills old binary viewer URLs. Recent-file tokens are OS-random too. HTML
  in-session sub-page grants still are not individually revoked.
  Documented in `path_broker.rs::revoke_path`. Tests: `revoke_removes_authorization`,
  `stream_token_is_revoked_with_path_and_not_revived_by_reopen`.
- **Activation-time fingerprint (P1):** `read` now returns `(mtime_ms, size)`; new `file_fingerprint`
  command. `useDocuments` keeps a per-path fingerprint map (set on open/reload/save) and, on `activate`,
  compares the live fingerprint — a background-tab file changed while unwatched now runs the normal
  reload/conflict flow (dirty → conflict dialog, clean → reload). `0`/missing fp = "can't tell", never
  "changed".
- **Interactive HTML framing + kill switch (P1):** `HtmlDocument` Interactive chrome bar shows a
  "scripts run" badge (tooltip explains the opaque-origin sandbox boundary) and a **Stop** button
  that unmounts the iframe (halts its scripts/timers), with a reload-to-restart placeholder. Default
  stays Interactive (deliberate product decision) — the explicit label is the trust hint the audit asked
  for. View menu already labelled Interactive/Code/Safe.
- **TXT encoding detect/preserve (P2):** added `encoding_rs` + `chardetng` (pure-Rust, no system deps).
  Non-UTF-8 text is now detected + faithfully decoded (Windows-1252/Latin-1 read correctly, no U+FFFD
  mojibake); `RawDocument.encoding` is returned and surfaced in App's banner. Save re-encodes to the
  original encoding (byte-for-byte round trip), upgrading to UTF-8 only if the edited content has
  characters that encoding can't represent (never silently inserts numeric refs). `lossy` now means
  "even the detected encoding couldn't decode cleanly." 6 new Rust tests.
- **Local diagnostics controls (P2):** `Settings.diagnostics` toggle (default on) gates the localStorage
  ring buffer; clear helpers and console aliases are available for local debugging. New Settings →
  Privacy section with the toggle + "Clear diagnostic log" button. Errors still console-log regardless.

**Deferred (need resources I can't synthesize autonomously) — still open:**

- **QA_MATRIX real-file DOCX/PDF dogfood (P2):** needs real fixtures + Word/LibreOffice + the running
  app. Code review can't prove round-trip fidelity. Tracked in `docs/QA_MATRIX.md`.
- **Code-sign + Microsoft reputation submission (§5):** needs a code-signing cert (EV ideally) + the
  installer build + MS Security Intelligence submission. Infra/secrets, not code.

**Runtime dogfood still owed for the code changes above:** background-tab change detection on activate;
revoke-then-reopen a file; Stop/reload a runaway interactive page; open a real Windows-1252 .txt, confirm
it reads cleanly and round-trips on save; Privacy toggle actually stops new diagnostics writes.

## HTML local-site preview — shipped 2026-05-24

One HTML tab = a local-site session. `entryPath` (opened file) is the trusted root; `activePath` roams
to sub-pages. Modes (title-bar toggle + View menu): **Interactive** (default; scripts in an
opaque-origin `allow-scripts` sandbox with browser-parity network access, while in-page nav stays
contained under the entry root by Rust), **Safe** (scriptless render with a locked no-network CSP).
`web` format is now Open-URL/localhost only. Ctrl+F **and Ctrl+G**
swallowed (no WebView2 native find leak). Cross-page `#anchor` links scroll to the fragment after nav.
Preview scrollbar follows the app theme (rebuilds on theme change).

### Still deferred
- **DOCX complex round-trip**: manual dogfood gate (no fixtures, vendor-owned fidelity, needs Word/LO).
- **Native PDF export / Protect PDF / MD exports / TXT large-file mode**: see Known Product Gaps.
- **Find in live web / loopback preview tabs**: no DOM authority over external origins.

## Scope notes / current behavior (read before "fixing" perceived bugs)

HTML has two local-file view modes. **Interactive** is the default local-site preview: scripts run
inside an opaque-origin `allow-scripts` sandbox with no network, in-page navigation is root-confined by
Rust, the UI labels that scripts run and offers Stop, and Ctrl+F drives the app FindBar via an in-frame
postMessage bridge (find runs inside the iframe, results post back). **Safe** is the scriptless
static-document reader (Ctrl+F uses CSS Custom Highlight API on the DOM). Both modes have a source
drawer for editing. Live web preview for loopback/URL tabs is separate and has no file authority.

Find in live web / loopback preview tabs is intentionally absent (no DOM authority over external origins).

## Shared Find v2 + DOCX toolbar/outline/find (2026-05-24, late) — self-verified, dogfood deferred

One Find/Replace surface across every format (Codex spec). All gated (tsc + 51 vitest + vite build);
**runtime dogfood deferred**.

- **DOCX toolbar slicked:** Unicode-glyph buttons (blank in the mono font) → app-style SVG icons
  (`toolbarIcons.tsx`); toolbar is one responsive row (`flex-nowrap` + hidden `overflow-x`); outline
  is docked in the toolbar (vendor floating button hidden via `showOutlineButton={false}`, panel
  driven by the live `showOutline` prop).
- **Find v2 contract** (`types.ts`): `SearchOptions{matchCase,wholeWord}`, `SearchResult{count,
  activeIndex}`, capability flags; find/next/prev/replace/replaceAll return `SearchResult`. The
  PROVIDER owns the active index; the FindBar reads it (no local drift). `searchUtils.findLiteralMatches`
  is options-aware (word boundaries via `\p{L}\p{N}_`).
- **FindBar v2:** match-case + whole-word toggles (per capability), real count/active-index, replace +
  replace-all. 180ms debounce.
- **All non-DOCX providers migrated** (TXT/source/Markdown-preview/HTML-preview/PDF); options enabled
  where supported (all support case+word; PDF stores original-case page text; replace recomputes).
- **DOCX find/replace = NO vendor edits.** `docxFind.ts` builds a controller over the editor's live
  `EditorView` (via the `onEditorViewReady` prop), scans textblocks (incl. table cells) with an
  offset→PM-position map (matches span split/marked runs, never cross paragraphs), highlights via a
  ViewRight-owned decoration plugin appended to the view. Crucial enabler: the vendor dist
  EXTERNALIZES prosemirror, and the vendor is `unbuildable here` (no tsup/bun/node_modules), so I
  added `prosemirror-state/view/model` as direct deps at the vendor's versions → pnpm dedupes to the
  SAME single instances (verified by realpath) → the plugin/decorations interoperate. `DocxPane` sets
  `disableFindReplaceShortcuts` (vendor dialog dormant, not deleted), registers a "docx" provider on
  view-ready, floats the shared FindBar. Replace preserves the active run's marks; replaceAll last→first.
- Tests: `searchUtils.test.ts` (options) + `docxFind.test.ts` (scan: cross-run positions, paragraph
  boundaries, case, whole-word).

### Deferred runtime dogfood for Find v2 (spec acceptance — do with the app running)
- Ctrl+F / Ctrl+H open the ViewRight FindBar (NOT the EigenPal dialog) on DOCX.
- DOCX: count/next/prev, match-case, whole-word, **highlights visible on the paged surface**, active
  match visually distinct, replace current, replace all, **save→reopen yields a valid DOCX**; test
  repeated words, mixed case, formatted runs, and **table text**.
- Non-DOCX: confirm match-case/whole-word toggles + replace still behave per format (no regression).
- Risk to watch: an externally-appended PM plugin could be dropped if the editor reconfigures its own
  plugins on some action — if highlights vanish after certain edits, re-assert the plugin on find
  (the controller's `ensurePlugin` already re-checks each paint).

## Autonomous run (2026-05-24, late) — HTML reader + App.tsx extraction + DOCX finding

Built while the user was away; **runtime dogfood is DEFERRED** (self-verified only: tsc + 40 vitest +
vite build + 14 cargo tests green after each commit). Commits `7748588`→ HEAD.

**Full HTML reader (greenlit, Codex-validated) — all 3 phases shipped:**
- Phase 1 (`7748588`/prior): in-preview find. `iframe sandbox="allow-same-origin"` (NEVER allow-scripts)
  + injected strict CSP (`default-src 'none'`; inline styles + data: assets) → scriptless, no-network.
  `html-preview` SearchProvider highlights via the CSS Custom Highlight API in the iframe's window.
  Robust load handling (load listener + already-loaded check + document-swap rAF watch); in-iframe
  Ctrl+F intercepted → app FindBar (suppresses WebView2 native find).
- Phase 2 (styling): Rust `read_relative_asset(doc_path, rel)` reads a stylesheet/image/font confined to
  the doc's directory (canonicalize + containment check; asset-type allowlist; 8 MB cap) → base64+MIME.
  `htmlInline.ts buildPreviewHtml()` inlines local `<img>`/`url()` as data: and folds external local
  CSS into `<style>`; HtmlViewer builds its srcDoc async (inline → DOMPurify → CSP/highlight/scrollbar).
- Phase 3 (link broker): Rust `grant_relative_file(doc_path, rel)` grants a doc-relative, dir-confined,
  openable-type link target; HtmlViewer intercepts iframe clicks → #anchors native, local links open as
  tabs (via App.open), scheme links → system browser.

**Viewer-keying lifecycle fix (jury + self-council, Option A):** every DocumentRouter viewer is
`key={doc.path}` → switching docs remounts the viewer so its search provider re-registers normally.
Fixes "find doesn't open after a same-format doc switch (html→html / pdf→pdf / txt→txt)". Removed the
fragile cleanup-only reset + the usePdfSearch url re-register hack.

**#9 App.tsx extraction — shipped 2026-05-24, since REGROWN (state as of 2026-07-05):** extracted into
focused hooks, each behavior-preserving + gated (tsc + 40 vitest after every step): `useLibrary`
(recents/pins), `useViewState` (view mode + scroll/PDF location), `useDocumentTabs` (shared
openDocs/activePath + TXT edit buffers + docxDirty), `useDocuments` (open/save/save-as/print, dirty
model, close/quit confirm, conflict, session persistence, launch restore, OS/drag/watcher),
`useSearchController` (provider + find-bar + FindBar element), `useCommandPalette` (palette entries via
capabilitiesFor). At the time this extraction landed, App.tsx was reduced to a ~200-line shell with no
format branching except through capabilities. **Since then, later feature work has grown App.tsx back to
~857 lines** (verify with `wc -l src/app/App.tsx`) — the hooks above are still in place, but App.tsx
itself has accreted new logic on top of them. A fresh decomposition is planned in
`docs/plans/2026-07-02-app-decomposition.md` (AppProvider/AppShortcuts/DocumentRouterTable/AppLifecycle/
AppChrome/AppDialogs + final App.tsx wire-up, 7 tasks) but **not started** as of this entry — do not
report the extraction as done until that plan's Task 7 lands. Working backup at `src/app/App.tsx.bak`
(gitignored; git history also has it).

**#10 DOCX — INVESTIGATED, no code change (correct outcome):** the vendored Eigenpal editor already
provides full find/replace (match-case/whole-word/replace) via its own Ctrl+F (`useFindReplace` +
`useFindReplaceBridge`; `disableFindReplaceShortcuts` defaults off; DocxPane doesn't disable it).
ViewRight's window-level Ctrl+F preventDefault blocks only WebView2 native find, not the editor's own
keymap. So DOCX find isn't missing; the audit's #10 was a unification-onto-shared-FindBar nicety, and
bridging would DOWNGRADE a richer working UI. Defer to the broader DOCX toolbar/outline re-look (runtime).

### Deferred runtime dogfood (do with the app running)
- HTML: find across same-format doc switches; preview styling on a page with external CSS/images
  (e.g. site/index.html → assets/site.css); internal relative-link navigation opening tabs; confirm
  remote assets stay blocked; confirm no WebView2 native find on first-paint render.
- PDF: the earlier sweep (page box, switch-PDFs find, reopen restore) if not already confirmed.
- Then: finish #9 (IO/dirty/tabs) and the DOCX re-look.

## PDF + Find session (2026-05-24) — shipped, dogfooded live

PDF reader basics (#21) and the find/replace unification (#10 PDF half + cross-format placement) are
done and verified in the running app:

- `6bee7c0` #21a — **rotate** (±90°, normalized 0/90/180/270): applied to render viewport, text layer,
  fit-width/page math, and rotation-aware placeholders; persisted in `ViewMeta.rotation`.
- `eef373a` #21b — **outline/bookmarks** side panel (`getOutline` + named/explicit dest → `getPageIndex`
  nav, nested collapse). Toolbar `outline` toggle (disabled when the PDF has none).
- `b9e9858` #21c — **thumbnail rail** (`pages` toggle): lazy per-page canvas render via IntersectionObserver,
  rotation-aware, click-to-nav, current-page highlight + auto-scroll.
- `03b2391` #10 (PDF half) — PDF find migrated onto the shared `FindBar` via a read-only `SearchProvider`
  (removed the internal find bar + Ctrl+F handler).
- `f94f7ab` #23 — **PdfViewer split** (660→467 lines): `pdfShared.ts` (types/constants/highlightSpan),
  `usePdfSearch.ts` (find model + provider + active-match scroll), `PdfToolbar`, `PdfOutline`,
  `PdfThumbnails`, `PdfPasswordPrompt`.
- `7748588` find polish + **jitter fix** (jury-reviewed via `/review-code`, Approach A): FindBar floats as a
  compact panel inside the PDF page area; provider registration race fixed (DocumentRouter reset is
  cleanup-only; `usePdfSearch` re-registers on `url`); 180ms query debounce; active-match scroll only when
  off-screen; translucent highlights (canvas glyph shows through); **dropped `committedQuery` from the
  virtualization deps** so pages no longer tear down per keystroke (the jitter), re-highlighting rendered
  text layers in place instead.
- `ba0dd8c` find **in-page for all formats** + **WebView2 native find disabled** (Ctrl+F/H always
  preventDefault'd). Scroll-owning viewers (PDF, DOCX, source editors) place the FindBar in their own
  page area via a `findBar` prop; Markdown preview (no internal scroll) renders it at the content-region top.

Restore page/zoom already shipped earlier (#11); rotation now persists too. PDF annotations still not done.

### Next planned
- **Full HTML reader** (greenlit): preview find + styling + internal link broker. Codex-validated approach —
  `<iframe sandbox="allow-same-origin">` (NEVER `allow-scripts`) + strict CSP (keeps network blocked) +
  CSS Custom Highlight API for find; inline local CSS/images/fonts via the path broker for styling; broker
  relative-link clicks to open linked local files as tabs. Build in phases, each gated + dogfooded.
- **#9** App.tsx extraction (still 732 lines — target <200 via hooks/capabilities).
- **#10 (DOCX half)** find/replace bridge — LAST. DOCX toolbar/outline integration needs a re-look anyway.

### Test-infra follow-up
`vitest run` (full suite) intermittently reports 5 failures in `App.test.tsx` (passes 5/5 in isolation and on
most full runs) — a cross-file isolation flake (timers/global leakage), not a product bug. Worth stabilizing.

## Audit Remediation (deep-dive audit, see `audit.md`)

Worked through the validated audit findings as a phased tasklist. **28 of 35 tasks done**
across these commits (each gated: tsc, vitest, vite build, cargo check/test):

- `b4fa283` P0 — DOCX-open data loss (vendor open removed from the DOCX menu, routed through
  the brokered open), old WYSIWYG TXT HTML injection (DOMPurify on render + paste), TXT save flush,
  Markdown toolbar `](url)` bug, site deploy preflight, DOCX "experimental" label, QA matrix.
- `e751fd8` P1 — list_recent clamp, toggle_pin authorize-first, one-shot known-file tokens,
  non-UTF-8 lossy flag + warning, Save-As format-scoped filters, Uint8Array byte-range slice,
  window.open external-link guard, watcher conflict dialog, PDF password modal, DOCX save (no
  redundant download).
- `26bef40` P1 — per-format view-state persistence (scroll + PDF page/zoom/fit).
- `a70bd9b` P1 — app-shell workflow tests (RTL + mocked bridge).
- `3209c74` P1 — App.tsx extraction step 1 (chrome.tsx, capabilities map, useGlobalShortcuts);
  760 → 682 lines. Further extraction is incremental + gated (see Remaining).
- `f791b6e` P2 — per-document heading slugs, removed dead ProvidersSection, externalized boot
  script (CSP), in-memory DB fallback, DOCX in unsupported-file msg, documented watcher/search/
  binary-save designs, Markdown-first positioning (removed "split view" claims), repo cleanup + CI.

**Live dogfood polish (done after the audit commits, in the running app):** old WYSIWYG TXT caret
visibility; Ctrl+Z/Y undo in the source editor (textarea made uncontrolled + execCommand); removed
the redundant "Open…" from all File menus; DOCX Save As (writes a copy, replaces the active tab);
Notepad-style Link dialog (Display text + Address) for TXT + MD with edit/unlink; links open exactly
as typed (https:// assumed at open-time only via toOpenableUrl in bridge.ts); "Ctrl+Click to follow
link" affordance; frontmatter values render inline Markdown; window controls (min/max/close) lifted
verbatim from MailRight (.tb-btn/.tb-close CSS in index.css + SVG glyphs in Toolbar.tsx — full-height
wrappers so the close hover fills the whole button). Commits `74a57a5`→`b8d9aba`.

Editor link wiring: the shared dialog is `src/documents/txt/LinkDialog.tsx`; MD/TXT source uses it in
`TxtEditor.tsx` (inserts `[text](url)` via CodeMirror transaction). `ViewRightTextEditor.tsx` was deleted
2026-06-02 (rich-TXT WYSIWYG removed). External opening goes through `openExternal`/`toOpenableUrl` in `state/bridge.ts`.

**Remaining (the heavy features — best done in a focused chat with the app running):**

- ✅ #21 PDF reader basics — DONE (rotate/outline/thumbnails; restore page/zoom in #11). See the
  "PDF + Find session" block at the top.
- ✅ #10 (PDF half) — DONE: PDF find on the shared FindBar. **DOCX half — DONE** (see the "Find v2" /
  "#10 DOCX" blocks above: `docxFind.ts` + `createDocxFindController` wired into `DocxPane.tsx`; runtime
  dogfood of the paged-surface highlight/replace flow is still deferred, tracked separately above).
- ✅ #23 Split PdfViewer into hooks/components — DONE.
- #9 App.tsx extraction — REGROWN, see the "Autonomous run (2026-05-24, late)" block above for current
  status and the linked 2026-07-02 decomposition plan.
- **Full HTML reader (NEW, greenlit)** — preview find + styling + internal link broker (see top block).
- #29 Share more text-search provider scaffolding; #30 icon buttons (design-taste pass).

**Open dogfood follow-ups (small):** the markdown Preview "outline" button reportedly still overlaps
the toolbar when it wraps to two lines (a sticky reposition was attempted in `4223677` but not
confirmed fixed — needs a repro screenshot); optional local-image path-picker for MD/TXT (images are
URL/path references, not embeds); Alt+F,A letter mnemonics for menu items.

## Current Repo State

## Native acceptance rerun — 2026-08-23

- Contract 14 Markdown CE-9 is **PASS** in macOS WKWebView for in-flow ordinary code, native tables,
  protected Mermaid Cancel/Done, selection-preserving language changes, exact undo, & stable flow
  geometry. Receipt: `.gstack/qa-reports/native-qa-2026-08-23/ce9-markdown-native.json`.
- Contract 15 scenario C is **PASS**: explicit public-API default selection made canonical & Typora
  Markdown UTIs resolve to `/Applications/ViewRight.app`; Finder double-click opened fresh `.md`,
  fresh `.markdown`, & existing `.md` fixtures in ViewRight with no per-file overrides. Receipts:
  `.gstack/qa-reports/native-qa-2026-08-23/contract15-scenario-c-native.json` plus current md/markdown
  harness receipts. A is **UNKNOWN**; exact B/D/E install/update sequences are **NOT RUN**.
- Debug, `dev-native`, & `qa-native` secure storage now uses `cc.viewright.dev.*`. An older ad-hoc QA
  process requested production `cc.viewright.device`; no password was entered & no access was
  granted. Production builds retain production service names.

- Working tree was clean immediately after commit `79a75ac`.
- The interrupted Antigravity find/replace work was stabilized, verified, staged, and committed.
- `vendor/docx-editor/` is now intentionally tracked as the reproducible DOCX editor vendor copy.
- Older upstream repo junk was removed from the vendor tree: no nested `.git`, no `.github`, no nested `node_modules`.
- Website files live under `site/`.
- **EigenPal vendor strategy decided + mechanized (2026-05-24; refreshed 2026-08-21).** Keep vendoring
  (offline/reproducible dev builds); the `file:` override blinds Dependabot/Renovate, so currency is
  tracked on demand by `scripts/check-eigenpal-currency.mjs`. Adoption is human-gated
  via `scripts/re-vendor-eigenpal.mjs <version> --apply` (matched set, prebuilt tarballs — no rebuild).
  Guard tests in `src/documents/docx/vendor-upgrade-guard.test.ts` fail loud if a bump drops our
  public props or un-dedupes ProseMirror. Full procedure + rationale: `docs/EIGENPAL_UPGRADE.md`.
  Currently up to date (matched vendored 1.9.0 set = legacy npm `latest`; successor namespace 2.7.0).

## Find / Replace Task State

Status: **Shared Find v2 done; runtime dogfood still owed**.

Implemented:

- Shared `FindBar` for provider-backed document search across all surfaces.
- Provider lift through `DocumentRouter`.
- Rendered markdown preview search with CSS Custom Highlight API.
- MD/TXT/HTML source find/replace via CodeMirror 6 (`TxtEditor`).
- Interactive HTML find via in-frame TreeWalker + postMessage bridge (`useHtmlPreviewFind`).
- Safe HTML preview search with CSS Custom Highlight API (`HtmlViewer`).
- PDF provider migrated to the shared `FindBar` (pdf.js text layer).
- DOCX provider bridged through the vendor editor's live ProseMirror `EditorView`.
- Literal search with match-case and whole-word options where supported, safe empty-query handling,
  stable provider lifecycle.

Not done:

- Find in live web / loopback preview tabs (no DOM authority over external origins).
- Regex remains out of scope; cross-document search later shipped for mounted/warm open tabs.
- Desktop runtime dogfooding still owed on DOCX and interactive HTML find.

Verification (2026-06-03):

- `tsc --noEmit` clean
- `pnpm vitest run --testTimeout=15000` 175/175 (42 files)
- `pnpm build` clean
- `cargo check` 0 warnings

## App State

Implemented at a high level:

- Tauri 2 + React + TypeScript + Vite desktop app.
- Local-first multi-document workspace.
- Formats:
  - Markdown/MDX: preview/source, semantic renderer, source editing.
  - TXT: plain CodeMirror source editor (the old WYSIWYG rich-txt editor was removed 2026-06-02).
  - HTML: Interactive/Safe modes + source drawer for local files; separate loopback/URL live preview tab.
  - PDF: pdf.js viewer with virtualization, text layer, zoom/page nav/password support, shared find.
  - DOCX: Eigenpal-based client-side editor, vendored permissive packages, ViewRight toolbar/chrome,
    shared find/replace bridge.
  - Images: native viewer/editor shell with inline crop, Fabric text, adjustments, Save/Save As to png/jpg/webp, Paint handoff.
- Path-security broker and revocable binary stream protocol are implemented for file access.
- Site exists in `site/` as a legacy multi-page static snapshot; production now lives in `qwik/`.

## Known Product Gaps

- Runtime QA is still needed on real files across all formats.
- PDF still needs competitive dogfooding against SumatraPDF:
  - very large PDFs
  - mixed page sizes
  - scanned/image-only PDFs
  - password/corrupt PDFs
  - text-layer selection/find alignment
- PDF follow-ups (✅ all shipped — see commits `6bee7c0`/`eef373a`/`b9e9858` + #11 above; runtime dogfood still owed):
  - ✅ thumbnails
  - ✅ outline/bookmarks
  - ✅ rotate
  - ✅ restore last page/zoom
  - annotations are implemented (FreeText, highlight, ink, stamp; `src/documents/pdf/pdfEditor.ts:19-22`, `PdfToolbar.tsx:27-29`). The earlier "not implemented" note is out of date.
- DOCX follow-ups:
  - real Word document round-trip testing
  - finish decoupling from Eigenpal chrome where possible
  - ~~decide long-term vendor strategy~~ DONE (2026-05-24): vendored + currency mechanism, see `docs/EIGENPAL_UPGRADE.md`
- Image follow-ups:
  - runtime dogfood real image open/edit/save/reopen and Paint handoff
- HTML follow-ups:
  - relative local images/links need careful asset-scope behavior review.
  - Interactive HTML find bridge shipped; live loopback URL tabs still do not expose file/DOM find.
- Search follow-ups:
  - runtime dogfood shared `FindBar`
  - optional regex and broader filesystem/repository-wide search
- Website follow-ups:
  - review copy and screenshots once product runtime is stable
  - connect waitlist form/email backend if needed.

## Next Recommended Deep Dive

Run a structured audit like the MailRight example, but for ViewRight:

- Security: Tauri command surface, path broker, revocable stream protocol, CSP, DOMPurify/SVG/Mermaid/HTML rendering, file writes, drag-drop, dialog grants, persistence, localStorage/session data.
- Feature: per-format completeness versus best-in-class tools for MD/TXT/HTML/PDF/DOCX.
- Frontend architecture: App state, component boundaries, provider lifecycles, bundle/chunking, CSS/theme system, accessibility, keyboard behavior.
- Backend architecture: Rust command boundaries, broker invariants, persistence, watcher, error handling, binary streaming, installer/file associations.
- UX/design: document workflow, first-run, empty state, find/replace, toolbar/menu consistency, PDF/DOCX expectations, website positioning.

2026-10-07 E2E reduction: 13 Markdown insertion workflows & ownership transitions pass; image modal focus verified separately. Six further cases deleted: **426 cumulative / 373 browser E2E / 424 net reduction**. Slash-menu layering & footnote preview defects repaired; full integrated verification running. Exact inventory: `docs/TEST_QUALITY_INVENTORY_2026-10-06.md`.

Current post-deletion source verification PASS: `pnpm verify:js`, 272 files / 2,021 cases (`reduction-verify-js-r79.log`); visible-toast insertion regression PASS (`markdown-insertion-layer-r80.log`).

Interactive HTML E2E PASS (`html-interactive-r82.log`); seven additional cases deleted, remaining focused suite 20/20 PASS. **433 cumulative deletions / 380 browser E2E / 431 net reduction**; exact inventory in `docs/TEST_QUALITY_INVENTORY_2026-10-06.md`.

Verified checkpoint: full integrated browser r78 PASS, zero runtime issues; interactive HTML r82 separately PASS; `pnpm verify:js` r86 PASS (272 files / 2,014 cases). Inventory audit passes 54 original files / 433 deletions.
