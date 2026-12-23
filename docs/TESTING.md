# Testing ViewRight

## Policy (Adrian, 2026-11-03)

End-to-end tests only. The app has no unit tests: every Vitest file, every Rust `#[test]` in `src-tauri/src`, the unit-test ledger (`scripts/test-edge-cases.json`) and its guard are deleted. A unit test may return only where an end-to-end journey cannot reach the behaviour, and only after Adrian approves that case in writing on evidence and reasoning sent through the Orchestrator. There are no approved exceptions today.

No dev or test-mode code keyed on build profile: no `cfg(debug_assertions)`, no `import.meta.env.DEV`/`MODE`, no browser-QA build flag, no `bench-native` feature. Journeys run against the installed build.

Data rule (Adrian, 2026-11-03, GC-A10): journeys run on the live installed dev app against real data, with rightkit-qa snapshotting and restoring the data folder and Keychain items around each journey (rightkit#1437). No fixture databases, seeded keys, isolated keychain, in-memory credential store or dummy data. `rightkit-qa` requires an armed snapshot before launching control. Installed acceptance requires a VR snapshot declaration, verified restore & an installed binary.

## Checks

| Check | Command |
|---|---|
| Types | `pnpm exec tsc --noEmit` |
| Lint, changed files | `pnpm exec biome lint <files>` |
| Repository rules, formatting, lockfiles | `gate preflight .` |
| Compile, Rust lints, frontend build | `gate build . --workspace src-tauri` |
| Version, identity and update-channel facts | `pnpm release:truth` |
| Checkout and update routes in `functions/` | `scripts/qa-functions-consolidation.mjs` (suite `checkout-http`) |

There is no `pnpm test`. The app has no unit tests, so an empty run cannot pass for one.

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

## Files a journey may touch

These rules date from 11 October 2026, when a test opened a person's own recent files:

- A run never opens files under Documents, Desktop, Downloads, iCloud Drive or other cloud storage.
- A system permission prompt during a run is a failure.
- Sample files are in `qa/fixtures/` and `src-tauri/qa-e2e/fixtures/`.

## Tests removed

All unit tests, browser journeys and the PDF benchmark were removed on 3 November 2026. What was deleted, and what replaced it, is recorded in git: `git show 6d6e9262:docs/TESTING.md` and the four `docs/TEST_*` files at the same commit.
