Last updated: 2026-10-12T03:10:03+0530

**Cycle 03:10: 0 lanes running; this chat is running the Dell rebuild and the full front-end suite at `4186eaca`. Closed since last cycle: tests can no longer reach real user folders (`4186eaca`, Mac verified, Dell run in progress); text typed during a slow save was lost, fixed with a journey that fails without the fix (`4186eaca`); OCR outcomes coverage (`4186eaca`); heavy-format memory receipt (pdf 3.9 MB, mdx 5.8 MB, web 0.8 MB of JS heap per live tab; html, image and docx not measurable from the JS heap); source-map journey hardened; dead window-button path deleted with a real-app check (`4f636fff`); owed-checks reconciliation (`ea39ace9`). Open, new: "Edit in Source" journey step for a runtime-only block times out waiting for the toast (patch set aside in `tasks/handoffs/2026-10-11/edit-in-source-journey-step.patch`, not started again); double-click outside any editable block in the Interactive HTML preview does nothing and says nothing (not started); `ocr_available` bridge probe has no callers (not started). Everything here is workable without RightKit; items that wait on RightKit are in STATUS.md.**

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
| 6 | Markdown typing journey timeout (`source-map exact core`) | in progress: seen again 2026-10-12 00:10 ("definition term" fixture, 45 s wait) while a Rust build was compiling on the Mac; passes when the machine is quiet. Not yet fixed |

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
| 15 | "Thousands-case reduction" goal | in progress: count 44 confirmed. Left: policy file still marked "awaiting root review" though the gate already runs; HTML stale marker is item 29 |
| 16 | `state.md` stale | done-unverified: refreshed by lane, committed this turn; remaining wrong lines are item 26 |
| 17 | `docs/TESTING.md`: record the large-folder journey and the harness fixes | done: `1ae05c5c` |
| 22 | Block-local editing repair plan (`docs/plans/2026-08-13-block-local-editing-repair.md`) | in progress: decisions recorded and built. Memory per mounted tab measured and recorded beside the limit of 8: about 0.24 MB of JS heap per live plain-text tab, 0.03 MB per shelled one (50 tabs: 11.1 MB against 8.0 MB for one). Not measured: heavy formats (PDF, DOCX, HTML) and native WebView memory. Left: a journey for the "Edit in Source" action; heavy-format memory; smaller items in the plan |
| 23 | No automated coverage: OCR run | in progress: PDF password prompt now covered (wrong password, right password, cancel; pdf.js viewer; passes) and smart typography covered through export. Left: an OCR run needs an image-only PDF and an OCR host command in the harness; the macOS native read pane's own password prompt is not covered |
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
| 42 | No test may touch real user data (RightKit check after another app's unit tests wrote to a real folder) | in progress (uncommitted): one central folder resolver (`app_paths.rs`) that test builds force to a per-process temp root, used for the database, logs, PDF bench, WebView profile, cache repair and the sidebar's home; a guard test fails if any resolved folder is outside that root; a QA key keeps every folder in the QA home for real-app scenarios; the upgrade scenario builds its databases from schema-only fixtures and reads no real database. Finding: on Windows the real-app scenarios had been writing the debug app's log and WebView profile under the real per-user `ViewRightDev` folder. Clippy and 14 Rust tests pass; Mac scenarios running, then the Dell |
