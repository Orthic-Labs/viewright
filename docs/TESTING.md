# Testing ViewRight

## Policy (Adrian, 2026-11-03)

End-to-end tests only. The app has no unit tests: every Vitest file, every Rust `#[test]` in `src-tauri/src`, the unit-test ledger (`scripts/test-edge-cases.json`) and its guard are deleted. A unit test may return only where an end-to-end journey cannot reach the behaviour, and only after Adrian approves that case in writing on evidence and reasoning sent through the Orchestrator. There are no approved exceptions today.

No dev or test-mode code keyed on build profile: no `cfg(debug_assertions)`, no `import.meta.env.DEV`/`MODE`, no browser-QA build flag, no `bench-native` feature. Journeys run against the installed build.


Data rule (Adrian, 2026-11-03, GC-A10): journeys run on the live installed dev app against real data, with rightkit-qa snapshotting and restoring the data folder and Keychain items around each journey (rightkit#1437). No fixture databases, seeded keys, isolated keychain, in-memory credential store or dummy data. `upgrade.rs` and `fixtures/schema-v1.sql` (fixture database) were deleted for this. Published rightkit-qa 0.10.3 & 0.10.10 require an armed snapshot before launching control. VR still pins 0.10.0 & passes `RIGHTKIT_VIEWRIGHT_QA_HOME` to an isolated home. Installed acceptance requires a VR snapshot declaration, verified restore & an installed binary.

Each of the 26 native journeys enters through `common::run_journey`. A RightKit run lock covers harness construction, scenario execution & harness teardown on one host. Snapshot adoption must arm & restore inside that ownership period.

All native journeys start RightKit control through `common::launch_before_legal_gate`. The PDF journey samples its window before assent. Other journeys enter through `qa_launch`, which waits for VR’s workspace. GC-A07 selects a signed, installed `qa-native` dev build on the release profile. That feature registers embedded control & currently selects `ViewRightDev`, conflicting with VR’s installed-dev data rule in PDF C22. A `dev-native`-only build selects `ViewRight` & exposes WebDriver. Each Rust journey requires `VIEWRIGHT_QA_BIN` to name an existing absolute file. The installed runner must supply the signed executable. The harness checks path validity only.

Two current pins explicitly reject GC-A07’s release profile. `qa-native` enables `rightkit-qa` 0.10.0’s `control` & `rightkit-tauri-shell` 0.7.0’s `qa-probes`. Each crate’s `src/lib.rs` emits `compile_error!` when its feature is enabled without debug assertions. VR uses the shell probes for macOS traffic-light geometry & private pasteboard QA. Published QA 0.10.3 & shell 0.7.3 remove those respective guards. This source comparison identifies the required dependency changes. Compatibility with VR’s full feature set, a locked compile & installed qualification remain open.

GC-A10 requires the installed owner to snapshot & restore its OS credentials before normal startup. Published `rightkit-qa` 0.10.10 exposes the `credential-owner` feature. VR’s `src-tauri/src/main.rs` has no owner dispatch, & that release’s `SnapshotConfig` lacks `credential_owner_required`. Coordinate the required-owner runner, VR’s prelaunch dispatch & verified recovery before moving installed QA onto the production profile. See [RightKit #1552](https://github.com/bogusyogi/rightkit/issues/1552).

Commit `2d653eec` contains an earlier snapshot declaration. Its `ViewRightDev` root covers the QA-feature build. The ordinary Windows release uses the account profile's `AppData/Local/Orthic Labs/ViewRight`; macOS uses `Library/Application Support/Orthic Labs/ViewRight` under the account home. The three Windows credential targets use `service/account`. The earlier declaration selected `keyring-compat`, which addresses different items. The native legal receipt is `legal-receipt.json` under the active root.

## Journeys

- Installed-build journeys are Rust tests in [`src-tauri/qa-e2e/tests`](../src-tauri/qa-e2e/tests) driven by `rightkit-qa` (`shell.rs`, `formats.rs`, `pdf_edit.rs`, `markdown_reading.rs`, `find_regex.rs`, `docx_ink.rs`). They run in the qualify stage of the RightKit gate against the built, installed app; a failed or all-skipped journey fails the stage.
- `qa/native/smoke.e2e.mjs` is the native smoke journey.
- `scripts/qa-functions-consolidation.mjs` is the HTTP checkout-handler check for `functions/` (suite `checkout-http`).
- The browser-style journeys (Vite dev build, CDP, fake native host) and the PDF benchmark harness were removed on 2026-11-03.
- `pnpm test` is `vitest run --passWithNoTests` and passes with no test files; it exists only so the gate's npm lane has a script to run.

Older sections below were written for the removed browser-style and unit suites. Treat them as a record of what the installed-build journeys must cover, not as commands to run; they are being folded into journeys one by one.

## Installed acceptance matrix: PDF and DOCX (#202)

Each row is one installed-build check. Journeys run against the installed build (see Journeys). "Last passing commit" is filled only from a real installed run; no result is recorded here until then.

| Platform | Format | Check | Journey (`src-tauri/qa-e2e/tests`) | Last passing commit |
|---|---|---|---|---|
| Windows | PDF | Text edit saves through the real engine | `pdf_edit.rs` `pdf_text_edit_saves_through_the_real_engine` | pending installed run |
| Windows | DOCX | Open generated package, type marker, save, exact saved bytes | `formats.rs` `formats_open_edit_and_save_in_the_real_app` (steps f, f2) | pending installed run |
| Windows | DOCX | WeChat-export-like DOCX with zero page size paints ink | `docx_ink.rs` `wechat_like_docx_with_zero_page_size_paints_ink` | pending installed run |
| Windows | PDF/image | Native clipboard and drop acceptance | none yet; no journey exists | pending installed run |
| Windows | PDF/DOCX | Native installed performance | none yet; no journey exists | pending installed run |
| Mac | PDF | Text edit saves through the real engine | `pdf_edit.rs` `pdf_text_edit_saves_through_the_real_engine` | pending installed run |
| Mac | PDF | Reading via PDFKit | none yet; no journey exists | pending installed run |
| Mac | DOCX | Open generated package, type marker, save, exact saved bytes | `formats.rs` `formats_open_edit_and_save_in_the_real_app` (steps f, f2) | pending installed run |
| Mac | DOCX | WeChat-export-like DOCX with zero page size paints ink | `docx_ink.rs` `wechat_like_docx_with_zero_page_size_paints_ink` | pending installed run |
| Mac | PDF/DOCX | Native installed performance | none yet; no journey exists | pending installed run |

Rows marked "no journey exists" are gaps to be written, not passes. Sources: `docs/FEATURES.md` lines 33-36 and 81, `PENDING.md` rows 10 and 12.

## Acceptance surfaces

| Workflow | Observable outcomes |
|---|---|
| Markdown corpus, commands, structure, source map & extensions | Rendered supported syntax, protected editing, native keyboard history, Find, exact saved bytes & reopening |
| HTML authoring, interactive & consolidation | Child-frame rendering, sandbox boundaries, native authoring, source preservation, history, Find, exact save/reopen |
| MDX | Live JSX behavior, authored source, edit/history, save & reopened rendered output |
| Shell & preferences | Tab selection/order/closure, dirty-document choices, command palette, exports, persisted settings, geometry & computed colors |
| State & legal | Diagnostic privacy, cleared output, stale receipt gating, actual acceptance controls, persisted baked version/hash & legal links |
| Formats | PDF annotation/save/history/navigation, image canvas output & text editing, DOCX authoring & format routes |
| DOCX corpus | 25 imported multilingual fixtures; paginated rendered text, bounds, structures, embedded image pixels, tracked changes & comment anchors; native edit, saved ZIP parts, independent SHA & exact saved-byte reopening; `00-wechat-export-repro` is the generated, mandatory stand-in for the lost #265 `real-wechat-docx-copy.docx` (WeChat-export structure); a missing declared fixture fails the gate, only manifest entries marked `optional` (real-user dogfood DOCX such as `00-real-wechat-docx-copy`) skip, with a logged `SKIP` note |
| Web | Actual local HTTP URL, sandboxed cross-origin child, native interaction, viewport geometry & reload |
| Platform | Mac/Windows shortcut vocabulary & rendered file-association branches |
| Tooling subprocesses | Actual entrypoint execution against filesystem fixtures, valid/invalid receipts & plans, enforced process exits |
| Checkout HTTP | Real worker handler over HTTP, CORS, pricing, provider failures, validation & rate limiting |

Drivers assert content, state, disk bytes or rendered output; mounting, click counts & callback counts alone do not establish acceptance. Source fixtures remain isolated from production app data.

Browser uses compiled app with production-disabled IPC fixtures. Native authority/race exceptions are listed individually; native installed acceptance on Mac & Windows remains separate from browser/source evidence. QA bundles live under `.cache/qa-functional/dist`, separate from production `dist`.

## Evidence

Successful focused runs write `<journey>-focused.json`; failed runs overwrite that receipt with `status: fail`. Integrated browser output includes workflow receipts & runtime issues. `.cache/qa-functional/failure.json` is always written on failure; screenshots exist only in visual runs (`pnpm qa:visual:browser`) and are last-failure artifacts, never success evidence. Build reuse requires matching source fingerprint & built index hash; otherwise QA rebuilds frontend.

Final counts, exact exception rationale, deletion rows & verification state belong in linked inventory. Rust source declarations & vendored lexical declarations are counted separately from expanded frontend runtime cases.

## PDF engine moved to `rightkit-pdf` (2026-10-11)

Local crate `src-tauri/crates/pdf` (`viewright-pdf`) is deleted; `src-tauri/src/commands/pdf_adapter.rs` calls published `rightkit-pdf` 0.2.0. The 2026-10-07 inventories still list the four rows below; this section supersedes them.

Deleted isolated Rust cases, all in `src-tauri/crates/pdf/src/save.rs`; each exists under the same name in `rightkit-pdf`'s `src/save.rs` and runs in RightKit's suite:

- `stage_prepared_save_rejects_stale_source_before_touching_candidate`
- `commit_consumes_token_so_replay_fails`
- `commit_rejects_expired_token`
- `commit_rejects_source_changed_since_prepare_for_same_path_save`

Replacement evidence: a differential run of both engines over `.qa-corpus` plus the crate fixtures (29 PDFs, 174 pages, first 8 pages per file) gave identical page graphs on every page and identical output for 3,464 of 3,464 source-text replacements. Add-text and OCR-correction output differed on 14 pages (`fed-annual.pdf` 1-8, `fcn.pdf` 7-8, RightKit `memo.pdf` 1, `report.pdf` 1-3): where page content leaves a transform in effect, the local engine drew new text off-page and `rightkit-pdf` draws it at the requested anchor (confirmed by rendering `fed-annual.pdf` page 1 with the macOS renderer). The differential harness was temporary and is not kept. Installed-app acceptance of PDF editing on Mac and Windows is still owed.


## Document watcher moved to `rightkit-file-watch` `FileSetWatcher` (2026-10-11)

`src-tauri/src/watcher.rs` no longer runs its own `notify` watcher, debounce thread or grant trait for open documents; it calls `rightkit_file_watch::FileSetWatcher::watch` with a 100 ms quiet window and gates emission on the managed `PathBroker` through a closure.

Deleted isolated Rust case: `src-tauri/src/watcher.rs` `revoked_grant_is_not_authorized_for_emission`. It only asserted a test double's return value and never reached the watcher. The behaviour is covered upstream by `rightkit-file-watch` `tests/e2e.rs` `revoked_grant_suppresses_emission`, which arms a real watcher and revokes the grant between writes.

## Historical PDF edit scenario (retired debug launcher)

`src-tauri/qa-e2e/tests/pdf_edit.rs` (own cargo workspace, `rightkit-qa`; the app links the same crate with its dev-only `control` feature) launches the debug `qa-native` ViewRight hidden with a copy of the tracked fixture `src-tauri/qa-e2e/fixtures/proof-text-50page.pdf` queued through `RIGHTKIT_VIEWRIGHT_QA_OPEN`, accepts the legal gate, replaces one text run with a variant the engine accepts and adds "QA ADDED TEXT" on page 1 with real input, saves with Cmd/Ctrl+S, and asserts on the saved file with `rightkit_pdf::inspect::page_graph_from_bytes` (text, `%PDF`, new SHA-256).
- macOS: run from the login session: `pnpm qa:native pdf_edit` (builds `qa-native` through `rustright cargo`, then `rightkit-qa run-tests` compiles the test through the broker and runs its binary outside it; a test run inside the broker would hold the compile slot for the whole run and has no GUI session).
- The host needs rightkit-qa 0.9.1 or later on PATH (`rustright cargo install rightkit-qa --version 0.9.1 --locked` on Adrian's hosts).
- Windows: same steps from Git Bash, or build by hand and set `VIEWRIGHT_QA_BIN` to `viewright.exe`; run from an interactive session until hidden WebView2 from SSH is proven.
- Evidence: hashes in the rightkit-qa scenario evidence directory; a failure adds last page errors and the app log tail. Screenshots only with `VIEWRIGHT_QA_VISUAL=1`.
- This exercises a debug `qa-native` build, not the installed package; installed-app acceptance stays separate.

## Sidebar large-folder journey (2026-10-11)

`scripts/qa-sidebar-native-e2e.mjs#runExplorerLargeFolder` opens a file inside a 5,000-entry folder (the host's listing cap), then fires 30 folder-change events. It asserts that every row mounts, keyboard focus moves, the row count survives the re-lists, and no long task exceeds loose ceilings. It guards three changes in `ExplorerTree.tsx`: memoised rows with stable actions, batched mounting of large folders, and reuse of unchanged entries across re-lists.

Limit: in hidden Chrome the pre-fix code also passes (216 ms worst long task, 53 ms blocked during the change burst, against 91 ms and 0 ms after the fix). The journey guards the behaviour and gross regressions; it does not reproduce the Windows freeze, which needs the real-app run under WebView2.

## Harness and journey changes (2026-10-11)

- Navigation and TXT reset races (`d27805ca`): `navigateQa` keeps accepting the unsaved-work prompt until navigation settles; the TXT toolkit clears storage before the app boots.
- One-shot actions now repeat until their result appears: Ctrl+F for PDF Find in `scripts/qa-toolbar-popovers.mjs`, and the Markdown table cell click in `scripts/qa-browser-functional.mjs`. Each had failed one full run under load.
- `runPaletteToastsFocusE2E`: a double Enter in the command palette opens exactly one document (2 before the fix in `CommandPalette.tsx`).
- `runDraftNativeInterrupts`: an HTML block draft with typed text survives a change of its file on disk and shows the stale marker (fails without the marker in `HtmlSafeBlockEditor.tsx`).
- `runSidebarPinned`: "Clear recent files" empties the Recent section and it stays empty after reload.
- `runAppOpenRouting`: image folder paging (badge, Next and Previous, arrow keys, one tab).
- `runMarkdownInsertion`: the link popover refuses a `javascript:` address and writes a valid link.
- Still without automated coverage: OCR run and PDF password prompt (the harness has no image-only or encrypted PDF fixture), smart typography (a first step checked the live editor, which shows source characters; it must check the rendered view).
- The snippet guard no longer requires `remote-debugging-port` in `qa-browser-functional.mjs`: Chrome has been launched by `@rightkit/qa-chrome` since `749da53f`, so the guard had been failing since then.

## Historical scenarios (retired debug launcher)

`pnpm qa:native` builds the debug app and runs the functional scenarios from `src-tauri/qa-e2e/tests` hidden: `pdf_edit`, `shell`, `formats`, `upgrade` (`bash scripts/qa-native.sh <scenario>` runs one; one compile, then the scenario binaries run one at a time through `rightkit-qa run-tests`, which leaves a receipt). Functional is the default: assertions on the UI, the saved files and the databases, with zero screenshots; failures print diagnostics text. `pnpm qa:native:visual` is the same run with `VIEWRIGHT_QA_VISUAL=1`, which also captures screenshots for `audit-visual` review; keep screenshots out of routine runs. `upgrade` uses only tracked schema fixtures, never a real database. These are end-to-end workflows; `scripts/test-inventory.mjs` leaves them out of the isolated Rust case ledger.

The host needs rightkit-qa 0.9.1 or later on PATH for these runs (`rustright cargo install rightkit-qa --version 0.9.1 --locked` on Adrian's hosts). `VIEWRIGHT_QA_BIN=<path> bash scripts/qa-native.sh ...` runs the scenarios against that app binary instead of the fresh build; a relative path is read from the directory the script is started in (the scenario binaries themselves run from `src-tauri/qa-e2e`), and the script stops with exit 2 when the file does not exist.

- `shell.rs`: opens a file inside a folder of 5,000 files, requires 10 responsiveness probes under 2 s each (50 ms on Mac), opens two more files from the sidebar, checks three tabs and tab switching.
- `formats.rs`: Markdown and plain text edited, saved and verified on disk with the rest of the file unchanged; a generated PNG displayed; a generated DOCX opened in the paged editor; HTML preview mounted; no error alerts.
- Mac: all three pass. Windows: not yet run for `shell` and `formats`. Print is not covered. None of this is installed-package acceptance.

## Real-app scenarios never touch the user's files (2026-10-11)

On 2026-10-11 the upgrade scenario launched the debug app on a copy of a real user database. The app restored the recent files, tabs and folders recorded in it, some in iCloud-managed folders, and macOS showed a file-access prompt on the user's screen. Rules since then, enforced in `src-tauri/qa-e2e/tests`:

- Every scenario calls `refuse_prompting_path` before launch: the QA home must be in a temp directory on the internal disk, never under Documents, Desktop, Downloads, iCloud Drive or other cloud storage, or an external volume.
- A real database used as an upgrade seed has every user row removed from its copy before launch (`scrub_user_rows`); only the schema and migration state are kept. Without the `sqlite3` tool the case is skipped, never run unscrubbed.
- The corrupt-database case uses generated garbage, never a real file.
- A scenario that raises a system permission dialog is a failure.

## Coverage added 2026-10-12

- `runDraftNativePdfSaves` now also opens a password-protected PDF (`scripts/fixtures/password-rc4.pdf`: one blank page, RC4-128, test-only password `viewright-qa`): the prompt shows and no page renders; a wrong password keeps the prompt with its retry message; the right password renders page 1; Cancel shows "PDF error: Password required to open this PDF." This covers the pdf.js viewer; the macOS native read pane has its own prompt and is not covered.
- `runAppSaveAs` exports a Markdown file as HTML and checks the written file for smart typography with the source untouched.
- `runTabLivenessWindow` reports heap and DOM node samples at 1, 8, 20 and 50 tabs (no thresholds).
- The harness prints the page's stack (`page_hang_stack`) when a call to the page times out.
- Still without automated coverage: an OCR run (needs an image-only PDF and an OCR host command in the harness), the "Edit in Source" action on a refused HTML target, clipboard reading and macOS window buttons in the real app.

## Docs-sweep test consolidation (2026-10-16)

Per the Astra decision in the workspace `decisions.md` (test-policy conflict): unit cases added during the docs sweep were moved into outcome-driven journeys or deleted; only E2E-unreachable cases remain as approved exceptions (49 of 50).

## HTML / preview / MDX lane (P1), 2026-10-16

### Deleted files and cases (7 files, 22 expanded cases)
- `src/documents/html/htmlBridgeScript.navigation.test.ts` (3): script-string greps. Link interception is exercised by `runHtmlSessionDirtyModelE2E` / `runHtmlSubpageSavePendingE2E` (a real click on a link in the preview opens the sub-page).
- `src/documents/html/htmlInline.budget.test.ts` (2): the 64 MiB inline-asset budget guards only the non-protocol fallback; shipped builds serve assets over `viewright-site://`. Deleted without a replacement (see risk below).
- `src/documents/html/htmlMutationAuthority.test.ts` (3): source-text lint of splice sites. Outcome is covered by byte-exact saves in `runHtmlAuthoring` and `runHtmlDraftSave`.
- `src/documents/html/htmlMutationResolver.test.ts` (10): byte preservation, rename, mark, attribute, wrap and table ops are asserted byte-for-byte in `qa-html-authoring.mjs#runHtmlAuthoring`; `runHtmlDraftSave` now also asserts the whole saved file equals the fixture with only the drafted text replaced. Rejection cases remain covered by the approved `htmlMutationEngine.test.ts` guards.
- `src/documents/html/useSiteRootGrant.test.ts` (3): replaced by new `qa-html-session-e2e.mjs#runHtmlSiteRootNoticeE2E` (notice shown, cancelled pick keeps grant, pick clears notice and revokes old token, closing the tab revokes the live token).
- `src/documents/preview/previewFrame.test.ts` (4): the native `formats` journey asserts the interactive HTML and MDX frames are served from `viewright-preview://` (or the WebView2 `.localhost` form).
- `src/documents/mdx/mdxTheme.test.ts` (4): `runMdxConsolidation` now asserts the sandboxed frame's `--vr-fg` / `--vr-link` equal the live app `--paper` / `--copper`.
- Rust: `html_assets.rs::chosen_root_outside_document_is_refused_with_typed_error` (containment is in the surviving site_root exception; revoke in approved `site_root_token_resolves_until_revoked`), `context_menu.rs` 2 predicate cases (Windows-only URL predicate).
- Rust merged: `preview_protocol.rs` 7 cases -> 1; `site_root.rs` 2 new cases -> 1.

### Replacement journeys
- `scripts/qa-html-session-e2e.mjs#runHtmlSiteRootNoticeE2E` (registered in `qa-e2e-journeys.json`).
- `scripts/qa-drafts-saving-e2e.mjs#runHtmlDraftSave` (byte-exact save).
- `scripts/qa-mdx-consolidation.mjs#runMdxConsolidation` (theme tokens reach the frame).
- `src-tauri/qa-e2e/tests/formats.rs` (adds `deck.mdx`; asserts preview-protocol frames, site-root notice for an unmarked folder, no MDX error card; tab count 6).

### Surviving exceptions (2 new Rust, see exceptions-P1.json)
`preview_protocol_serves_only_live_exact_tokens_with_kind_csp`, `site_root_inference_and_choice_boundaries`.

### Known gaps and risks
Not executed (edit-only lane). Dropped without equal replacement: inline budget boundary, MDX theme CSS-injection filter (`SAFE_VALUE`), bridge own-origin page-relative link report, Windows `is_editable_preview_frame` predicate, resolver rejection cases beyond the engine guards, positive marker-found branch in the real app (kept in the Rust exception). CSP violations inside the cross-origin frames are not observable from the app page, so the native journey proves scheme and no error card, not an empty frame console.

## App/state/persistence lane: unit cases moved to journeys (2026-10-16)

Deleted Vitest files: `src/app/OpeningProgress.test.tsx` (4), `src/app/openFileOrdering.test.ts` (1), `src/app/useSearchController.test.tsx` (2), `src/settings/sections/PrivacySection.test.tsx` (2).
Deleted cases in kept files: `blockDrafts.test.ts` (4: two stale-on-Done, two autosave intent), `useDocumentSaver.test.ts` (2 fingerprint), `useDocumentWatcher.test.ts` (2), `tauriBridge.test.ts` (2 base64 IPC), `updateLicense.test.ts` (2).
Deleted Rust cases: `persistence.rs` (4: degraded flag, migrate forward, two purge), `commands/settings.rs` (4 legacy import), `documents_tests.rs` (3 format table), `watcher.rs` (2).

Replacement journeys:
- Opening indicator: already `qa-document-io-e2e.mjs` (Opening b.txt).
- OS open burst, one read at a time in order: `qa-launch-session-e2e.mjs#runOpenFileEventOnce` (burst of four).
- Own-save echo ignored: `qa-app-root-e2e.mjs#runAppExternalChange`.
- Persistence-degraded warning: `qa-app-root-e2e.mjs#runAppSetupRecovery`.
- Clear all history (cancel/confirm, one native purge, toast): `qa-settings-e2e.mjs#runNativeSettingsMirror`.
- Redacted browser license token: `qa-settings-e2e.mjs#runAboutUpdatesAndLicense` (assertion changed from raw to `redacted:`).
- Native: `upgrade.rs` current case (version-1 database from `fixtures/schema-v1.sql`) seeds marker-path history; asserts the open re-runs nothing and loses nothing, and the purge via real UI leaves no marker in tables, db or WAL bytes; the corrupt case asserts quarantine (replaces migrate/purge tests). `shell.rs` step f2: atomic external write reloads a.md; sibling create/rename shows in the sidebar tree (replaces watcher tests).

Redundant without new journey: search callback identity/toggle (find-bar journeys), stale-draft Done (`qa-drafts-native-e2e.mjs` disk-change stale draft), autosave never commits drafts, DOCX raw-byte/image stream (save/open journeys), format table tests (every native open).

Unverified residual risk (no longer tested): `fetchWithDeadline` abort on hung request; legacy settings import guards (existing store not replaced, non-object row ignored); autosave-intent for block drafts; the TS `documentFormats.agreement.test.ts` now lacks its Rust counterpart (owner lane to decide).

Surviving exception: `useDocumentWatcher > surfaces an external write that lands inside the self-save echo window (dirty tab)`.

## Formats / Markdown / PDF / DOCX lane (P3)

New E2E journeys in `scripts/qa-document-io-e2e.mjs` (registered in `scripts/qa-e2e-journeys.json`):
- `runMarkdownSafeHtmlOutcomes`: hostile inline HTML with Safe HTML on is printed without script, handlers, javascript: links, iframes or remote images; only the document's own relative image is read through the native broker. Replaces `sanitizeMarkdownHtml.test.ts`.
- `runDocxBudgetOutcomes`: declared zip-bomb and oversize-part DOCX files show the "DOCX error ... refusing to expand it" pane error. Replaces `docxBudget.test.ts`.
- `runDocumentFormatClassification`: every row of `shared/document_format_cases.tsv` is opened through the real open path. Replaces `documentFormats.agreement.test.ts`.
- Native `formats.rs`: DOCX edit + save writes a valid ZIP package to disk and cleans the tab. Replaces the raw-write unit cases in `commands/document_io.rs`.

Deleted isolated cases and why:
- `pmLazySerialization.test.ts`, `nearestVisiblePdfPage.test.ts`, `pdfBenchTransport.test.ts`: performance internals; outcomes covered by `runMarkdownLarge` and the PDF journeys.
- `markdownAnalysisOrchestrator.test.ts`: stale-result counter, not deterministically reachable; no exception retained (budget).
- Rust `clipboard.rs` serde/QA-harness cases, `external.rs` `opener_scope_is_images_only`, `system_fonts.rs` registry-name cases, `binary_stream.rs` range 206/416 cases: removed as redundant or unreachable; the range path has no E2E (needs a >128 KB PDF in native `pdf_edit`).

## 2026-10-17 functional QA lane and cap reconciliation

### `qa:functional` status

- `pnpm qa:functional` delegates to `qa-functional.mjs` in the shared QA skill, resolved by `scripts/qa-shared.mjs` at `../legion/skills/qa/scripts/`. That directory exists but has no `scripts/` folder, so the lane cannot run from this workspace.
- The script now exits with status 2 and names the missing path and `VIEWRIGHT_QA_SKILL_DIR`, instead of an uncaught stack trace.
- Not retired: `scripts/check-regression-guard-snippets.mjs` pins `scripts/qa-functional.mjs` and the `qa:functional` entry in `package.json`. Retiring it needs that guard file changed, which this lane does not own. `scripts/qa-shared.mjs` stays because `qa:shot` uses it.
- Use `pnpm qa:functional:browser` for the in-repo functional browser lane. `pnpm test:e2e` runs it as the `documents-browser` and `documents-journeys-N` suites.

### Inventory and cap

- Baseline snapshot `.cache/test-consolidation-20261007/baseline-inventory.json` (generated 2026-10-16, read only): 132 runtime Vitest cases across 33 files (111 static, delta 21 from parameterized rows). Its edge-policy approval was 46 expanded cases against a maximum of 50.
- Current ledger `scripts/test-edge-cases.json`: 49 expanded exception cases (49 rows) against `maximumExpandedCases` 50. The 46 in the baseline predates this ledger.
- Enforcement: the inventory policy check fails above the maximum and on unknown isolated cases. This lane did not run it, and the baseline file was read only.
- Reduction goal: the enforced cap is met (49 of 50). The cap bounds retained isolated exceptions only. It does not by itself evidence the thousands-case reduction goal, and the baseline's 132 runtime cases do not show that goal either. The broader reduction stays open until a fresh inventory run reports it.
- The summary line near the top of this file ("45 (31 Vitest + 14 Rust)") is superseded by the counts in this section.

### The 49 exceptions by category

#### native-rust (17; target 17)

- `src-tauri/src/path_broker/tests.rs`: `known_token_does_not_grant_until_exchanged`
- `src-tauri/src/path_broker/tests.rs`: `stored_known_paths_are_canonicalized_before_granting`
- `src-tauri/src/path_broker/tests.rs`: `stream_token_is_revoked_with_path_and_not_revived_by_reopen`
- `src-tauri/src/path_broker/tests.rs`: `site_root_token_resolves_until_revoked`
- `src-tauri/src/path_broker/tests.rs`: `site_root_grant_is_not_a_file_grant`
- `src-tauri/src/path_broker/tests.rs`: `two_tabs_on_one_root_get_independent_tokens`
- `src-tauri/src/binary_stream.rs`: `revoked_token_is_denied_even_if_path_reopens`
- `src-tauri/src/site_root.rs`: `rejects_symlink_pointing_outside_root`
- `src-tauri/src/site_root.rs`: `revoked_root_stops_serving_immediately`
- `src-tauri/src/commands/markdown_resources.rs`: `rollback_refuses_a_changed_file_and_consumes_authority`
- `src-tauri/src/commands/markdown_resources.rs`: `symlink_asset_folder_escape_is_rejected`
- `src-tauri/src/documents_tests.rs`: `concurrent_same_target_writes_are_serialized_and_complete`
- `src-tauri/src/commands/explorer_tests.rs`: `symlinked_entries_escaping_dir_are_dropped_without_grants`
- `src-tauri/src/app_paths.rs`: `app_root_stays_isolated_and_migration_never_opens_a_store_on_error`
- `src-tauri/src/persistence.rs`: `open_never_falls_back_to_memory_and_purge_reports_incomplete`
- `src-tauri/src/native_license_adapter.rs`: `legacy_device_id_codec_preserves_identity` (replaces `test_mode.rs:decide_table`, deleted when the test-mode decision moved to the published `rightkit_fs::test_mode::decide`)
- `src-tauri/src/preview_protocol.rs`: `preview_protocol_serves_only_live_exact_tokens_with_kind_csp`
- `src-tauri/src/site_root.rs`: `site_root_inference_and_choice_boundaries`

#### html (5; target 5)

- `src/documents/html/htmlMutationEngine.test.ts`: `HTML mutation source-boundary guards > rejects overlapping patches`
- `src/documents/html/htmlMutationEngine.test.ts`: `HTML mutation source-boundary guards > rejects a patch outside the mutation boundary`
- `src/documents/html/htmlMutationEngine.test.ts`: `HTML mutation source-boundary guards > a stale inverse fails closed instead of guessing`
- `src/documents/html/htmlMutationEngine.test.ts`: `HTML mutation source-boundary guards > rejects a stale exact slice (expectedText guard)`
- `src/documents/html/htmlMutationEngine.test.ts`: `HTML mutation source-boundary guards > rejects a stale revision`

#### markdown (3; target 3)

- `src/documents/markdown/projection/MarkdownProjection.test.ts`: `MarkdownProjection — parser failure boundary > falls back to raw_block when the parser throws`
- `src/documents/markdown/core/MarkdownChangeMap.test.ts`: `MarkdownChangeMap — position mapping > agrees with CodeMirror ChangeSet on LF-only randomized cases`
- `src/documents/markdown/core/MarkdownTextBuffer.test.ts`: `MarkdownTextBuffer — raw/logical decomposition > still rejects a line-ending vector that does not match the logical newlines`

#### frontend-state-license (8; target 8)

- `src/state/updateLicense.test.ts`: `checkForBackgroundUpdate > never reads Keychain-backed lifecycle state or sends license credentials`
- `src/state/updateLicense.test.ts`: `artifact authorization > uses the signed entitlement, never the activation token, for paid artifacts`
- `src/state/updateLicense.test.ts`: `artifact authorization > fails closed when a paid update has no signed entitlement`
- `src/state/updateLicense.test.ts`: `activateUpdateLicense — awaits keyring device-id reconcile (V-A) > activates with the keyring device id, not a throwaway sync UUID, when the keyring resolves before activation fires`
- `src/state/updateLicense.test.ts`: `activateUpdateLicense — awaits keyring device-id reconcile (V-A) > fails closed if native identity creation does not resolve within the timeout`
- `src/state/tauriBridge.test.ts`: `readDocument binary stream URLs > uses the opaque stream token instead of the file path for binary asset URLs`
- `src/state/tauriBridge.test.ts`: `writeDocument source identity > forwards expected source SHA for guarded in-place saves`
- `src/state/tauriBridge.test.ts`: `commitPdfSave > propagates a WriteConflict rejection (expired/replayed/mismatched token) unmodified`

#### shell (9; target 9)

- `src/app/App.test.tsx`: `App shell workflows > registers the live OS-open listener before draining queued startup paths`
- `src/app/blockDraftLifecycleRoutes.test.tsx`: `lifecycle routes — shared block-draft contract > save / manual save resolves Done > manual save resolves target draft before canonical write; failed/cancelled stops write`
- `src/app/blockDraftLifecycleRoutes.test.tsx`: `lifecycle routes — shared block-draft contract > external / source change marks stale > marks draft stale on external file change while preserving draft text and blocking Done`
- `src/app/useDocumentWatcher.test.ts`: `useDocumentWatcher > defers own watcher event until pending save completes`
- `src/app/ErrorBoundary.test.tsx`: `ErrorBoundary > shows a reload action instead of unmounting the whole app surface`
- `src/app/useDocumentSaver.test.ts`: `useDocumentSaver > coalesces concurrent Save As requests for the same document`
- `src/app/blockDrafts.test.ts`: `block draft registry > deduplicates concurrent Done calls`
- `src/app/blockDrafts.test.ts`: `block draft registry > keeps a modified committing draft visible and refuses discard until commit settles`
- `src/app/useDocumentWatcher.test.ts`: `useDocumentWatcher > surfaces an external write that lands inside the self-save echo window (dirty tab)`

#### formats (7; target 7)

- `src/documents/pdf/usePdfSavePlan.lifecycle.test.tsx`: `usePdfSavePlan commit lifecycle > keeps newer annotation edits instead of replacing their document`
- `src/documents/pdf/macPdfNativeBridge.test.ts`: `mac PDF native bridge > keeps queue usable after a rejected native command`
- `src/app/useDocumentSaver.test.ts`: `useDocumentSaver > copies a clean PDF byte-for-byte on Save As without invoking a serializer`
- `src/app/useDocumentSaver.test.ts`: `useDocumentSaver > keeps dirty PDF edits when no serializer is registered`
- `src/app/useDocumentSaver.test.ts`: `useDocumentSaver > keeps newer PDF edits dirty & avoids Save As tab replacement`
- `src/app/useDocumentSaver.test.ts`: `useDocumentSaver > suppresses watcher echo for preserved save PDF commits`
- `src/app/useDocumentSaver.test.ts`: `useDocumentSaver > suppresses watcher echo for preserved same-path-save-as PDF commits`

## Block-edit event counts and unit reduction pass (2026-10-17)

- `scripts/qa-block-edit-counts-e2e.mjs#runBlockEditEventCounts` asserts the performance table rows for Markdown open/typing/Escape/Done, HTML Safe open/typing/Done, and now "Save already-rendered HTML revision" (0 source writes, 0 history, 0 preview generations, 0 iframe loads, 1 disk write). Not yet asserted: "Ctrl/Cmd+S from valid draft" (1 source write, 1 history, Done limit, 1 disk write) and "HTML Cancel" (0 across the table).
- Unit reduction: no deletions. Every remaining Vitest case in `src/**/*.test.*` is an approved exception in `scripts/test-edge-cases.json` (49 of 50 expanded cases, unchanged). No remaining case had a named journey step proving the same invariant, so none were deleted. The thousands-case reduction goal stays open.

## Block HTML editor phase 1: block index (2026-10-17)

- Added `src/documents/html/blocks/htmlBlockIndex.ts` (block index, locked classification, `createHtmlBlockIndexer` rebuild hook) and `htmlLockedRanges.ts` (engine `lockedRanges`/`lockedExempt` assertion, error code `locked-violation`). No new edits or UI.
- One new approved edge case (50 of 50 expanded cases; `html` target 5 to 6): `src/documents/html/blocks/htmlBlockIndex.test.ts` > `HTML block index > classifies every body element, keeps ranges disjoint, and preserves locked bytes through random move/delete commits`. It is uniquely necessary because block mode has no UI yet, so no journey can drive random `moveSiblingPlan`/`deleteNodePlan` sequences or inject a plan that rewrites bytes inside a locked block; the engine refusal is an invalid-internal-plan fault. Replace it with a block-mode journey in phase 2 and delete it once that journey proves the locked-byte invariant.
- Unexecuted: the owner chat still has to run the edge suite and typecheck for this case.

## 2026-10-17: cap raised to 51 for the native format classifier

`src-tauri/src/documents_tests.rs::format_classification_matches_shared_cases` is the only proof that the Rust `format_of` agrees row-for-row with `shared/document_format_cases.tsv`; `verify:format-taxonomy` proves only the TypeScript side. No journey enumerates the table natively, so the cap was raised from 50 to 51 (native-rust 17 to 18) instead of deleting the test (#167).

## 2026-10-19: app root through rightkit-daemon mode; cap raised to 53

- Startup order: `app_paths::prepare()` is the first call in `run()`, before the panic hook, any log write, the database or any plugin. It decides release or test with `rightkit_daemon::mode::init_or_exit(&app_paths::APP)`, resolves `mode::roots`, and moves an older install's data in with `AppRoot::migrate_from` (copy, byte-verify, marker; the old folder is never changed). A failure prints to stderr, shows a native alert (osascript on macOS, a WScript popup on Windows, zenity elsewhere; no new dependency) and exits 1. A `Db::open` failure takes the same path and no in-memory fallback remains.
- `src-tauri/src/test_mode.rs` is deleted: `Mode::is_test()` replaces `test_mode::current()`, and the license back-end choice keeps its meaning (keychain in release, ephemeral under test, always ephemeral in a unit-test binary).
- Features: `dev-control` and `qa-native` both enable `rightkit-daemon/test-mode`. `qa-native` previously read `RIGHTKIT_VIEWRIGHT_QA_DATA_DIR`, which accepted any folder; it now takes only the validated pair the runner sets.
- QA layout: a native QA run keeps everything under `<QA home>/shared/apps/ViewRightDev` (a `dev-control` run under `<root>/shared/apps/ViewRight`). `workspace::create(..., "viewright")` (rightkit-qa 0.7.1) writes `.rightkit-app.json` `{"app":"viewright"}` into the home and sets `RIGHTKIT_UNDER_TEST=1` and `RIGHTKIT_QA_DATA_DIR=<home>`; the app's `AppId` key is `viewright`, so the binding matches. The `upgrade` journey seeds `viewright.db` at that path. Bench artifacts: `<data base>/Orthic Labs/ViewRightDev/pdf-bench`.
- Rust cases: nine added by the migration lane become two. `app_paths.rs` folds its five (isolation plus four migration outcomes) into one registered case; `persistence.rs` folds its three (quarantine, refusal, purge honesty) into one; `persistence_status.rs` drops its two mapping cases (the `upgrade` journey proves the quarantine through the UI). Net +1 against the 52 ledger, so `maximumExpandedCases` and `approvedExpandedCases` go 52 to 53 and native-rust 19 to 20. Not executed: the owner chat still owes the policy check and the Rust cases.
