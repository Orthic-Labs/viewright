> Historical: the RightKit port as it stood on 12 October 2026. Read `state.md` for the current state; versions below are not current.

Last updated: 2026-10-12T09:20:54+0530

# RightKit port status (port only; everything else is in PENDING.md)

**PAUSED 2026-10-12T09:20:54+0530 on Adrian's order, relayed by RightKit ("ask all chats to pause their work as is"). No lane is running and none will start; no build, test run or install. Only RightKit resumes this chat, on Adrian's word.**

State at the pause:
- Tree clean; everything complete is committed and pushed. Head before this note: `2a521bd8`.
- NOT installed: the Mac dev bundle with the run-time test mode. It exists only as a build output under `/Volumes/D/.rightkit-managed/rightkit-build-control/ws/cb2bd41b9d01/g/003/target/aarch64-apple-darwin/release-iterate/bundle/macos/ViewRight.app` (built at `8535d1e9`). The app in `/Applications` is still the 01:03 build from `a923d720` (snapshot 626d27e3), unopened.
- Half done, stopped: the Dell run at `2a521bd8` (lint of the dev-control flavour in both profiles, unit tests with the feature, four debug scenarios) was stopped from this side during its first lint pass; its compile on the Dell broker was left to finish on its own; no result was read and no scheduled task was left behind. Nothing of the test mode is verified on Windows.
- RightKit's independent read of `8535d1e9`: safe to install, no blocker, keychain paths textually identical; install held anyway because the test-mode gate becomes a RightKit capability. Six should-fixes go into RightKit's version, not ViewRight's copy: (1) data directory set with the service variable unset gives Off instead of Refuse; (2) no check that the test data directory is not the real one; (3) a debug-profile dev-control build now compiles the keychain stores; (4) `build.rs` depends on `CARGO_CFG_DEBUG_ASSERTIONS` with no `compile_error!` fallback; (5) no visible marker when the app is in test mode; (6) `decide` and `status_line` literals rely on dead-code elimination to stay out of release. Also on the scan: it accepts any regular file (a DMG passes falsely) and misses two marker strings.
- Release hardening, OPEN, nothing fixed (answers sent to RightKit 2026-10-12): A1 no helper can be started to do paid work (the licence gates updates only; the macOS OCR worker can be started by hand but is not a paid feature). A2 partly: (a) the Windows WebView2 process-start guard is installed (`src-tauri/src/lib.rs:178` calls `devtools::guard_process_start`); (b) `edit_image_external` hands any granted path to the OS opener and builds the Paint path from the `SystemRoot` environment variable; (c) Tauri devtools and `open_devtools` are in release by Adrian's design rule. A3 partly: `secure_update_license_set` stores a renderer-supplied record and, when no clock exists, anchors the clock with an `iat` read before the token is verified; grants are still decided only from the signed token, the native device id and the native clock.

Baseline before the port: `27249b78`. Port head: `2a521bd8`. The port is **not complete**: every Rust package is now on RightKit, but all of it resolves through the in-repo override, one front-end helper waits on npm, and no installed-package acceptance exists.

## Where it stands

| State | What |
|---|---|
| On RightKit, local code deleted, pushed | PDF engine (`rightkit-pdf` 0.2.1), watcher, headless UI hooks, atomic save and save recheck, OCR worker, persistence, path grants, site root, setup recovery, cache repair, binary stream, clipboard reading, panic capture, license classification, license refresh and anti-rollback clock (`9f81712e`) |
| Resolved through the override, not from crates.io | ocr, db, fs, license, shell, crash, logs, control, pdf, qa: all from `rk-snapshot/` = RightKit commit `3c917803`. A build with an override is a dev build and is never released. the credentials crate stays on published 0.1.2 (pre-rename line) |
| Waiting on npm | Browser QA helper adapter (written, not applied: `tasks/handoffs/2026-10-11/next-snapshot/qa-adapter`), needs `@rightkit/qa` 0.4.8 and `@rightkit/qa-chrome` 0.1.6 |
| Ruled "stays in ViewRight" by RightKit | 9 areas, see "Stays local" |

## Snapshot 3c917803 (named by RightKit 2026-10-12 08:05), adopted in `a5ac2661`; supersedes c9f222a1

- First RightKit main run green on both hosts. Fixes the macOS database-lock regression of c9f222a1 (ledger 205) and carries the rightkit-pdf placement fix (ledger 199).
- pdf: the crate source is byte-identical to the copy ViewRight's probe measured by rendered pixels: 0 misplaced and 0 vanished of 424 changed-font replacements (24 and 1 on c9f222a1), 139 same-font and 18 two-edit batch cases in place; the only cases not rendered lie off the page. ViewRight's two temporary guards were removed (`c0ee1ff4`).
- Known defects listed in the snapshot note do not touch ViewRight: it does not call `download_to_path`, does not use rightkit-job-queue, and never passes a file where a directory is expected (checked in source).
- A further snapshot is announced within hours.
- Mac, debug build, not installed: clippy clean (app and scenario crate), 14 Rust tests, upgrade, shell, formats and pdf_edit scenarios pass. Dell at `c0ee1ff4`: build clean, 11 Rust tests, four scenarios pass, no real folder touched. Full front-end suite at `c0ee1ff4`: passed (exit 0, 14 suites, 356 journeys, 0 failed).

## Earlier: snapshot c9f222a1 (named by RightKit 2026-10-12 04:15), adopted in `66de784a`, `9f81712e`, `b2d111ca`

- `rightkit-pdf` 0.2.0 -> 0.2.1 after the 25-file corpus probe on this copy: add text 25 of 25 (IRS-form regression gone), same-font 2,862 of 2,864, changed-font 407 of 449 with only expected refusals, file mode kept on 3,294 saves, no neighbour moved more than 0.5 pt. Open finding with RightKit: a changed-font replacement on fed-annual.pdf page 7 alters the extracted text of two neighbouring islands (minimal case in `tasks/handoffs/2026-10-12/pdf-neighbour-text`; also on published 0.2.0).
- License refresh and clock cut over with the pre-written patch. Not yet exercised against a real paid license.
- Paste reading covered on macOS through a private pasteboard (`take_item_from_with`); the user's clipboard is never touched. Windows keeps the snapshot-injection cover.
- `rightkit-qa` per-product cap: the raised cap and its RIGHTKIT GAP marker are removed.
- Not used by ViewRight: `EngineTarget`, `IdleOptions`. DevTools policy: nothing built until Adrian has seen RightKit's design.
- ViewRight no longer uses rightkit-tauri-shell's `TrafficLights` (`4f636fff`).

## Evidence (debug `qa-native` builds, not installed)

| Check | Mac | Dell |
|---|---|---|
| Clippy, app and scenario crate, at `b2d111ca` | clean | app and scenario binaries build |
| Rust unit tests | 16 pass at `c69cfa2f` | 13 pass at `1a9f7f0d` |
| Real-app scenarios: upgrade, shell, formats, pdf_edit | all pass on snapshot c9f222a1 | all pass on snapshot c9f222a1 at `b2d111ca` and `1a9f7f0d` |
| Real user folders touched by tests | none | none (0 files in 10 real ViewRight folders, at `4186eaca`, `b2d111ca` and `1a9f7f0d`) |
| Full front-end suite | passed at `4186eaca` (exit 0, 354 journeys); passed at `dd79e4a7` 2026-10-12 05:38 (exit 0, 14 suites, 354 journeys, 0 failed); run at `b008cdde` failed (326 passed, 1 journey timed out under disk load, later suites not run); rerun on a quiet machine passed at `f5973fbe` 2026-10-12 (exit 0, 14 suites, 356 journeys, 0 failed) | n/a |

Dev builds installed: Mac and Dell from `a923d720` (2026-10-12 01:03 and 01:07), not opened. They predate snapshot c9f222a1.

## How release builds are kept free of the test surface (`9dcf672e`, `8535d1e9`)

- The test surface (control server, QA folder keys, QA control commands, in-memory licence stores) is compiled only with feature `dev-control`. `right-release dev` passes it; no release command does.
- Enforced mechanically, not by convention: `the right-release releaseSwitches scan (right-release.config.mjs)` scans the built release binary for the control server's marker, its start-up line and every QA key and command name, and both release build scripts run it before anything is signed; `release:truth` fails if a test feature is a default feature, if any release command passes one, or if a release script stops running the scan.
- In a dev build the surface is inert unless the process is launched under test (service variable AND an absolute isolated data directory): otherwise no control plugin, no listener, the real keychain, normal single-instance behaviour. A test launch with a bad data directory refuses to start.
- State: compiles clean in five configurations on the Mac, 15 Rust tests; on the Mac the scan, the three refusal cases and all four real-app scenarios pass against the built dev bundle in test mode with isolated data (`2a521bd8`); not installed; Windows not verified; the gate and the scan move into RightKit for every app.

## Waiting on RightKit

| Item | State |
|---|---|
| Publication of the overridden crates to crates.io (then each override line is removed) | RightKit publication review in progress |
| `@rightkit/qa` 0.4.8, `@rightkit/qa-chrome` 0.1.6 on npm | unpublished. RightKit's stated order: green run, third read of fs, process and http, snapshot, crates, then npm. ViewRight's reading of the npm packages (2026-10-12) found that 9 packages would have published whatever built output was on disk; fixed on RightKit main (`23f2c559`, `bdf35c60`) |
| Guard that refuses a real per-user folder to a process under test (replaces ViewRight's local `refuse_prompting_path`) | not in c9f222a1 (RightKit branch `mac/under-test-guard`) |
| Installed-package acceptance of RELEASE artifacts with identity binding, both platforms | RightKit ledger #56. For DEV builds the rule changed 2026-10-12 08:40 (Adrian, relayed by RightKit): the test surface belongs in the installed dev build and never in a release; ViewRight is building the run-time test mode and the release-binary check, which RightKit will then own for every app (PENDING row 10) |
| rightkit-pdf ledger 219: one heading on irs-w9.pdf page 1 refuses a same-font edit with `MalformedContent`, and the error carries no cause (pre-existing; reproducer in `tasks/handoffs/2026-10-12/pdf-neighbour-text/dump-island.rs`) | recorded by RightKit, after publication |
| DevTools inside opened HTML content only (Adrian's standing design rule) | RightKit design written (`docs/plans/2026-10-11-viewright-content-devtools-design.md`, branch `mac/devtools-policy`); nothing built until Adrian has seen it |
| Control command handlers receive the whole request object, not the argument string | reported; ViewRight unwraps it locally |

## Done (pushed)

| Area | Replaced by | Local code removed | Commit |
|---|---|---|---|
| Stale RightKit pins | Published versions (npm and cargo) | none needed | `3922aaa7`, `fdab472e`, `67c98e4d`, `b07ae5b6` |
| PDF engine crate `src-tauri/crates/pdf` | `rightkit-pdf` 0.2.0 | crate deleted (~4,600 lines) | `ebcf0feb` |
| Document watcher debounce and grant trait | `rightkit-file-watch` `FileSetWatcher` | ~100 lines | `2ccd71c9` |
| `floatingViewport.ts`, `toastBus.ts` | `@rightkit/platform-ui/headless` | both files deleted | `ff11bf30` |
| Theme variable writes | `@rightkit/theme` `applyTokens` | inline loop | `1589fd05` |
| Toast viewport | `@rightkit/react-shell` `ToastViewport` (ViewRight row markup) | ~48 lines | `e9913889` |
| `useModalDismiss.ts` and menu/backdrop dismissal | `platform-ui` `useModalDismiss`, `useDismiss` | file deleted | `078d31bd` |
| `useFocusTrap.ts` | `platform-ui` `useFocusTrap` | file deleted | `dfab6da2` |
| Palette list navigation and exit transition | `platform-ui` `useListNavigation`, `useExitTransition` | inline logic | `e3ad69b2` |
| Panic detail scrubbing | `rightkit-logs` `scrub_text`, `redact_quoted` | n/a (hardening) | `bdcb173f` |
| Sidebar menus' close-after-action | `platform-ui` 0.2.7 `useExitTransition` | local wrappers | `1010dd3c` |
| PDF zoom clamp, loader init (7 of 8 sites), search highlight | `@rightkit/pdf-ui` 0.1.6 `clampScale`, `pdfDocumentInit`, `highlightSpan` | inline code | `1010dd3c` |
| `@rightkit/media-ui` 0.3.2 → 0.3.4 | published version; focus ring suppressed by one host rule | n/a | `1010dd3c` |

## Stays local (ruled by RightKit; not part of the port)

| Area | Reason |
|---|---|
| Sidebar tree, tab strip, fused chrome | Locked look; no owner |
| Markup and classes of dialogs, context menus, command palette | Locked look; behaviour comes from `platform-ui` headless (ledger #96) |
| Settings panel, sections, controls (`@rightkit/settings-ui`) | Styled components do not fit; saving would be ~20 lines |
| Settings mirror (`rightkit-app-settings`) | One database row that diagnostics also reads at startup; file store gains nothing |
| Native menu bridge (`@rightkit/tauri-shell`) | Custom-id routing and enabled state are covered by the shell menu; only checked state, submenus and role overrides are missing (`docs/rightkit-exceptions/M1.md#b1-native-menu`) |
| PDF viewer, search, thumbnails, loader (`@rightkit/pdf-ui` styled viewer) | Read-only subset; would lose page unload, links, search options |
| PDF password flow, range-transport load, text-content source | `pdf-ui` 0.1.6 versions differ in behaviour |
| Native PDFKit view, file associations, Rust updater | No RightKit owner |
| HTML media streaming (`rightkit-playback`, `rightkit-ffmpeg`) | No fit: ViewRight has no FFmpeg, probe or playback code |

## Defects found during the port

| Defect | Whose | State |
|---|---|---|
| Sidebar re-renders every tree row on any tree change; a 5,000-entry folder on the path to the open file freezes the app | ViewRight, pre-existing | Fix written (see PENDING.md #1); full suite running before commit; Windows proof outstanding |
| TXT editor lifecycle journey fails intermittently (4 of 8 on pre-port source) | ViewRight test, pre-existing | Fixed, `d27805ca` |
| Navigation timeouts in browser QA after a Markdown edit | ViewRight harness, pre-existing | Fixed, `d27805ca`; one full green run |
| `rightkit-pdf` 0.2.0: hostile PDF can crash, loop or exhaust memory during text inspection; shared content streams edited on all pages | RightKit | Reachable only when a user opens the file and turns on "Edit PDF text". Fix in a RightKit lane. Running inspection in a separate process is a backlog candidate, not part of the port. |
| `rightkit-pdf` 0.2.1: edits dropped word spaces on LaTeX PDFs | RightKit | Fixed in RightKit's tree; my render check passed; publication held for the security findings |

## Standing rules for this work

Added 2026-10-11 late (after a memory incident on the Mac): memory-heavy runs on the Mac (real models, simulators and similar) go one at a time across all chats and are never left running when a run or a session ends. A test never starts an app on the user's real data folder. After any restart, check for and stop leftovers of this chat first.

Dev builds only; no signing, notarization, release or publication. No suggested-task chips, new chats or worktrees; side issues are fixed in this chat or reported here. Exact published RightKit versions only; no path, git or workspace dependencies.

