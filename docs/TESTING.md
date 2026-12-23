# Testing ViewRight

## Policy (Adrian, 2026-12-23, OD-44)

Write the regression test at the lowest layer that can genuinely reproduce the bug, and run that focused test first with the warm local cache.

- **Unit:** does the rule work? Parsing, calculations, validation and state changes, with their edge cases, without launching the app.
- **Integration:** do the pieces agree? Command payloads between the interface and Rust, real migrations against temporary databases, and whether a refused or failed operation leaves state unchanged.
- **Journey in the app:** can someone use it? Add one when the bug depends on wiring, packaging, OS behavior or what the user sees.

Test no mocks and no implementation details. Unit tests alone never prove that a feature works. Delete a test only if it protects no distinct behavior, never because a broader test also runs the feature. This replaces the "end-to-end tests only" rule of 3 November 2026; no approval is needed to add a test. The full rule is D7 and D9 of `rightkit/docs/E2E-TESTING-STANDARD.md`.

No dev or test-mode code keyed on build profile: no `cfg(debug_assertions)`, no `import.meta.env.DEV`/`MODE`, no browser-QA build flag, no `bench-native` feature. Journeys run against the installed build.

Data rule for journeys (Adrian, 2026-11-03, GC-A10): they run on the live installed dev app against real data, with rightkit-qa snapshotting and restoring the data folder and Keychain items around each journey (rightkit#1437). No fixture databases, seeded keys, isolated keychain, in-memory credential store or dummy data. `rightkit-qa` requires an armed snapshot before launching control. Installed acceptance requires a VR snapshot declaration, verified restore & an installed binary. Made-up data belongs only in unit and integration tests.

## Checks

| Check | Command |
|---|---|
| Types | `pnpm exec tsc --noEmit` |
| Lint, changed files | `pnpm exec biome lint <files>` |
| Repository rules, formatting, lockfiles | `gate preflight .` |
| Compile, Rust lints, frontend build | `gate build . --workspace src-tauri` |
| Version, identity and update-channel facts | `pnpm release:truth` |
| Checkout and update routes in `functions/` | `scripts/qa-functions-consolidation.mjs` (suite `checkout-http`) |

`pnpm test` runs the frontend tests in `src`. The first one, the restart after an update (`src/settings/publishedSections.test.tsx`), has not run yet: its packages come with the lockfile refresh after the RightKit release. In Rust, only the command-line tool has tests below the journeys (two, in `src-tauri/cli/src/main.rs`).

## Journeys

A journey drives the real app and checks what a person would see, or the bytes on disk. The steps are in [`qa/journeys/`](qa/journeys); the Rust tests that run them are in [`src-tauri/qa-e2e/tests`](../src-tauri/qa-e2e/tests), one file per page with the same name. Results go in [`qa/ACCEPTANCE.md`](qa/ACCEPTANCE.md), nowhere else.

Five pages have no Rust test and are done by hand: `licence-command`, `markdown-untouched`, `pdf-redact`, `pdf-tools` and `windows-print`.

How a run works:

- `VIEWRIGHT_QA_BIN` must name the built app as an absolute path.
- Every journey enters through `common::run_journey`. A RightKit run lock covers it from start to teardown, so one journey runs at a time on a computer.
- `common::qa_launch` starts the app hidden, opens the sample file, accepts the legal page and waits for the workspace.
- The app must be built with the `qa-native` feature. That feature adds the control server and never ships: `right-release.config.mjs` lists the names a release binary must not contain.
- `VIEWRIGHT_QA_VISUAL=1` also takes screenshots.

## Known conflicts with the data rule

The rule above asks for the installed app on real data. The harness does not do that yet:

- `common/mod.rs` sets `RIGHTKIT_VIEWRIGHT_QA_HOME` to a separate home folder.
- A `qa-native` build keeps its data under `ViewRightDev`, not `ViewRight`.
- The app has no credential-owner step before start-up, so credentials cannot be snapshotted and restored ([rightkit#1552](https://github.com/bogusyogi/rightkit/issues/1552)).

Until these are settled, results are from a signed test build, not from the installed release.

## Moving to `viewright-dev`

`viewright-dev` is the app's own test entry: the real app plus the control service, never packaged or shipped. Checks on the Mac for this release used it. It replaced the WebDriver start-up check and the `dev-native` build, which were removed on 23 December 2026.

The Rust journeys still launch a `qa-native` build, so that feature and `src-tauri/qa-e2e` stay until every page has been run on `viewright-dev`, on the Mac and on Windows. The door runs no script in the page, so the pages themselves replace the Rust tests: [`qa/README.md`](qa/README.md) says how to run one ([#393](https://github.com/bogusyogi/viewright/issues/393)). The test window-button and private-clipboard commands in `src-tauri/src` go with them.

## What no journey covers

- Clipboard and drag and drop through the system, on either platform.
- Native menus, right-click menus and file dialogs: the test driver cannot reach them.
- The Mac PDF reader's own password prompt.
- Speed and memory of the installed app.
- Printing on paper.

## Checks the Go journeys cannot make yet

The journeys in `qa/go/journeys` replace the Rust journeys one for one: 65 of 65 are written and compile, none has been run yet. A plain `go test` skips them all: a run that wants them sets `VIEWRIGHT_QA_JOURNEYS=1`. They drive `viewright-dev` through `right-ctl qa`, which takes no page script. Eight checks need something it does not answer. Each stays in its Rust journey, which is deleted only after its Go journey has passed on the installed app and these checks have a new place.

| Go test | Check | Why | Rust test that keeps it |
|---|---|---|---|
| `TestUnsavedTextEditIsRestoredAfterRelaunch` | the draft is stored before the app stops | the storage key holds the file's path, and only fixed keys can be read | `drafts_toolbar.rs` `unsaved_text_edit_is_restored_after_relaunch` |
| `TestPDFTextEditSavesThroughTheRealEngine` | page 1 is not rotated before the edit | the engine's page rotation is not shown | `pdf_edit.rs` `pdf_text_edit_saves_through_the_real_engine` |
| `TestPDFUndoAndRedoAfterZoomChanges` | the app log has no history error | the log cannot be read | `pdf_reading.rs` `pdf_undo_and_redo_after_zoom_changes` |
| `TestShellStaysResponsiveAndDrivesSidebarAndTabs` | the window has its earlier size and place after two maximise toggles | window size and place are not reported | `shell.rs` `shell_stays_responsive_and_drives_sidebar_and_tabs` |
| same | a file on a private pasteboard pastes as that one path | no private pasteboard | `shell.rs` `shell_stays_responsive_and_drives_sidebar_and_tabs` |
| same | an image on it pastes as a temporary PNG | same | `shell.rs` `shell_stays_responsive_and_drives_sidebar_and_tabs` |
| same | an empty one pastes nothing | same | `shell.rs` `shell_stays_responsive_and_drives_sidebar_and_tabs` |
| same | the system pasteboard's names are refused | same | `shell.rs` `shell_stays_responsive_and_drives_sidebar_and_tabs` |

Orders `right-ctl qa` lacks for them: storage by key prefix, app log, window size and place, private pasteboard, PDF page rotation. The restore of the draft itself is checked on screen.

## Files a journey may touch

These rules date from 11 October 2026, when a test opened a person's own recent files:

- A run never opens files under Documents, Desktop, Downloads, iCloud Drive or other cloud storage.
- A system permission prompt during a run is a failure.
- Sample files are in `qa/fixtures/` and `src-tauri/qa-e2e/fixtures/`.

## Tests removed

All unit tests, browser journeys and the PDF benchmark were removed on 3 November 2026. What was deleted, and what replaced it, is recorded in git: `git show 6d6e9262:docs/TESTING.md` and the four `docs/TEST_*` files at the same commit.
They were removed under a rule that no longer holds. One that covered real behavior or a past bug may come back where its code still exists.
