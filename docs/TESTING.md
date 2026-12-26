# Testing ViewRight

## Policy (Adrian, 2026-12-23, OD-44)

Write the regression test at the lowest layer that can genuinely reproduce the bug, and run that focused test first with the warm local cache.

- **Unit:** does the rule work? Parsing, calculations, validation and state changes, with their edge cases, without launching the app.
- **Integration:** do the pieces agree? Command payloads between the interface and Rust, real migrations against temporary databases, and whether a refused or failed operation leaves state unchanged.
- **Journey in the app:** can someone use it? Add one when the bug depends on wiring, packaging, OS behavior or what the user sees.

Test no mocks and no implementation details. Unit tests alone never prove that a feature works. Delete a test only if it protects no distinct behavior, never because a broader test also runs the feature. This replaces the "end-to-end tests only" rule of 3 November 2026; no approval is needed to add a test. The full rule is D7 and D9 of `rightkit/docs/E2E-TESTING-STANDARD.md`.

No dev or test-mode code keyed on build profile: no `cfg(debug_assertions)`, no `import.meta.env.DEV`/`MODE`, no browser-QA build flag, no `bench-native` feature. Journeys run against `viewright-dev`, which is never shipped.

Data rule for journeys (Adrian, 2026-11-03, GC-A10): they run on real data. `right-ctl qa` copies the app's data folder before each journey and puts it back after it. No fixture databases, seeded keys, isolated keychain, in-memory credential store or dummy data. The app does not start without that copy. Made-up data belongs only in unit and integration tests.

## Checks

| Check | Command |
|---|---|
| Types | `pnpm exec tsc --noEmit` |
| Lint, changed files | `pnpm exec biome lint <files>` |
| Repository rules, formatting, lockfiles | `gate preflight .` |
| Compile, Rust lints, frontend build | `gate build . --workspace src-tauri` |
| Version, identity and update-channel facts | `pnpm release:truth` |
| Update route in `functions/` | `gate build . --workspace qa-go` (Go test `qa/go/functions`; needs `node`, no app, no network) |

`pnpm test` runs the frontend tests in `src`. The first one, the restart after an update (`src/settings/publishedSections.test.tsx`), has not run yet: its packages come with the lockfile refresh after the RightKit release. In Rust, the command-line tool and the app's own rules have tests in their own files: link handling, preview policies, the legal receipt, settings keys, file types and the site marker (`src-tauri/src`). Those in `src-tauri/src` have not run yet.

## Journeys

A journey drives the real app and checks what a person would see, or the bytes on disk. The steps are in [`qa/journeys/`](qa/journeys). The 65 Go tests in [`qa/go/journeys`](../qa/go/journeys) run them, one file per page with the same name; the Rust tests they replaced are gone. None has been run yet. Results go in [`qa/ACCEPTANCE.md`](qa/ACCEPTANCE.md), nowhere else.

Four pages have no Go test and are done by hand: `markdown-untouched`, `pdf-redact`, `pdf-tools` and `windows-print`.

How a run works:

- The journeys drive `viewright-dev`, the app's own test entry: the real app plus the control service, never packaged or shipped. `right-ctl qa` starts it hidden, copies the app's data first and puts it back at the end, so one journey runs at a time on a computer. The door takes no page script; what it does not answer, `viewright-dev`'s own commands do.
- A plain `go test` skips every journey. A run that wants them sets `VIEWRIGHT_QA_JOURNEYS=1`, `VIEWRIGHT_QA_BIN` (`viewright-dev`), `VIEWRIGHT_QA_RIGHT_CTL` (`right-ctl`) and `VIEWRIGHT_QA_EVIDENCE` (a folder for screenshots), all absolute paths.
- `gate build . --workspace qa-go` compiles and vets them; it runs none.
- Credentials cannot be copied and put back yet ([rightkit#1552](https://github.com/bogusyogi/rightkit/issues/1552)).
- [`qa/README.md`](qa/README.md) says how to run a page by hand ([#393](https://github.com/Orthic-Labs/viewright/issues/393)).

## What no journey covers

- Drag and drop through the system, on either platform.
- Native menus, right-click menus and file dialogs: the test driver cannot reach them.
- The Mac PDF reader's own password prompt.
- Speed and memory of the installed app.
- Printing on paper.

## Checks the Go journeys cannot make yet

The journeys in `qa/go/journeys` replace the Rust journeys one for one: 65 of 65 are written and compile, none has been run yet. A plain `go test` skips them all: a run that wants them sets `VIEWRIGHT_QA_JOURNEYS=1`. They drive `viewright-dev` through `right-ctl qa`, which takes no page script. Two checks from the removed Rust journeys are still not made. No test makes them now.

| Go test | Check not made | Why | Removed Rust test that made it |
|---|---|---|---|
| `TestPDFUndoAndRedoAfterZoomChanges` (`pdf_reading_test.go:228`) | No "history" error in the app log. The journey checks only the page's own uncaught errors (`s.PageErrors()`, `pdf_reading_test.go:292`). | The door does not return the app log. | `pdf_reading.rs` `pdf_undo_and_redo_after_zoom_changes` |
| `TestShellStaysResponsiveAndDrivesSidebarAndTabs` (`shell_test.go:232`) | The window has its earlier size and place after two maximise toggles. The journey checks only that both toggles answer `ok`. | The door does not report window size or place. | `shell.rs` `shell_stays_responsive_and_drives_sidebar_and_tabs` |

The other checks from that list are made now: the draft is stored (`drafts_toolbar_test.go:236`), page 1 is not rotated (`pdf_edit_test.go:172`), and the four private-pasteboard checks (`shell_test.go:201`, `210`, `218` and `222`) run through `viewright-dev`'s own `viewright.stage_board` and `viewright.paste_from_board` commands.

Still missing from the door: the app log, and window size and place.

## Files a journey may touch

These rules date from 11 October 2026, when a test opened a person's own recent files:

- A run never opens files under Documents, Desktop, Downloads, iCloud Drive or other cloud storage.
- A system permission prompt during a run is a failure.
- Sample files are in `qa/fixtures/`.

## Tests removed

All unit tests, browser journeys and the PDF benchmark were removed on 3 November 2026. What was deleted, and what replaced it, is recorded in git: `git show 6d6e9262:docs/TESTING.md` and the four `docs/TEST_*` files at the same commit.
They were removed under a rule that no longer holds. One that covered real behavior or a past bug may come back where its code still exists.

- 24 December 2026, `the_contract_lists_exactly_the_tools_the_program_serves` (`src-tauri/cli/src/main.rs`): the contract and the served commands now both come from `rightkit-agent-tools`, where the same check runs (`src/file_commands.rs`). The app pins its printed contract in `the_printed_contract_is_the_published_one`.
- 25 December 2026, ViewRight became free and the update licence was removed; these protected only removed behaviour:
  `TestCheckoutIntentRedirectsEveryMethodToRightApps` (`qa/go/functions`, the retired checkout route; its node helpers are in
  `handler_test.go`), the hand page `licence-command`, and `the_update_check_asks_for_viewright_on_this_platform_over_https`
  (`src-tauri/src/license_host.rs`): it checked the licensed host's requirement and URLs; RightKit's `update.rs` tests the
  suite URLs and `update/free.rs` that a free app sends no key.
