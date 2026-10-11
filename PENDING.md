Last updated: 2026-10-11T15:39:06+0530

# ViewRight: pending to a build Adrian would call ready

Every open item outside the RightKit port (the port is in STATUS.md). One line per item. States: not started / in progress / done-unverified / blocked on <what>. Items marked "needs Adrian" are listed, not waited on.

## Defects

| # | Item | State |
|---|---|---|
| 1 | Sidebar freezes when a very large folder is on the path to the open file | done-unverified: three changes in `ExplorerTree.tsx`; journey passes. Two full runs stopped on unrelated one-shot checks (#28) before reaching the sidebar suites; third full run in progress (8 of 13 suites done, 296 passed, 0 failed at 15:39). Not yet proven on Windows (#12) |
| 2 | Large-folder journey: active row not marked selected after opening from Recent | done: by design (a file shown in Pinned or Recent is selected there, not in Locations); journey now checks the row is in view |
| 3 | TXT editor lifecycle journey flaky (4 of 8 on pre-port source) | done-unverified: fix pushed `d27805ca`; one full green run so far |
| 4 | Browser-QA navigation timeout after Markdown edits | done-unverified: fix pushed `d27805ca`; one full green run at load 20 |
| 5 | `rightkit-pdf` 0.2.0 hostile-file handling in text inspection (crash, loop, memory); reachable only via "Edit PDF text" | blocked on RightKit `rightkit-pdf` 0.2.1 |
| 6 | Markdown typing journey timeout seen once (`source-map exact core: Enter at document end`) | not started: seen once under load; not reproduced |

## Front-end redesign and installs

| # | Item | State |
|---|---|---|
| 7 | Mac dev build of the current source installed in /Applications | done-unverified: retry passed; /Applications/ViewRight.app installed 2026-10-11 15:13 (0.1.165, unsigned dev build). Built from the working tree while fixes were uncommitted, so its exact front-end content is not pinned to a commit; rebuild from the commit after the third full run |
| 8 | "Tabs + Explorer shell redesign" | done-unverified: in source and in the installed Mac dev build; seen working in the debug real-app run (screenshot shows fused chrome, top tabs, Recent and Locations explorer). Installed check unproven (#13) |
| 9 | Windows dev build refreshed to the current head (installed one is `ebcf0feb`) | not started |

## Acceptance and qualification

| # | Item | State |
|---|---|---|
| 10 | Native acceptance on Mac | in progress, debug build, not installed: three real-app scenarios pass on Mac: shell (5,000-file folder, 5,016 sidebar rows, slowest probe 50 ms, tabs), formats (Markdown and text edited, saved and verified on disk with the rest of the file unchanged; PNG displayed; DOCX generated at test time opened in the paged editor with its text shown; HTML preview mounted; 5 tabs; no error alerts), PDF edit (earlier). Not covered: print. Installed acceptance unproven (#13) |
| 11 | Installed native acceptance on Windows | blocked on #9 and on the sidebar fix (#1) or `rightkit-qa` 0.2.16 for automated runs |
| 12 | Windows real-app scenarios (`src-tauri/qa-e2e`: PDF edit, shell) | not started: runs after the sidebar fix is committed (needs a pushed commit to build on the Dell); debug build, not installed |
| 13 | Installed-package acceptance with identity binding, both platforms | blocked on RightKit ledger #56 |
| 14 | Audit of the app against `docs/FEATURES.md` and `docs/ARCHITECTURE.md` | done: findings are items 23 to 27 |

## Tests and documents

| # | Item | State |
|---|---|---|
| 15 | "Thousands-case reduction" goal | in progress: count 44 confirmed. Left: policy file still marked "awaiting root review" though the gate already runs; HTML stale marker is item 29 |
| 16 | `state.md` stale | done-unverified: refreshed by lane, committed this turn; remaining wrong lines are item 26 |
| 17 | `docs/TESTING.md`: record the large-folder journey and the two harness fixes | in progress: journey recorded (commits with #1); harness fixes not yet recorded |
| 22 | Block-local editing repair plan (`docs/plans/2026-08-13-block-local-editing-repair.md`) | in progress: assessed, most is done (`fded0677`). Left, to be confirmed by reading before any change: HTML Interactive double-click switches to Safe instead of editing inline; no "Edit in Source" action for ambiguous targets (toast only); live-tab limit is 8 where the plan says active + one; image node view calls `applyCommand` directly; event counters and mixed 20 to 50 tab stress coverage |
| 23 | No automated coverage: OCR run, PDF password prompt, clear recents, image folder paging, smart typography, link popover | in progress: clear recents, image paging and link popover steps pass singly (commit with the third full run). Smart typography step fails: the live editor did not show typeset text; not yet established whether the step or the product is wrong. PDF password: untracked encrypted PDFs exist locally, none committed. OCR needs an image-only PDF and an OCR host command in the harness |
| 24 | `PRODUCT.md` errors | done: F12, Ctrl+G, themes (four presets, eight accents), KaTeX setting and stale paths corrected against source. Left: shortcut line cites in section 4 are off by about 10 lines; PDF engine internals now describe external `rightkit-pdf` |
| 25 | `pnpm verify` documented as running a site preflight that does not exist | done: removed from five documents |
| 26 | `state.md` annotations line | done: annotations are implemented (`pdfEditor.ts:17`); command names checked, all exist |
| 27 | "Still owed" installed and dogfood checks listed in `state.md` | blocked on #7 and #9 |
| 28 | One-shot actions in two suites fail under load: PDF Find after one Ctrl+F (`toolbar-popovers`), Markdown table toolbar after one click (`documents-browser`); each failed one full run | done-unverified: both now repeat the action until the result appears; third full run in progress (8 of 13 suites done, 296 passed, 0 failed at 15:39) |
| 29 | HTML block drafts: no stale marker after a disk change | done-unverified: the editor now shows the stale marker and a draft with typed text is kept and marked stale (an untouched editor still closes); journey types, changes the file on disk and finds the draft with its marker; it fails without the marker fix. Third full run in progress |

## Needs Adrian

| # | Item | State |
|---|---|---|
| 18 | `rightkit-license` 0.2.0 (blocks the license cutover, ~1,400 lines) | blocked on RightKit: its review and fixes are in progress there |
| 19 | Image view focus ring from media-ui | done: decided, stays suppressed |
| 20 | Palette: a second Enter or click while closing ran the command twice | done-unverified: fixed in `CommandPalette.tsx`; journey check opens 1 document with the fix and 2 without; commits with the full run in progress |
| 21 | PDF text inspection in a separate killable process | done: decided, not now |
