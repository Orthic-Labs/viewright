Last updated: 2026-10-11T13:55:03+0530

# ViewRight: pending to a build Adrian would call ready

Every open item outside the RightKit port (the port is in STATUS.md). One line per item. States: not started / in progress / done-unverified / blocked on <what>. Items marked "needs Adrian" are listed, not waited on.

## Defects

| # | Item | State |
|---|---|---|
| 1 | Sidebar freezes when a very large folder is on the path to the open file (every tree row re-rendered on any tree change) | in progress: fix written in `ExplorerTree.tsx`, typecheck and lint pass; proving with a 5,000-entry journey |
| 2 | Large-folder journey `runExplorerLargeFolder`: active file row is not marked selected or scrolled into view after opening from Recent | in progress: found while proving #1; checking whether it predates the fix |
| 3 | TXT editor lifecycle journey flaky (4 of 8 on pre-port source) | done-unverified: fix pushed `d27805ca`; one full green run so far |
| 4 | Browser-QA navigation timeout after Markdown edits | done-unverified: fix pushed `d27805ca`; one full green run at load 20 |
| 5 | `rightkit-pdf` 0.2.0 hostile-file handling in text inspection (crash, loop, memory); reachable only via "Edit PDF text" | blocked on RightKit `rightkit-pdf` 0.2.1 |
| 6 | Markdown typing journey timeout seen once (`source-map exact core: Enter at document end`) | not started: seen once under load; not reproduced |

## Front-end redesign and installs

| # | Item | State |
|---|---|---|
| 7 | Mac dev build of the current source installed in /Applications (installed app is from 2026-10-06) | in progress: `right-release dev --platform mac` building from `1010dd3c` |
| 8 | "Tabs + Explorer shell redesign": source verified, not installed | blocked on #7 (same build installs it) |
| 9 | Windows dev build refreshed to the current head (installed one is `ebcf0feb`) | not started |

## Acceptance and qualification

| # | Item | State |
|---|---|---|
| 10 | Installed native acceptance on Mac (redesigned shell, tabs, explorer, PDF edit, image, DOCX, Markdown, print) | blocked on #7 |
| 11 | Installed native acceptance on Windows | blocked on #9 and on the sidebar fix (#1) or `rightkit-qa` 0.2.16 for automated runs |
| 12 | Windows real-app PDF edit scenario (`src-tauri/qa-e2e`) | blocked on #1 or `rightkit-qa` 0.2.16 (QA home under a 21,333-entry temp folder) |
| 13 | Installed-package acceptance with identity binding, both platforms | blocked on RightKit ledger #56 |
| 14 | Audit of the app against `docs/FEATURES.md` and `docs/ARCHITECTURE.md` | in progress: Haiku lane |

## Tests and documents

| # | Item | State |
|---|---|---|
| 15 | "Thousands-case reduction" goal (state.md: still active) | in progress: Haiku lane to establish current counts and what remains |
| 16 | `state.md` is stale (last updated 2026-10-07; predates the port) | in progress: Haiku lane |
| 17 | `docs/TESTING.md`: record the new large-folder journey and the two harness fixes | not started |
| 22 | Markdown + HTML block-local editing repair plan (`docs/plans/2026-08-13-block-local-editing-repair.md`, formerly root `pending.md`, "sole authority for remaining work", 2026-08-13): how much of it is done is not established | not started: assess against the source |

## Needs Adrian

| # | Item | State |
|---|---|---|
| 18 | needs Adrian: review `rightkit-license` 0.2.0 so RightKit can publish it (blocks the license cutover, ~1,400 lines) | blocked on Adrian's review |
| 19 | needs Adrian: show media-ui's new 2px accent focus ring on the image view, or keep it suppressed as now? | suppressed for now (ruled by Right); listed, not waited on |
| 20 | needs Adrian: a second Enter or click during the palette's 80 ms closing animation runs the command twice today; preserve or fix? | preserved for now; listed, not waited on |
| 21 | needs Adrian: after the port, run PDF text inspection in a separate killable process (as OCR does)? | backlog (ruled out of the port by Right); listed, not waited on |
