Last updated: 2026-10-12T04:00:50+0530

**Resumed 2026-10-11 18:33. From 20:10: the 8 items blocked on unpublished Rust crates proceed now through the sanctioned `[patch.crates-io]` override to the RightKit consumer snapshot (RightKit commit 63820178), each marked `# RIGHTKIT OVERRIDE`; `rightkit-secrets` stays on published 0.1.2.**

# RightKit port status (port only; everything else is in PENDING.md)

Baseline before the port: `27249b78`. Port head: `1010dd3c`. Port is **not complete**.

## Summary

| State | Count | What |
|---|---|---|
| Cut over, local code deleted, pushed | 13 | See "Done" |
| Written, not committed | 0 | |
| Waiting on npm publish | 1 | QA harness adapter (`@rightkit/qa` 0.4.8) |
| Blocked on an unpublished RightKit version | 8 | See "Blocked" |
| Ruled "stays in ViewRight" by RightKit | 9 | See "Stays local" |

Acceptance evidence (debug `qa-native` builds, not installed): Mac passes the PDF edit, shell and formats real-app scenarios; Windows: the page freeze is fixed in the working tree (PENDING #1); all three scenarios pass there once (19:10). No installed-package acceptance exists on either platform.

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
| Sidebar menus' close-after-action | `platform-ui` 0.2.7 `useExitTransition` | local wrappers | `1010dd3c` |
| PDF zoom clamp, loader init (7 of 8 sites), search highlight | `@rightkit/pdf-ui` 0.1.6 `clampScale`, `pdfDocumentInit`, `highlightSpan` | inline code | `1010dd3c` |
| `@rightkit/media-ui` 0.3.2 → 0.3.4 | published version; focus ring suppressed by one host rule | n/a | `1010dd3c` |

## In working tree (not committed)

Nothing. Head `4186eaca` is pushed.

## Since the last refresh

- `4f636fff`: ViewRight no longer uses rightkit-shell's `TrafficLights`. The 50 pt window-button shift ended with `4d7e0008`; the leftover command, state and event arm are deleted. The shell scenario now proves on the debug build (not installed) that the buttons stay at baseline on collapse and expand.
- `4186eaca`: every folder the app resolves goes through `app_paths`; under `cargo test` it is a per-process temp root with a guard test; the real-app scenarios pass `RIGHTKIT_VIEWRIGHT_QA_DATA_DIR`. Mac: clippy clean, 14 Rust tests pass, all four scenarios pass on the debug build, no real ViewRight folder touched. Dell: run in progress.
- Full front-end suite at `4186eaca`: passed 2026-10-12 03:50 (exit 0, 14 suites, 354 journeys, 0 failed).

## Waiting on npm publish

| Area | Owner | Note |
|---|---|---|
| Browser QA helper module (`scripts/qa-browser-functional-helpers.mjs`, 320 lines, 45 importing scripts) | `@rightkit/qa` 0.4.3 | RightKit ruled: adapt to 0.4.7 (with `@rightkit/qa-chrome` 0.1.5). Read from source, 0.4.7 covers 2 of 19 helpers; RightKit accepted an 11-item gap list in full and is building it as `@rightkit/qa` 0.4.8; adopt when it is on the registry. Five app-specific helpers stay in ViewRight by agreement. |

## Full front-end suite: passed 2026-10-12 01:00 on head `0b62e053` (exit 0, 14 suites, 353 journeys, 0 failed), which includes the snapshot 626d27e3 adoption `8f5ceb35`

| Package | From | To |
|---|---|---|
| `@rightkit/legal-ui` | 0.2.1 | 0.2.2 |
| `@rightkit/qa-chrome` | 0.1.3 | 0.1.5 |

Installed, lockfile verified, typecheck passes; committed for handoff without a green full run. `@rightkit/release` stays 0.2.151: 0.2.153 is in RightKit's version record but not on the npm registry. All Rust pins match the registry.

## In progress through the sanctioned override (started 2026-10-11 20:15)

RightKit crates not yet on crates.io resolve from `rk-snapshot/` (copy of RightKit commit 63820178, "not a release": its own notes list test or lint failures remaining in fs, license and shell) via `[patch.crates-io]` lines marked `# RIGHTKIT OVERRIDE` in `src-tauri/Cargo.toml`. Each cutover lands only where equivalence with the local code is shown from the source; anything that would regress stays local and goes to RightKit as a gap.

| Item | Target | State |
|---|---|---|
| OCR crate pin | `rightkit-ocr` 0.2.1 | pinned through the override; app compiles on Mac |
| OCR worker (`ocr_worker.rs`) | `rightkit-ocr` 0.2.1 | committed: local framing and supervision deleted (331 to about 75 lines); compiles, 13 Rust tests pass on Mac; not yet exercised with a real OCR run |
| Atomic save core (`documents.rs`) | `rightkit-fs` 0.3.4 | committed: 121 local lines replaced by `AtomicWriter` (file 685 to 618 lines); compiles, concurrent-save test passes on Mac; real-app save check pending. Differences, both safer: an existing file's Unix mode is now kept (was reset), and no `.bak` copy is made during a save |
| Panic capture | `rightkit-crash` 0.2.1 sink | NOT moved: 0.2.1 would lose panic records (sink skipped if thread spawn fails; other-thread panics dropped during the sink wait; unbounded backtrace capture). Four gaps sent to RightKit 20:22 |
| Persistence migration and quarantine | `rightkit-db` 0.4.0 | committed: local migrator and quarantine deleted; reads the existing `_migrations` table directly. Proven on Mac by the real-app upgrade scenario: a real version-5 schema opens unchanged, a genuine version-4 schema migrates to 5, a corrupt file is quarantined beside a fresh database. The first runs used real rows and showed no table losing rows; since 21:50 seeds are emptied of user rows before launch (they caused a file-access prompt), so row preservation is no longer exercised. On Windows the corrupt-file case passes; the schema cases need `sqlite3`, which the Dell lacks |
| Shell modules (8) | `rightkit-shell` 0.3.0 | committed; clippy clean, 13 Rust tests and the Mac real-app scenarios pass (debug build). Moved: `path_broker` (thin wrapper, 382 to 138 lines), `site_root` (395 to 145), `setup_recovery` (136 to 43), cache repair in `startup_cache`, range parsing in `stream_http`, DIB conversion and purge in `clipboard`. NOT moved, gaps going to RightKit: `traffic_lights` (needs the whole plugin state and its lifecycle hooks), `binary_stream` (no observer hook for the PDF bench counters), clipboard reading (different text and file sources on macOS, Windows reader never compiled upstream), cache root resolution |
| License plumbing | `rightkit-license` 0.2.0 | committed; clippy clean, Mac real-app scenarios pass (debug build); no licence-flow scenario exists, so classification and clock are proven by compile and upstream tests only. Moved: lifecycle classification, clock decision logic, stored clock format (`license_clock.rs` deleted, `license.rs` 919 to 812 lines). NOT moved, gaps going to RightKit: refresh and the stateful clock (need a keychain-backed clock store and a refresh judge without one), exact message texts, first re-anchor rule. Storage stays on `rightkit-secrets` 0.1.2 as instructed. The snapshot crate's own `file_store` test does not compile (ViewRight does not use that store) |
| `rightkit-pdf` 0.2.1 | next snapshot | held: RightKit confirmed 63820178 lacks the third-read fixes (in 6e140b48); pin stays 0.2.0 until RightKit names the next snapshot, then corpus probe, render check and edit scenario |
| `rightkit-secrets` | stays on published 0.1.2 | by instruction |

## Adoption of snapshot 626d27e3 (named by RightKit 2026-10-11 23:50): committed `8f5ceb35`, verified on Mac and Windows; full front-end suite green

Mac evidence (debug build): cargo check, clippy -D warnings, 13 Rust tests, guards, and the real-app scenarios upgrade, shell, formats and PDF edit all pass. The scenarios ran with `RIGHTKIT_QA_ROOT_CAP_BYTES` raised to 8 GB: `rightkit-qa` 0.2.16 refuses to start while the shared `/private/tmp/rightkit-qa` holds more than 4 GB, and 4.6 GB of it was other apps' old homes (reported to RightKit).

`rk-snapshot/` refreshed to 626d27e3 (adds `rightkit-control` 0.3.0 and `rightkit-qa` 0.2.16). Applied: panic capture on `rightkit-crash` 0.2.1, the save recheck on `commit_checked`, and the four shell pieces (window buttons, PDF byte stream, cache root, clipboard reading). Pins moved: control 0.3.0 with feature `qa-control`, logs 0.2.2, crash 0.2.1; scenarios on `rightkit-qa` 0.2.16. The app compiles on Mac; clippy, Rust tests and scenarios running. NOT adopted from this snapshot: the license refresh and clock patch (its safe-degrade for an unopenable lock is only on RightKit main; without it an unwritable data folder would fail every licence check), the range-rejected HEAD flag, the file sync before a checked commit (the local re-open-and-sync stays). `rightkit-pdf` stays on 0.2.0: the corpus probe of 0.2.1 (2026-10-12, 25 PDFs, 170 pages; `tasks/handoffs/2026-10-11/pdf-021-probe/`) found a regression (Add text and changed-font replacement fail with `compose:malformed_content` on three IRS forms where 0.2.0 succeeds) and the snapshot's manifest cannot be used as an override (workspace inheritance). Same-font replacement is clean (2,862 of 2,864). Sent to RightKit. `rightkit-secrets` stays on published 0.1.2.

## Adoption list written before the snapshot (kept for reference)

ViewRight's side is pre-written as three patches in `tasks/handoffs/2026-10-11/next-snapshot/` (crash and save recheck, the four shell pieces, license refresh and clock). They apply cleanly together on the current head. None is applied, compiled or tested: they were written against RightKit's uncompiled working tree. Adoption = refresh `rk-snapshot/`, apply, compile, run Rust tests, the real-app scenarios on both machines and the full front-end suite, then commit.

| Local code to remove | RightKit API to use |
|---|---|
| `traffic_lights` | `app.manage(TrafficLights::default())`, `set_offset`, forward window events to `TrafficLights::handle_window_event` |
| `binary_stream` | `stream::serve` with `StreamPolicy::observer` (Resolved, Head, RangeServed, FullServed, RangeRejected, BytesRead) feeding the PDF bench counters |
| cache root in `startup_cache` | `ensure_http_cache_dir_with(identifier, dirs::cache_dir)` |
| clipboard reading | `ClipboardOptions { image_preference: DibFirst, custom_max_bytes }` via `ShellBuilder::clipboard_options`; map the wire value "none" to ViewRight's "empty" |
| license refresh and stateful clock | `ClosureClockStore::new(lock_path, get, set)` over the keychain entry; `judge_refresh_response(params, response, prior)`; `LifecycleMessages` via `LifecycleContext::with_messages`; rejected-token `exp`/`iat` from `RefreshJudgement::Rejected { token }` |
| first-anchor rule | Ruled by RightKit: store `max(wall, iat)`, not `iat`; change ViewRight's rule at cutover |
| manual flush before the save recheck | `AtomicWriter::commit_checked(|temp_path| ..)` |
| `rightkit-control` feature name (`src-tauri/Cargo.toml`, the optional QA control server) | `rightkit-control` 0.3.0 renames `tauri-plugin` to `qa-control`; stays behind `qa-native` |
| the path guard and workspace handling in `src-tauri/qa-e2e/tests` | `rightkit-qa` launch guard and home clean-up; delete the local duplicate at adoption |
| panic capture | `rightkit-crash` once its four hook gaps are fixed |
| `rightkit-pdf` 0.2.0 | 0.2.1 from the snapshot RightKit names, after corpus probe, render check and edit scenario |

## Waiting on RightKit (moved from PENDING.md 2026-10-12; numbers are the old PENDING numbers)

| Item | State |
|---|---|
| `rightkit-pdf` 0.2.0 hostile-file handling in text inspection (crash, loop, memory); reachable only via "Edit PDF text" | blocked on RightKit `rightkit-pdf` 0.2.1 |
| Installed native acceptance on Windows | blocked on RightKit ledger #56 (installed-package lane); debug-build scenarios are #12 |
| Installed-package acceptance with identity binding, both platforms | blocked on RightKit ledger #56 |
| `rightkit-license` 0.2.0 (blocks the license cutover, ~1,400 lines) | blocked on RightKit: its review and fixes are in progress there |
| DevTools design rule (Adrian, standing): available inside opened HTML content, never on ViewRight's own UI | blocked on Adrian seeing RightKit's design: today every preview is an iframe in the main webview, so the inspector covers the whole webview. RightKit wrote a design to move previews into their own content webviews (rightkit `docs/plans/2026-10-11-viewright-content-devtools-design.md`, branch `mac/devtools-policy`). Nothing is built from it until Adrian has seen it |

## Blocked on an unpublished RightKit version (table below predates the override)

| ViewRight code still local | Needs | Why not now |
|---|---|---|
| `path_broker`, `binary_stream`, `stream_http`, `site_root`, `clipboard`, `setup_recovery`, `startup_cache`, `traffic_lights` (~1,900 lines) | `rightkit-shell` 0.3.0 | 0.2.0 lacks site-root serving, per-type stream caps, modular install, exact recovery path, ViewRight's clipboard contract, and the nine authority tests |
| Persistence migration and quarantine in `persistence.rs` (~100 lines) | `rightkit-db` 0.4.0 | Needs import from ViewRight's `_migrations` table and quick-check recovery; without them existing installs re-run migrations |
| `ocr_worker.rs` (~280 lines), incl. local framing and process supervision | `rightkit-ocr` 0.2.1 | Needs parent pid/stage events, typed error kinds, separate canary deadline |
| License plumbing in `commands/license.rs`, `license_clock.rs` (~1,400 lines) | `rightkit-license` / `@rightkit/license` 0.2.0 | Lifecycle classification, anti-rollback clock and refresh have no owner before 0.2.0; publishes after RightKit's own review |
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
| Mac | Real-app upgrade, shell, formats and PDF edit scenarios (debug `qa-native`, not installed) | Passed at `8f5ceb35` (snapshot 626d27e3) 2026-10-11 23:47 |
| Mac | Real-app formats scenario (debug `qa-native`, not installed): Markdown and text edit, save and on-disk check; image; HTML preview | Passed (`1ae05c5c`) |
| Mac | Full front-end suite at `0b62e053` | Passed 2026-10-12 01:00 (exit 0, 14 suites, 353 journeys) |
| Windows | Dev build of `ebcf0feb` compiled and installed; clippy and tests | Passed |
| Windows | Real-app upgrade (corrupt-file case), PDF edit, shell and formats scenarios (debug `qa-native`, not installed) | Passed on the Dell at `8f5ceb35` (snapshot 626d27e3) 2026-10-11 23:52. Clipboard reading and the window-button code are not exercised by these scenarios |
| Both | Installed-package acceptance | None (RightKit ledger #56) |

Installed builds (dev, unsigned for distribution, built on the override snapshot 626d27e3, not opened or checked after install): Windows (Dell) 0.1.165 from `a923d720`, installed 2026-10-12 01:07.

## Defects found during the port

| Defect | Whose | State |
|---|---|---|
| Sidebar re-renders every tree row on any tree change; a 5,000-entry folder on the path to the open file freezes the app | ViewRight, pre-existing | Fix written (see PENDING.md #1); full suite running before commit; Windows proof outstanding |
| TXT editor lifecycle journey fails intermittently (4 of 8 on pre-port source) | ViewRight test, pre-existing | Fixed, `d27805ca` |
| Navigation timeouts in browser QA after a Markdown edit | ViewRight harness, pre-existing | Fixed, `d27805ca`; one full green run |
| `rightkit-pdf` 0.2.0: hostile PDF can crash, loop or exhaust memory during text inspection; shared content streams edited on all pages | RightKit | Reachable only when a user opens the file and turns on "Edit PDF text". Fix in a RightKit lane. Running inspection in a separate process is a backlog candidate, not part of the port. |
| `rightkit-pdf` 0.2.1: edits dropped word spaces on LaTeX PDFs | RightKit | Fixed in RightKit's tree; my render check passed; publication held for the security findings |

## Test reliability

A full `pnpm test` run takes about 35 minutes and can fail without a product change. Runs today on unchanged or unrelated code failed on: a navigation timeout after Markdown edits (4 times), the TXT lifecycle journey (once), a Markdown typing timeout (once). Nothing is committed without a run that exits 0 with all 13 suites.

## Standing rules for this work

Added 2026-10-11 late (after a memory incident on the Mac): memory-heavy runs on the Mac (real models, simulators and similar) go one at a time across all chats and are never left running when a run or a session ends. A test never starts an app on the user's real data folder. After any restart, check for and stop leftovers of this chat first.

Dev builds only; no signing, notarization, release or publication. No suggested-task chips, new chats or worktrees; side issues are fixed in this chat or reported here. Exact published RightKit versions only; no path, git or workspace dependencies.
