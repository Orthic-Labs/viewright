# Testing ViewRight

## Coverage policy

Use outcome-driven E2E workflows. Keep no isolated tests except edge cases valid E2E cannot exercise, with **50 expanded cases maximum across entire repository**, including frontend, native Rust, vendored code & tooling. Canonical exact-name exception ledger is [`scripts/test-edge-cases.json`](../scripts/test-edge-cases.json); current approved set is 45 (31 Vitest + 14 Rust) and `node scripts/test-inventory.mjs <out> --check-policy` passes. Unknown isolated cases fail policy verification. Categories never grant blanket retention.

Delete superseded cases after replacement workflows pass. Record exact deleted files, expanded case names, replacement workflows & retained exception reasons in [full inventory](TEST_INVENTORY_2026-10-07.md) & [case appendix](TEST_INVENTORY_CASES_2026-10-07.md). Earlier completed reductions remain recorded in [2026-10-06 inventory](TEST_QUALITY_INVENTORY_2026-10-06.md). Wave 3 conversions (one row per original case, product defects found & open items) are in [wave 3 ledger](TEST_CONSOLIDATION_WAVE3_2026-10-07.md).

## Commands

- `pnpm test:edge`: isolated suite, approved exceptions only.
- `pnpm test:e2e`: runs under `rightkit storage run --app viewright`, so QA builds, logs & screenshots land in the managed `RIGHTKIT_RUN_ROOT` (RightKit storage governance; `VIEWRIGHT_QA_ARTIFACT_DIR` still overrides). Sequential subprocess CLI, real HTTP checkout handler & hidden browser workflows. `toolbar-popovers` checks toolbar, status & popover geometry across formats & widths.
- `pnpm test`: both suites, failing on any unsuccessful stage.
- `pnpm qa:functional:browser`: browser portfolio independently.
- `pnpm qa:visual:browser`: same portfolio with screenshots (`--visual` or `VIEWRIGHT_QA_VISUAL=1`). Screenshots are off by default; visual runs are for `audit-visual` only, never success evidence. `pnpm qa:shot` & `pnpm qa:shot:win` are visual commands for audit-visual only.
- `pnpm qa:functional:browser -- --reuse-build --journey <names>`: focused browser workflows; comma-separated names run sequentially.
- `--keep-going`: focused diagnostic runs collect each failure, then fail overall.
- `pnpm qa:functional:browser -- --reuse-build --journey "scripts/qa-x-e2e.mjs#runX"`: run one exported journey module directly. Registered module journeys ([`scripts/qa-e2e-journeys.json`](../scripts/qa-e2e-journeys.json)) run in `pnpm test:e2e` as short browser sessions of 12 (`documents-journeys-N`).
- `VIEWRIGHT_QA_ARTIFACT_DIR=<dir>`: isolate a run's QA build & receipts, so parallel runs never share a build.
- Journeys that need native-only behaviour (OS events, quit, sessions, file system, updater) use the in-page fake native host [`scripts/qa-native-host.mjs`](../scripts/qa-native-host.mjs); extend it through `installNativeHost` config, never with production hooks.
- `pnpm qa:functional:browser -- --reuse-build --journey docx-corpus-consolidation --case <fixture-name>`: one imported DOCX corpus workflow.
- `pnpm verify:js`: typecheck, lint, tests, guards, fonts, frontend build, format graph & Mac association source checks.
- `pnpm verify`: source verification, managed native checks & production dependency audit.

Browser QA launches Chrome for Testing through `@rightkit/qa-chrome` (resolves the RightKit-managed build; `pnpm exec rightkit-qa-chrome install` keeps it on current stable; override with `RIGHTKIT_CHROME_FOR_TESTING`); launcher owns temp profile & debug port and closes gracefully. Browser QA verifies headless mode & its own isolated profile before dispatching input. Targets are created in background; drivers never request foreground activation. Interruptions stop owned browser & server processes. Browser input uses CDP events, never desktop cursor automation.

## Parallelism

- `pnpm test:edge` runs the vitest `unit` project with file parallelism (`maxWorkers: "50%"`). It no longer passes `--no-file-parallelism --maxWorkers=1`.
- Why it used to be serial: the flag predates per-file environments and was never tied to a cause. Each file gets a fresh module graph and globals under vitest's default isolation, and jsdom is per file (`// @vitest-environment jsdom`). `src/test/setupDom.ts` patches `localStorage`, `sessionStorage` and `Range.prototype` only inside the file that loads it, so those patches do not leak across files.
- The one genuinely shared-resource suite is `scripts/test-tooling-e2e.test.mjs`. It spawns repo validators and writes fixtures, so it runs alone in the `serial` project (`fileParallelism: false`, `maxWorkers: 1`). Run it with `node scripts/run-vitest.mjs run --project serial`. The `test:legal-*`, `test:license-lifecycle` and `test:mac-assoc-matrix` scripts keep their explicit serial flags.
- `scripts/test-runtime-config-e2e.test.mjs` stays excluded from vitest; it uses a unique `mkdtemp` root per case.
- Config lives in the `test` block of `vite.config.ts` (vitest reads it there; no separate `vitest.config.*`).
- A test file that touches the DOM needs its own `// @vitest-environment jsdom` pragma. The default environment is node.

## Acceptance surfaces

| Workflow | Observable outcomes |
|---|---|
| Markdown corpus, commands, structure, source map & extensions | Rendered supported syntax, protected editing, native keyboard history, Find, exact saved bytes & reopening |
| HTML authoring, interactive & consolidation | Child-frame rendering, sandbox boundaries, native authoring, source preservation, history, Find, exact save/reopen |
| MDX | Live JSX behavior, authored source, edit/history, save & reopened rendered output |
| Shell & preferences | Tab selection/order/closure, dirty-document choices, command palette, exports, persisted settings, geometry & computed colors |
| State & legal | Diagnostic privacy, cleared output, stale receipt gating, actual acceptance controls, persisted baked version/hash & legal links |
| Formats | PDF annotation/save/history/navigation, image canvas output & text editing, DOCX authoring & format routes |
| DOCX corpus | 24 imported multilingual fixtures; paginated rendered text, bounds, structures, embedded image pixels, tracked changes & comment anchors; native edit, saved ZIP parts, independent SHA & exact saved-byte reopening |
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

## Real-app PDF edit scenario (`pnpm qa:native`)

`src-tauri/qa-e2e/tests/pdf_edit.rs` (own cargo workspace, `rightkit-qa`; the app links the same crate with its dev-only `control` feature, same shape as Pulse's `hub/qa-e2e`) launches the debug `qa-native` ViewRight hidden with a copy of the tracked fixture `src-tauri/qa-e2e/fixtures/proof-text-50page.pdf` queued through `RIGHTKIT_VIEWRIGHT_QA_OPEN`, accepts the legal gate, replaces one text run with a variant the engine accepts and adds "QA ADDED TEXT" on page 1 with real input, saves with Cmd/Ctrl+S, and asserts on the saved file with `rightkit_pdf::inspect::page_graph_from_bytes` (text, `%PDF`, new SHA-256).
- macOS: run from the login session: `pnpm qa:native pdf_edit` (builds `qa-native` and the test through `rightkit cargo`, then executes the test binary directly; `rightkit cargo test` would lose the GUI session).
- Windows: same two builds from Git Bash, or build by hand and set `VIEWRIGHT_QA_BIN` to `viewright.exe`; run from an interactive session until hidden WebView2 from SSH is proven.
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

## Real-app scenarios (debug `qa-native` build, not the installed package)

`pnpm qa:native` builds the debug app and runs the functional scenarios from `src-tauri/qa-e2e/tests` hidden: `pdf_edit`, `shell`, `formats`, `upgrade` (`bash scripts/qa-native.sh <scenario>` runs one). Functional is the default: assertions on the UI, the saved files and the databases, with zero screenshots; failures print diagnostics text. `pnpm qa:native:visual` is the same run with `VIEWRIGHT_QA_VISUAL=1`, which also captures screenshots for `audit-visual` review; keep screenshots out of routine runs. `upgrade` uses only tracked schema fixtures, never a real database. These are end-to-end workflows; `scripts/test-inventory.mjs` leaves them out of the isolated Rust case ledger.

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
