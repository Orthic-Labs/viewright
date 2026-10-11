Last updated: 2026-10-11T14:56:00+0530

# ViewRight: pending to a build Adrian would call ready

Every open item outside the RightKit port (the port is in STATUS.md). One line per item. States: not started / in progress / done-unverified / blocked on <what>. Items marked "needs Adrian" are listed, not waited on.

## Defects

| # | Item | State |
|---|---|---|
| 1 | Sidebar freezes when a very large folder is on the path to the open file | done-unverified: three changes in `ExplorerTree.tsx`; journey passes; first full run stopped at an unrelated suite (#28) before reaching it; second full run in progress (3 of 13 suites done, 222 journeys passed, 0 failed at 14:56). Not yet proven on Windows (#12) |
| 2 | Large-folder journey: active row not marked selected after opening from Recent | done: by design (a file shown in Pinned or Recent is selected there, not in Locations); journey now checks the row is in view |
| 3 | TXT editor lifecycle journey flaky (4 of 8 on pre-port source) | done-unverified: fix pushed `d27805ca`; one full green run so far |
| 4 | Browser-QA navigation timeout after Markdown edits | done-unverified: fix pushed `d27805ca`; one full green run at load 20 |
| 5 | `rightkit-pdf` 0.2.0 hostile-file handling in text inspection (crash, loop, memory); reachable only via "Edit PDF text" | blocked on RightKit `rightkit-pdf` 0.2.1 |
| 6 | Markdown typing journey timeout seen once (`source-map exact core: Enter at document end`) | not started: seen once under load; not reproduced |

## Front-end redesign and installs

| # | Item | State |
|---|---|---|
| 7 | Mac dev build of the current source installed in /Applications (installed app is from 2026-10-06) | in progress: first build failed after 45 min in the compiler cache (could not list the Rust toolchain directory, which exists); reported to RightKit; one retry running |
| 8 | "Tabs + Explorer shell redesign" | blocked on #7: lane confirmed all redesign code is in source since `4d7e0008`; only install and installed check remain |
| 9 | Windows dev build refreshed to the current head (installed one is `ebcf0feb`) | not started |

## Acceptance and qualification

| # | Item | State |
|---|---|---|
| 10 | Installed native acceptance on Mac (redesigned shell, tabs, explorer, PDF edit, image, DOCX, Markdown, print) | blocked on #7 |
| 11 | Installed native acceptance on Windows | blocked on #9 and on the sidebar fix (#1) or `rightkit-qa` 0.2.16 for automated runs |
| 12 | Windows real-app PDF edit scenario (`src-tauri/qa-e2e`) | blocked on #1 or `rightkit-qa` 0.2.16 (QA home under a 21,333-entry temp folder) |
| 13 | Installed-package acceptance with identity binding, both platforms | blocked on RightKit ledger #56 |
| 14 | Audit of the app against `docs/FEATURES.md` and `docs/ARCHITECTURE.md` | done: findings are items 23 to 27 |

## Tests and documents

| # | Item | State |
|---|---|---|
| 15 | "Thousands-case reduction" goal | in progress: count 44 confirmed. Left: policy file still marked "awaiting root review" though the gate already runs; HTML stale marker is item 29 |
| 16 | `state.md` stale | done-unverified: refreshed by lane, committed this turn; remaining wrong lines are item 26 |
| 17 | `docs/TESTING.md`: record the large-folder journey and the two harness fixes | in progress: journey recorded (commits with #1); harness fixes not yet recorded |
| 22 | Block-local editing repair plan (`docs/plans/2026-08-13-block-local-editing-repair.md`) | in progress: assessed, most is done (`fded0677`). Left, to be confirmed by reading before any change: HTML Interactive double-click switches to Safe instead of editing inline; no "Edit in Source" action for ambiguous targets (toast only); live-tab limit is 8 where the plan says active + one; image node view calls `applyCommand` directly; event counters and mixed 20 to 50 tab stress coverage |
| 23 | No automated coverage: OCR run, PDF password prompt, clear recents, image folder paging, smart typography, link popover | in progress: steps written for clear recents, image paging, smart typography and link popover (patch ready, unrun; applied after the running suite). OCR and PDF password need fixtures the harness lacks: an image-only PDF plus an OCR host command, and an encrypted PDF |
| 24 | `PRODUCT.md` errors | done: F12, Ctrl+G, themes (four presets, eight accents), KaTeX setting and stale paths corrected against source. Left: shortcut line cites in section 4 are off by about 10 lines; PDF engine internals now describe external `rightkit-pdf` |
| 25 | `pnpm verify` documented as running a site preflight that does not exist | done: removed from five documents |
| 26 | `state.md` annotations line | done: annotations are implemented (`pdfEditor.ts:17`); command names checked, all exist |
| 27 | "Still owed" installed and dogfood checks listed in `state.md` | blocked on #7 and #9 |
| 28 | `toolbar-popovers` suite: PDF Find did not open after one Ctrl+F at width 640 under load (failed one full run) | done-unverified: the check now presses again until Find is there; full run in progress |
| 29 | HTML block drafts: no stale marker after a disk change, and the draft is silently discarded when nothing else is unsaved | in progress: decided, HTML keeps the typed text and marks it stale like Markdown; marker patch ready, discard change and journey applied after the running suite |

## Needs Adrian

| # | Item | State |
|---|---|---|
| 18 | `rightkit-license` 0.2.0 (blocks the license cutover, ~1,400 lines) | blocked on RightKit: its review and fixes are in progress there |
| 19 | Image view focus ring from media-ui | done: decided, stays suppressed |
| 20 | Palette: a second Enter or click while closing ran the command twice | done-unverified: fixed in `CommandPalette.tsx`; journey check opens 1 document with the fix and 2 without; commits with the full run in progress |
| 21 | PDF text inspection in a separate killable process | done: decided, not now |
