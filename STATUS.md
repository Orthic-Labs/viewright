# RightKit port status

Updated: 2026-10-11 13:40 IST. Updated every turn while the port is in progress.
Baseline before the port: `27249b78`. Pushed head: `bdcb173f`. Port is **not complete**.

## Summary

| State | Count | What |
|---|---|---|
| Cut over, local code deleted, pushed | 10 | See "Done" |
| Written, not committed (waiting on a green test run) | 4 | See "In working tree" |
| Not started, RightKit version is published | 1 | QA harness adapter |
| Blocked on an unpublished RightKit version | 8 | See "Blocked" |
| Ruled "stays in ViewRight" by RightKit | 9 | See "Stays local" |

Acceptance evidence: Mac real-app PDF edit passes on a debug `qa-native` build. Windows real-app run has not passed. No installed-package acceptance exists on either platform.

## Done (pushed)

| Area | Replaced by | Local code removed | Commit |
|---|---|---|---|
| Stale RightKit pins | Published versions (npm and cargo) | none needed | `3922aaa7`, `fdab472e`, `67c98e4d`, `b07ae5b6` |
| PDF engine crate `src-tauri/crates/pdf` | `rightkit-pdf` 0.2.0 | crate deleted (~4,600 lines) | `ebcf0feb` |
| Document watcher debounce and grant trait | `rightkit-watch` `FileSetWatcher` | ~100 lines | `2ccd71c9` |
| `floatingViewport.ts`, `toastBus.ts` | `@rightkit/platform-ui/headless` | both files deleted | `ff11bf30` |
| Theme variable writes | `@rightkit/theme` `applyTokens` | inline loop | `1589fd05` |
| Toast viewport | `@rightkit/app-shell` `ToastViewport` (ViewRight row markup) | ~48 lines | `e9913889` |
| `useModalDismiss.ts` and menu/backdrop dismissal | `platform-ui` `useModalDismiss`, `useDismiss` | file deleted | `078d31bd` |
| `useFocusTrap.ts` | `platform-ui` `useFocusTrap` | file deleted | `dfab6da2` |
| Palette list navigation and exit transition | `platform-ui` `useListNavigation`, `useExitTransition` | inline logic | `e3ad69b2` |
| Panic detail scrubbing | `rightkit-logs` `scrub_text`, `redact_quoted` | n/a (hardening) | `bdcb173f` |

## In working tree (not committed)

Waiting on a full `pnpm test` run that exits 0 with 13 suites. Three runs on this tree failed on test-harness timing, not on these changes (see "Test reliability").

| Change | Detail |
|---|---|
| Sidebar menus' close-after-action | `platform-ui` 0.2.7 `useExitTransition`; both menus |
| PDF headless helpers | `@rightkit/pdf-ui` 0.1.6: `clampScale`, `pdfDocumentInit` (7 of 8 call sites), `highlightSpan` |
| `@rightkit/media-ui` 0.3.4 | Bumped; new focus ring suppressed by one CSS rule so the image view is unchanged |
| Harness fixes | Unsaved-work prompt accepted for the whole navigation; TXT journey clears storage before the app boots |

## Not started (RightKit side is ready)

| Area | Owner | Note |
|---|---|---|
| Browser QA helper module (`scripts/qa-browser-functional-helpers.mjs`, 320 lines, 45 importing scripts) | `@rightkit/qa` 0.4.3 | Adapter under the same local names; own test run. Fake Tauri host, journey runner and build fingerprint stay local. |

## Blocked on an unpublished RightKit version

| ViewRight code still local | Needs | Why not now |
|---|---|---|
| `path_broker`, `binary_stream`, `stream_http`, `site_root`, `clipboard`, `setup_recovery`, `startup_cache`, `traffic_lights` (~1,900 lines) | `rightkit-shell` 0.3.0 | 0.2.0 lacks site-root serving, per-type stream caps, modular install, exact recovery path, ViewRight's clipboard contract, and the nine authority tests |
| Persistence migration and quarantine in `persistence.rs` (~100 lines) | `rightkit-db` 0.4.0 | Needs import from ViewRight's `_migrations` table and quick-check recovery; without them existing installs re-run migrations |
| `ocr_worker.rs` (~280 lines), incl. local framing and process supervision | `rightkit-ocr` 0.2.1 | Needs parent pid/stage events, typed error kinds, separate canary deadline |
| License plumbing in `commands/license.rs`, `license_clock.rs` (~1,400 lines) | `rightkit-license` / `@rightkit/license` 0.2.0 | Lifecycle classification, anti-rollback clock and refresh have no owner before 0.2.0; publishes after Adrian's review |
| Atomic save core in `documents.rs` (~70 lines) | `rightkit-fs` 0.3.4 | `AtomicWriter::create_with` is not in published 0.3.3 |
| Panic capture via shared report | `rightkit-crash` with a `sink` callback | Swap as-is would remove panics from the diagnostics export |
| `rightkit-pdf` 0.2.0 → 0.2.1 | `rightkit-pdf` 0.2.1 | Held by RightKit: independent security read found 8 serious issues |
| Pins `rightkit-watch` 0.3.2, `rightkit-secrets` 0.1.3 | crates.io publish | Not yet on the registry |

## Stays local (ruled by RightKit; not part of the port)

| Area | Reason |
|---|---|
| Sidebar tree, tab strip, fused chrome | Locked look; no owner |
| Markup and classes of dialogs, context menus, command palette | Locked look; behaviour comes from `platform-ui` headless (ledger #96) |
| Settings panel, sections, controls (`@rightkit/settings-ui`) | Styled components do not fit; saving would be ~20 lines |
| Settings mirror (`rightkit-settings`) | One database row that diagnostics also reads at startup; file store gains nothing |
| Native menu bridge (`@rightkit/shell`) | Package has no checked state or custom-id routing |
| PDF viewer, search, thumbnails, loader (`@rightkit/pdf-ui` styled viewer) | Read-only subset; would lose page unload, links, search options |
| PDF password flow, range-transport load, text-content source | `pdf-ui` 0.1.6 versions differ in behaviour |
| Native PDFKit view, file associations, Rust updater | No RightKit owner |
| HTML media streaming (`rightkit-playback`, `rightkit-media`) | No fit: ViewRight has no FFmpeg, probe or playback code |

## Acceptance evidence

| Platform | Evidence | State |
|---|---|---|
| Mac | Real-app PDF edit scenario (`src-tauri/qa-e2e`, debug `qa-native`): replace text, add text, save, re-inspect saved file | Passed |
| Mac | Rust fmt, clippy, tests at `bdcb173f` | Passed |
| Mac | Full front-end suite at `b07ae5b6` | Passed (13 suites) |
| Windows | Dev build of `ebcf0feb` compiled and installed; clippy and tests | Passed |
| Windows | Real-app PDF edit scenario | Not passed: sidebar freeze under the QA home (see below); needs `rightkit-qa` 0.2.16 or the sidebar fix |
| Both | Installed-package acceptance | None (RightKit ledger #56) |

Installed builds: Windows (Dell) has dev build 0.1.165 from `ebcf0feb`, installed 2026-10-11 02:27. Mac `/Applications/ViewRight.app` is 0.1.165 dated 2026-10-06, which predates the port; the Mac dev build of the port was dropped by a broker restart and has not been re-run.

## Defects found during the port

| Defect | Whose | State |
|---|---|---|
| Sidebar re-renders every tree row on any tree change; a 5,000-entry folder on the path to the open file freezes the app | ViewRight, pre-existing | Cause found in `ExplorerTree.tsx`; fix planned in this chat after the running test finishes |
| TXT editor lifecycle journey fails intermittently (4 of 8 on pre-port source) | ViewRight test, pre-existing | Fix in working tree: clear storage before the app boots |
| Navigation timeouts in browser QA after a Markdown edit | ViewRight harness, pre-existing | Fix in working tree: keep accepting the unsaved-work prompt until navigation settles (inferred cause, not yet proven by a run) |
| `rightkit-pdf` 0.2.0: hostile PDF can crash, loop or exhaust memory during text inspection; shared content streams edited on all pages | RightKit | Reachable only when a user opens the file and turns on "Edit PDF text". Fix in a RightKit lane. Running inspection in a separate process is a backlog candidate, not part of the port. |
| `rightkit-pdf` 0.2.1: edits dropped word spaces on LaTeX PDFs | RightKit | Fixed in RightKit's tree; my render check passed; publication held for the security findings |

## Test reliability

A full `pnpm test` run takes about 35 minutes and can fail without a product change. Runs today on unchanged or unrelated code failed on: a navigation timeout after Markdown edits (4 times), the TXT lifecycle journey (once), a Markdown typing timeout (once). Nothing is committed without a run that exits 0 with all 13 suites.

## Standing rules for this work

Dev builds only; no signing, notarization, release or publication. No suggested-task chips, new chats or worktrees; side issues are fixed in this chat or reported here. Exact published RightKit versions only; no path, git or workspace dependencies.
