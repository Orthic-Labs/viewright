Last updated: 2026-10-12T06:14:55+0530

**Cycle 06:14: lanes 0 running, 13 returned since 05:13 (the last one, a two-edit same-line batch case for the PDF probe, waits for a Mac build slot). Closed 36, open 10 of 46 rows. Closed since last cycle: 15, 22, 44 (our side), 45, 50, 51. Open rows by blocker: watch only (seen only while heavy builds ran): 6, 40; waiting on RightKit installed-package acceptance: 10, 27; needs Adrian: 46 (paid test license). Nothing else in this file is workable without RightKit or Adrian. Dell at `1a9f7f0d`: build, 13 Rust tests and four scenarios pass, no real folder touched. Running in this chat: full front-end suite at `b008cdde`.**

**Resumed 2026-10-11 18:33 on Adrian's instruction (relayed by Right). Brokers on Mac and Windows accept submissions again, one request at a time.**

# ViewRight: pending to a build Adrian would call ready

Every open item outside the RightKit port (the port is in STATUS.md). One line per item. States: not started / in progress / done-unverified / blocked on <what>. Items marked "needs Adrian" are listed, not waited on.

## Defects

| # | Item | State |
|---|---|---|
| 1 | Windows: the app froze after opening a file under `AppData\Local` (which includes Temp) | done-unverified (uncommitted): a link that resolves to its own folder (the legacy `Application Data` junction) was listed with the folder's own path, so the expanded folder contained itself and the tree recursed without end (80,000 levels, webview at 10 GB). Fix: the listing drops such a link (`explorer.rs`), the sidebar refuses a child with its parent's path (`ExplorerTree.tsx`). Proof so far, debug builds: Mac shell scenario with a planted self-link passes; on the Dell the app stays responsive (PDF scenario passes, screenshot shows the tree expanded through `AppData\Local`). Commit waits on a green Mac full run |
| 2 | Large-folder journey: active row not marked selected after opening from Recent | done: by design (a file shown in Pinned or Recent is selected there, not in Locations); journey now checks the row is in view |
| 3 | TXT editor lifecycle journey flaky (4 of 8 on pre-port source) | done-unverified: fix pushed `d27805ca`; one full green run so far |
| 4 | Browser-QA navigation timeout after Markdown edits | done-unverified: fix pushed `d27805ca`; one full green run at load 20 |
| 6 | Markdown typing journey timeout (`source-map exact core`) | done-unverified under load: the journey now re-reads its condition after the 6 s deadline before judging (`5743c8f2`); it passes on a quiet machine and in two full runs; a recurrence during a heavy build is still to be watched |

## Front-end redesign and installs

| # | Item | State |
|---|---|---|
| 7 | Mac dev build of the current source installed in /Applications | done: installed 2026-10-12 01:03 from `a923d720` (port on snapshot 626d27e3, which RightKit marks as not a release). Not opened or checked after install (installed acceptance is #13) |
| 8 | "Tabs + Explorer shell redesign" | done-unverified: in source and in the installed Mac dev build; seen working in the debug real-app run (screenshot shows fused chrome, top tabs, Recent and Locations explorer). Installed check unproven (#13) |
| 9 | Windows dev build refreshed to the current head | done: installed on the Dell 2026-10-12 01:07 from `a923d720`. Not opened or checked after install (#13) |

## Acceptance and qualification

| # | Item | State |
|---|---|---|
| 10 | Native acceptance on Mac | in progress, debug build, not installed: three real-app scenarios pass on Mac: shell (5,000-file folder, 5,016 sidebar rows, slowest probe 50 ms, tabs), formats (Markdown and text edited, saved and verified on disk with the rest of the file unchanged; PNG displayed; DOCX generated at test time opened in the paged editor with its text shown; HTML preview mounted; 5 tabs; no error alerts), PDF edit (earlier). Not covered: print. Installed acceptance unproven (#13) |
| 12 | Windows real-app scenarios (`src-tauri/qa-e2e`), debug build, not installed | done: PDF edit, shell and formats pass on the Dell at `eee07099` (20:48), after 9 of 9 on the freeze fix. The upgrade scenario is macOS-only (item 35) |
| 14 | Audit of the app against `docs/FEATURES.md` and `docs/ARCHITECTURE.md` | done: findings are items 23 to 27 |

## Tests and documents

| # | Item | State |
|---|---|---|
| 15 | "Thousands-case reduction" goal | done: count is 47 of 50 (31 Vitest, 16 Rust); the policy file states the gate is enforced |
| 16 | `state.md` stale | done-unverified: refreshed by lane, committed this turn; remaining wrong lines are item 26 |
| 17 | `docs/TESTING.md`: record the large-folder journey and the harness fixes | done: `1ae05c5c` |
| 22 | Block-local editing repair plan (`docs/plans/2026-08-13-block-local-editing-repair.md`) | done except the two items listed in row 51 |
| 23 | No automated coverage: OCR run | done except one native case: OCR outcomes journey with a scanned fixture, backend present and backend absent (`4186eaca`, `02b5c72b`); PDF password prompt and smart typography covered earlier. Not covered: the macOS native read pane's own password prompt (not reachable from browser QA) |
| 24 | `PRODUCT.md` errors | done: F12, Ctrl+G, themes (four presets, eight accents), KaTeX setting and stale paths corrected against source. Left: shortcut line cites in section 4 are off by about 10 lines; PDF engine internals now describe external `rightkit-pdf` |
| 25 | `pnpm verify` documented as running a site preflight that does not exist | done: removed from five documents |
| 26 | `state.md` annotations line | done: annotations are implemented (`pdfEditor.ts:17`); command names checked, all exist |
| 27 | "Still owed" installed and dogfood checks listed in `state.md` | blocked on #7 and #9 |
| 28 | One-shot actions in two suites failed under load (PDF Find, Markdown table toolbar) | done: `1ae05c5c`, full run green |
| 29 | HTML block drafts: no stale marker after a disk change | done: `1ae05c5c`; draft with typed text is kept and marked stale; journey fails without the marker fix |
| 30 | `verify:guards` had been failing since `749da53f` (stale `remote-debugging-port` snippet) and counted real-app scenarios as isolated Rust cases | done: `1ae05c5c`, guards pass |
| 31 | Frame observers in five journey files fail when a preview frame reloads between lookup and describe (failed one full run on the pin bumps) | done: full run green at `eee07099` |
| 32 | Browser QA: Chrome start timeout of 30 s is too short while the machine compiles (failed one full run at suite 9) | done: full run green at `eee07099` |
| 33 | Reveal could not show a file whose row is cut off by the 5,000-entry listing cap | done: `e5f03b9b`. The listing keeps the one child on the path to the open file past the cap; verified on Mac (journeys, real-app shell and formats) and on the Dell (all four real-app scenarios pass, 22:50). Known limit: the name match is exact, so a path whose casing differs from the name on disk falls back to the old behaviour. Full front-end suite green at `0b62e053` |
| 34 | Browser QA: page navigation timed out at the 15 s call limit in two full runs (different journeys) | done: full run green at `eee07099` |
| 35 | Database upgrade check on Windows | done: all four real-app scenarios pass on the Dell at `ebb04b4c` (21:50), including the upgrade scenario's corrupt-file case (quarantine and fresh database). The Dell has no `sqlite3`, so the real-seed cases did not run there; the developer's own debug database on that machine was not created |
| 36 | A test raised a macOS file-access prompt on Adrian's screen (21:33): the upgrade scenario launched the debug app on a copy of his real database and the app restored its recent files and folders, some in iCloud-managed locations | done: real seed copies have every user row removed before launch; the corrupt case uses generated garbage; all four real-app scenarios refuse to launch unless their files are in a temp directory on the internal disk; rule recorded in `docs/TESTING.md`. Rerun with the fix passed with no real path left in the launched database. Left: 16 earlier test copies of the database remain under /private/tmp/rightkit-qa (a hook blocked their deletion) |

## Needs Adrian

| # | Item | State |
|---|---|---|
| 19 | Image view focus ring from media-ui | done: decided, stays suppressed |
| 20 | Palette: a second Enter or click while closing ran the command twice | done: `1ae05c5c`; journey opens 1 document with the fix, 2 without |
| 21 | PDF text inspection in a separate killable process | done: decided, not now |
| 37 | Smart typography in the live Markdown view | done: nothing to decide; the live view already shows it (my earlier reading was wrong) |
| 39 | DevTools in shipped builds | done: already decided by Adrian (content DevTools stay; the shell is never inspectable) |
| 40 | Page hang in the HTML visual-authoring journey (two 15 s timeouts in that journey on 2026-10-11) | in progress: not reproduced. Three reruns of that suite with the stack diagnostic: two clean passes (74 journeys), and one failure at a different place (the Markdown typing wait of item 6) while a Rust build was compiling. Both original timeouts also happened while heavy builds ran on the Mac (my own at 19:06; other chats' at 22:59, load 12). Working conclusion: load, not an app loop; the diagnostic stays in the harness to prove or disprove it next time. Rule for myself: no Mac build while a full front-end run is going |
| 41 | Standing rules from RightKit (2026-10-11 late): memory-heavy Mac runs one at a time across chats and never left running; no test on the user's real data folder | done: recorded in STATUS.md; the real-data rule is enforced in the scenarios since `5ab9cd4d` |
| 42 | No test may touch real user data (RightKit check after another app's unit tests wrote to a real folder) | done: one folder resolver that test builds force to a per-process temp root, with a guard test; real-app scenarios keep data, log, WebView profile and cache inside the scenario workspace; upgrade scenario uses schema-only fixtures (`4186eaca`). Verified on Mac and Dell: 0 files written in any real ViewRight folder |
| 43 | A PDF page read that lands just after a save can make the next edit fail closed with "PDF changed since edit started" | done (`06c94a30`): generation guard; unit test, typecheck and the full PDF/HTML journey batch pass |
| 44 | Changed-font PDF replacement is drawn at the page origin, unscaled, on pages that place text with `cm` (RightKit ledger 199; in published 0.2.0 too) | done on the ViewRight side (`849b63d1` save, `c69cfa2f` preview): a changed-font replacement that does not land where the original text was is refused, nothing saved or previewed; same-font edits unaffected; two Rust tests; Mac clippy clean, 16 Rust tests, real-app pdf_edit scenario passes. Not reachable by users today: the PDF text editor has no font control, so the app never sends a changed-font replacement. Corpus count by rendered pixels: 24 of 407 changed-font cases in 4 of 25 files, 0 of 148 same-font. Dell at `1a9f7f0d`: 13 Rust tests pass including both guard tests, four scenarios pass. Engine fix is RightKit's (STATUS.md) |
| 45 | The PDF edit preview is not covered by the guard in 44, so a preview can still show the misplaced text before the save is refused | done (`c69cfa2f`): the edit preview applies the same check |
| 46 | License refresh and clock, cut over in `9f81712e`, not yet exercised against a real paid license | needs Adrian (a paid test license on a dev build) |
| 47 | Print has no automated coverage | done, no change needed: print is already covered by five browser journeys (`runAppPrintAndUpdates`, `runDocumentPrintOutcomes`, `runDocumentPrintFormats`, `runDocumentPrintWindowsPreview`, `runTextPrintAndHistory`). Native print in the real app stays under row 10: a test cannot exercise it without raising the system print dialog |
| 48 | A tab with an open block editor could be unmounted once more than 8 tabs were open, orphaning the uncommitted text (plan line 362) | done (`f773d4db`): tabs with an open block draft stay mounted; journey step passes |
| 49 | Dead HTML "apply nonce" state still bumped in six places; stale table-editor comment | done (`4b22f80e`): dead nonce removed across 10 files, comment corrected; HTML session journeys pass |
| 50 | No many-tab stress with mixed formats (plan lines 371 to 377) | done (`1a9f7f0d`): 30 tabs (15 text, 14 Markdown, 1 HTML: the QA harness serves one HTML fixture) never exceed 8 live panes; a shelled tab of each format returns with its content; JS heap at 30 tabs is 1.11 times the heap at 10 |
| 51 | Other plan leftovers from the audit (unverified leads): autosave is not a block-draft intent; image rewrite does not use the shared image helpers; perf event counters are never asserted and `cancelledWork` is never incremented; no packaged-build proof of HTML block editing; sidebar star and close (likely retired by the fused shell) | done except two items that cannot be done here (`1a9f7f0d`): event-count journey passes with the plan's numbers for one Markdown Done and one HTML Safe Done; autosave, image rewrite and the cancelled-work counter needed no change. Left: packaged-build proof of HTML block editing (needs an installed build, see row 10); sidebar star and close (retired by the fused shell; needs Adrian only if he wants it back) |
