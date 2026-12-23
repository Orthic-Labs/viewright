> **Update 2026-11-03 (Adrian's ruling):** the only test surface is e2e journeys on the installed build, on real data with snapshot/restore. Removed 2026-11-03: all Vitest files, Rust `#[test]`s (unit tests), `scripts/qa-*.mjs` browser journeys and `qa:browser`, the PDF bench (`pdf_bench.rs`, `bench-native`), `qa-e2e/tests/upgrade.rs` and `fixtures/schema-v1.sql`, dev/debug builds, test-mode features and fixture databases. References below to those suites, files or builds describe the pre-2026-11-03 state, not current practice.

Last updated: 2026-10-12T09:20:54+0530

**PAUSED 09:20 on Adrian's order (relayed by RightKit). Lanes 0 running, none will start; no build, test run or install until RightKit resumes this chat. Closed 41, open 6 of 47 rows. Open rows as they stand: 10, 27: stopped mid-way: dev bundle with the run-time test mode built (not installed); binary scan, three refusal cases and all four scenarios pass against the built bundle on the Mac; Windows not verified; install held by RightKit; 6, 40, 52: watch only; 46: Adrian (paid test license). Open and not started: the three release-hardening findings (WebView2 start-up guard on Windows, `edit_image_external`, the unverified `iat` at first licence write); the six should-fixes of the test-mode gate belong to RightKit's version. Full detail in STATUS.md.**

**Resumed 2026-10-11 18:33 on Adrian's instruction (relayed by Right). Brokers on Mac and Windows accept submissions again, one request at a time.**

# ViewRight: pending to a build Adrian would call ready

Every open item outside the RightKit port (the port is in STATUS.md). One line per item. States: not started / in progress / done-unverified / blocked on <what>. Items marked "needs Adrian" are listed, not waited on.

## Defects

| # | Item | State |
|---|---|---|
| 1 | Windows: the app froze after opening a file under `AppData\Local` (which includes Temp) | done (`36760698`): a link that resolves to its own parent is dropped in the listing and in the tree; the shell scenario passes on Mac and on the Dell in every run since (latest Dell `1a9f7f0d`); four full front-end runs green since the commit |
| 2 | Large-folder journey: active row not marked selected after opening from Recent | done: by design (a file shown in Pinned or Recent is selected there, not in Locations); journey now checks the row is in view |
| 3 | TXT editor lifecycle journey flaky (4 of 8 on pre-port source) | done (`d27805ca`): four full front-end runs green since (0b62e053, 4186eaca, dd79e4a7 and one earlier) |
| 4 | Browser-QA navigation timeout after Markdown edits | done (`d27805ca`): four full front-end runs green since |
| 6 | Markdown typing journey timeout (`source-map exact core`) | watch only: the journey re-reads its condition after the 6 s deadline (`5743c8f2`); it passes on a quiet machine and in every full run since; nothing to change unless it recurs |

## Front-end redesign and installs

| # | Item | State |
|---|---|---|
| 7 | Mac dev build of the current source installed in /Applications | done: installed 2026-10-12 01:03 from `a923d720` (port on snapshot 626d27e3, which RightKit marks as not a release). Not opened or checked after install (installed acceptance is #13) |
| 8 | "Tabs + Explorer shell redesign" | done in source and in the debug real-app run (fused chrome, top tabs, Recent and Locations explorer). Installed check: waits on RightKit installed-package acceptance (ledger #56), tracked in row 10 |
| 9 | Windows dev build refreshed to the current head | done: installed on the Dell 2026-10-12 01:07 from `a923d720`. Not opened or checked after install (#13) |

## Acceptance and qualification

| # | Item | State |
|---|---|---|
| 10 | Native acceptance on Mac | in progress. Adrian's rule, corrected 2026-10-12 08:40 (relayed by RightKit): the test surface belongs in dev builds, including the installed dev build on his machine, and never in a release. Being built: one installed dev app whose test mode is decided at run time (both `RIGHTKIT_CONTROL_SERVICE` and an absolute `RIGHTKIT_VIEWRIGHT_QA_DATA_DIR` set; otherwise no listener, real keychain, normal behaviour; a bad data directory refuses to start), plus a build check that fails any release binary containing the test surface. RightKit reads the licence-store selection before anything is installed, then takes the gate and the check into RightKit. Then: install, run the four scenarios against the installed dev bundle with isolated data. Release artifacts still wait on RightKit ledger #56 |
| 12 | Windows real-app scenarios (`src-tauri/qa-e2e`), debug build, not installed | done: PDF edit, shell and formats pass on the Dell at `eee07099` (20:48), after 9 of 9 on the freeze fix. The upgrade scenario is macOS-only (item 35) |
| 14 | Audit of the app against `docs/FEATURES.md` and `docs/ARCHITECTURE.md` | done: findings are items 23 to 27 |

## Tests and documents

| # | Item | State |
|---|---|---|
| 15 | "Thousands-case reduction" goal | done: count is 47 of 50 (31 Vitest, 16 Rust); the policy file states the gate is enforced |
| 16 | `state.md` stale | done: refreshed and reconciled (`ea39ace9`) |
| 17 | `docs/TESTING.md`: record the large-folder journey and the harness fixes | done: `1ae05c5c` |
| 22 | Block-local editing repair plan (`docs/plans/2026-08-13-block-local-editing-repair.md`) | done except the two items listed in row 51 |
| 23 | No automated coverage: OCR run | done except one native case: OCR outcomes journey with a scanned fixture, backend present and backend absent (`4186eaca`, `02b5c72b`); PDF password prompt and smart typography covered earlier. Not covered: the macOS native read pane's own password prompt (not reachable from browser QA) |
| 24 | `PRODUCT.md` errors | done: F12, Ctrl+G, themes (four presets, eight accents), KaTeX setting and stale paths corrected against source. Left: shortcut line cites in section 4 are off by about 10 lines; PDF engine internals now describe external `rightkit-pdf` |
| 25 | `pnpm verify` documented as running a site preflight that does not exist | done: removed from five documents |
| 26 | `state.md` annotations line | done: annotations are implemented (`pdfEditor.ts:17`); command names checked, all exist |
| 27 | "Still owed" installed and dogfood checks listed in `state.md` | in progress with row 10 |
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
| 40 | Page hang in the HTML visual-authoring journey (two 15 s timeouts in that journey on 2026-10-11) | watch only: not reproduced in three reruns nor in the full runs since; both timeouts coincided with heavy builds on the Mac; the stack diagnostic stays in the harness. Nothing to change unless it recurs |
| 41 | Standing rules from RightKit (2026-10-11 late): memory-heavy Mac runs one at a time across chats and never left running; no test on the user's real data folder | done: recorded in STATUS.md; the real-data rule is enforced in the scenarios since `5ab9cd4d` |
| 42 | No test may touch real user data (RightKit check after another app's unit tests wrote to a real folder) | done: one folder resolver that test builds force to a per-process temp root, with a guard test; real-app scenarios keep data, log, WebView profile and cache inside the scenario workspace; upgrade scenario uses schema-only fixtures (`4186eaca`). Verified on Mac and Dell: 0 files written in any real ViewRight folder |
| 43 | A PDF page read that lands just after a save can make the next edit fail closed with "PDF changed since edit started" | done (`06c94a30`): generation guard; unit test, typecheck and the full PDF/HTML journey batch pass |
| 44 | Changed-font PDF replacement is drawn at the page origin, unscaled, on pages that place text with `cm` (RightKit ledger 199; in published 0.2.0 too) | done and closed out: the two ViewRight guards (`849b63d1`, `c69cfa2f`) were removed in `c0ee1ff4` once snapshot 3c917803 carried the engine fix; rendered-pixel probe on that exact pdf source: 0 misplaced of 424 changed-font cases |
| 45 | The PDF edit preview is not covered by the guard in 44, so a preview can still show the misplaced text before the save is refused | done, then removed with row 44 (`c0ee1ff4`) |
| 46 | License refresh and clock, cut over in `9f81712e`, not yet exercised against a real paid license | needs Adrian (a paid test license on a dev build) |
| 47 | Print has no automated coverage | done, no change needed: print is already covered by five browser journeys (`runAppPrintAndUpdates`, `runDocumentPrintOutcomes`, `runDocumentPrintFormats`, `runDocumentPrintWindowsPreview`, `runTextPrintAndHistory`). Native print in the real app stays under row 10: a test cannot exercise it without raising the system print dialog |
| 48 | A tab with an open block editor could be unmounted once more than 8 tabs were open, orphaning the uncommitted text (plan line 362) | done (`f773d4db`): tabs with an open block draft stay mounted; journey step passes |
| 49 | Dead HTML "apply nonce" state still bumped in six places; stale table-editor comment | done (`4b22f80e`): dead nonce removed across 10 files, comment corrected; HTML session journeys pass |
| 50 | No many-tab stress with mixed formats (plan lines 371 to 377) | done (`1a9f7f0d`): 30 tabs (15 text, 14 Markdown, 1 HTML: the QA harness serves one HTML fixture) never exceed 8 live panes; a shelled tab of each format returns with its content; JS heap at 30 tabs is 1.11 times the heap at 10 |
| 51 | Other plan leftovers from the audit (unverified leads): autosave is not a block-draft intent; image rewrite does not use the shared image helpers; perf event counters are never asserted and `cancelledWork` is never incremented; no packaged-build proof of HTML block editing; sidebar star and close (likely retired by the fused shell) | done except two items that cannot be done here (`1a9f7f0d`): event-count journey passes with the plan's numbers for one Markdown Done and one HTML Safe Done; autosave, image rewrite and the cancelled-work counter needed no change. Left: packaged-build proof of HTML block editing (needs an installed build, see row 10); sidebar star and close (retired by the fused shell; needs Adrian only if he wants it back) |
| 52 | Palette journey `runPaletteToastsFocusE2E` timed out once waiting for the DOCX editor to mount (full run at `b008cdde`, 326 passed, 1 failed, later suites not run) | watch only: it failed once while 2.9 GB was being moved between disks on the Mac; alone it passes 3 of 3 and the full rerun on a quiet machine is green (356 journeys). Nothing to change unless it recurs |

## Engine candidates (inventory only; nothing is built here)

Adrian, 2026-10-12 (relayed by RightKit): ViewRight may use the engine split too, with everything lazy-loaded on the engine side. The split itself (verified spawn, authenticated channel, data-folder resolver) is RightKit's to design; this section only lists what runs in the window process today and could move. From one read-only pass; weights are unknown unless stated.

| What runs in the window process today | Where | When |
|---|---|---|
| Format viewers loaded on demand: Markdown, MDX, HTML, DOCX (about 900 kB chunk), PDF, web preview, image, text | `src/documents/DocumentRouter.tsx:24-44` | first open of that format |
| pdf.js and its worker (one per open PDF, inside the renderer), WASM decoders | `src/documents/pdf/usePdfDocumentLoader.ts:133-168`, `vite.config.ts:19-28` | PDF open on Windows, and PDF editing on Mac |
| Mermaid, KaTeX, Shiki, CodeMirror language packs, MDX compiler | `src/documents/markdown/MermaidBlock.tsx:12-18`, `Math.tsx:5`, `codeFence/codeFenceHighlight.ts:13`, `src/documents/txt/sourceExtensions.ts:163-165`, `src/documents/mdx/mdxCompiler.ts:8` | first use |
| Image viewer and tools | `src/documents/ImageDocument.tsx:4-9` | first image open |
| PDF inspect, preview compose, save preparation and commit; PDF font catalogue | `src-tauri/src/commands/pdf_adapter.rs:117`, `:152`, `:231`, `:342`, `:125-130` | on blocking threads of the main process |
| Folder listing (cap 5,000), file and folder watchers (cap 32), Markdown folder index, document read and write (caps 20, 150, 50 MB), SQLite | `commands/explorer.rs:411-419`, `src-tauri/src/watcher.rs:13-54`, `commands/markdown_index.rs:72`, `src-tauri/src/documents.rs:11-13`, `src-tauri/src/persistence.rs:189-205` | on blocking threads of the main process |
| OCR on Windows (in process), image decode for OCR | `commands/ocr.rs:187`, `rightkit-ocr` (awaiting publication) | on request |

Already outside the window process: the macOS OCR worker (one child per request, argv switch, 90 s deadline; in `rightkit-ocr`, awaiting publication), `osascript` for the font list (once per session), external open and reveal.

`docs/ARCHITECTURE.md:264` already lists "Large-file streaming / worker offload for DOCX/PDF/text" as missing.
