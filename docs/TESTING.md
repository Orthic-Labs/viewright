# Testing ViewRight

Replace redundant isolated tests with complete browser/native workflows. Treat remaining isolated cases as conversion backlog; document any uniquely necessary guard & its failure in inventory.

## Required verification

`pnpm verify` runs source checks, hidden-browser functional QA, Rust checks & production dependency audit. `pnpm qa:functional:browser` runs browser workflows independently. Missing Chrome/Edge or failed browser assertions fail verification. Browser QA uses compiled app with production-disabled IPC fixtures; it does not certify installed native behavior. QA bundles live under `.cache/qa-functional/dist`, separate from production `dist`. Failures write bounded tab/search diagnostics to `.cache/qa-functional/failure.json` & capture `viewright-functional-failure.png`; these are last-failure artifacts, not current-run success receipts.

Browser workflows must assert resulting content/state, not only clicks, callback invocations or successful mounting. Inspect persisted bytes for save/reopen workflows, selected document & actual active pane for tab navigation, and surviving documents after close. Include negative transitions, runtime errors & cleanup. Keep production app data isolated.

## Reduction implemented, 2026-10-06

Eight mocked overview tests in `src/app/tabs/TabStrip.test.tsx` replaced by `scripts/qa-tab-overview.mjs`, executed within existing browser suite. One continuous workflow covers all-document listing, focus, empty search, case-insensitive displayed-title search, Enter activation, Escape/focus return, row activation, type counts/filtering & actual bulk removal with surviving Markdown pane intact. Strip focus & dirty-close warning cases remain unconverted; callback-only global shortcut cases now have keyboard E2E outcomes.

Full browser run also exposed existing PDF FreeText save retry leaving its error overlay open. Workflow now dismisses observed stale-plan dialog before its single retry, preventing later pointer checks from hitting that overlay. Unexpected save failures still fail QA.

Removed arbitrary minimum test-file/case floors from regression guard. Test collection must still succeed & be nonempty; named regression requirements, collection boundaries & forbidden skip/only checks remain.

## Completed reduction map

| Existing coverage | Stronger replacement | Unconverted coverage |
|---|---|---|
| `src/styles/chromeContrast.test.ts`, `src/documents/markdown/markdownReadingMeasure.test.ts` CSS substring/regex checks | Computed contrast & bounding-box/scroll assertions across narrow/wide viewports, reading-width settings & theme changes | Deliberate security/architecture boundaries separately |
| `src/app/App.test.tsx` mocked open/edit/save/close cases | One open → edit → cancel close → save → close → reopen workflow verifying persisted content & dirty state | Setup snapshots, external-file conflict identity, restore races |
| `src/app/useGlobalShortcuts.test.tsx` callback-only tab actions | Keyboard-driven selection, close/reopen & overflow workflow verifying exact active path/pane & order | Listener freshness, native-only dispatch contracts |
| `src/documents/html/HtmlDocument.find.test.tsx` provider registration checks | Preview Find → source → edit → Find again → preview transition with visible matches & no stale highlights | Provider cleanup/churn races |
| Settings toggle/layout microtests | Change preferences → close → reload → reopen Settings; verify persisted values & document behavior | Migration, secure license storage, async hydration conflicts |

32 cases across 7 files replaced by 5 browser workflows; see [full removed-case inventory](TEST_QUALITY_INVENTORY_2026-10-06.md). Each deletion follows passing replacement outcomes. Remaining cases require review for unique failure coverage; no category grants blanket retention.

## Evidence

Current change: `.cache/qa-functional/quality-journeys*.log` & `quality-journeys.json`; workflow receipt appears as `tabOverview` in successful browser-suite output. Browser screenshots & runtime issue receipts use existing `.gstack/qa-reports/screenshots/` & `.cache/qa-functional/` paths.

Validated: full hidden-browser suite passed (`test-quality-final-r3.log`), six initial tabs → four filtered text buffers closed → both original Markdown paths preserved in order; runtime issue receipt `[]`. Typecheck, Vitest checkpoint, named regression guards, changed-file Biome checks & production build passed. QA cleanup reported no owned server running. Production `dist/index.html` SHA-256 remained `d74f7c09e8284f5e94633f4134f4b4f9fd7507d8fbefe764822bbc11ebbb2270` across browser run.

Expanded workflows live in `scripts/qa-quality-journeys.mjs`: disposable IPC-boundary disk, 21-tab stress navigation, preference reload/geometry/contrast & real HTML child-frame Find. `qaQuality=1` uses separate fixture disk namespace, preventing contamination of existing format QA. See inventory for final verification receipts.

Final expanded verification: 276 test files at historical checkpoint/2,413 cases passed; full hidden-browser suite passed with runtime issues `[]`; production build excludes QA disk/readback code. Exact 32-case removal inventory passed absence checks.

## Expanded reduction — ongoing

Initial 32-case cleanup did not meet requested scale. Current tranche deletes 144 cases from 27 files: 91 replaced by browser outcomes, 40 by 2 whole-document core integration tests & 13 subsumed by existing randomized oracle. Cumulative deletion is 176; net isolated-case reduction is 174. Current Vitest run passes 2,271 cases. Thousands-scale objective is still open.

Browser corpus exercises 13 Markdown document journeys; protected authoring exercises code, math & Mermaid Cancel/Done/save/undo/redo/reload. HTML authoring exercises actual child editor, Cancel/Done, block rename, history, exact persisted source & reload. Extend these workflows before adding microtests. Any surviving isolated case must protect an outcome uniquely difficult to verify through app workflow; category membership alone does not justify retention.

Full names, replacement classifications, discovered defects & current receipts live in [test replacement inventory](TEST_QUALITY_INVENTORY_2026-10-06.md#expanded-reduction--ongoing). Browser replacements & whole-document integration are counted separately. Integrated browser verification now passes, including visible HTML Find highlights after source return (`reduction-browser-integrated-r60.log`); release approval still requires installed native & full release QA evidence.

Additional 10-case E2E replacement: nested/multiple highlights, definition lists & abbreviations now run through complete rendered edit/history/save/reload corpus. Cumulative deletions: 186; browser-E2E replacements: 133. Exact names & receipts are recorded in `TEST_QUALITY_INVENTORY_2026-10-06.md`. Remaining isolated cases are unconverted backlog, not a blanket retention decision.

18-document corpus adds wiki-link & citation replacement: 9 further cases deleted; cumulative 195 deletions, including 142 browser-E2E replacements. Exact inventory above remains authoritative; reduction continues.

Verified checkpoint: 195 deletions / 142 browser-E2E replacements; 2,252 remaining cases across 276 files pass. Full hidden-browser suite with 18-document corpus passes (`reduction-browser-remount-final.log`); production build excludes QA hooks. Thousands-scale conversion remains active.

Native pointer command checkpoint: 199 cumulative deletions / 146 browser-E2E replacements. Nine toolbar commands preserve selected text, exact source/history & saved/reopened output; exact four additional deletions are recorded in inventory. Keyboard expansion is still under verification.

20-command keyboard/selection checkpoint passes (`reduction-commands-r11.log`). Cumulative inventory: **203 deleted / 150 browser-E2E replacements / 40 core-integration replacements / 13 oracle duplicates**; two integration cases added. Exact deleted names live in inventory. Full-suite verification is running for latest selection fixes & deletions.

Full-suite checkpoint: 2,244 tests pass before four weak bridge cases were removed; hidden browser suite passes with 20 commands, 18-document corpus & zero runtime issues (`reduction-browser-commands-full.log`). Current cumulative deletions: **207**, including **154 browser-E2E replacements**. Real Alt+Arrow block movement passes (`reduction-commands-r13.log`); edge & table workflows are expanding.

Latest inventory: **230 deleted**, including **177 browser-E2E replacements**. Table operations & min/max boundaries pass 15 complete app journeys; exact deleted names & receipts are recorded in inventory. Thousands-scale reduction remains active.

Current inventory: **235 deleted / 182 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**. Native keyboard table commands & exact source selection pass; E2E also repaired live/saved GFM header mismatch.

Resume checkpoint (2026-10-06): full browser suite passed with 27 Markdown corpus fixtures, 24 command fixtures & 18 table fixtures (`.cache/qa-functional/reduction-browser-tables-full.log`). Remaining suite passed **2,212/2,212** (`reduction-expanded-r5-results.json`). Current exact deletion inventory remains **235**. Shared-platform extraction must preserve these observable outcomes. Source-map browser replacement is under development; no source-map cases have been deleted.

Source-map browser workflow now passes (`.cache/qa-functional/reduction-source-map-r9.log`): five native partial edits across paragraphs, lists, quotes, headings & tables; incremental map equals fresh full parse; IDs remain unique; downstream identity survives; undo/redo, exact save, reload & fixture restoration pass. Observer is read-only & absent from production output. No source-map deletion is credited until broader replacement coverage passes.

Current cumulative inventory: **293 cases deleted**, including **240 browser-E2E replacements**, **40 whole-document integration replacements** & **13 redundant oracle cases**; two integration cases added, giving **291 net isolated-case reduction**. Source-map lifecycle replaced 58 cases after 57 full-run fixtures plus explicit hidden-list-heading fixture passed (`source-map-structural-full-r5.log`, `source-map-hidden-heading.log`). Exact names appear in `docs/TEST_QUALITY_INVENTORY_2026-10-06.md`. Remaining seeded source-map cases are unconverted property coverage; their oracle now includes exact slugs, resolved references & nested nodes without old approximation exceptions. E2E repaired slug/reference defects & QA observer remains absent from production output.

Post-deletion suite: **2,154/2,154 pass** (`reduction-expanded-r6-results.json`). Typecheck, production build, guard verification & changed-file static checks pass. Strict seeded source-map oracle also passes all 40 cases. Full browser verification with all 58 source-map fixtures passed (`reduction-browser-source-map-full.log`); runtime issues are empty.

Latest cumulative inventory: **295 deleted**, comprising **242 browser-E2E replacements**, **40 whole-document integration replacements** & **13 oracle duplicates**; net isolated-case reduction **293**. Three HTML authored-byte workflows pass (ordinary edit/rename, uppercase tag, nested-inline preservation), replacing two planner microtests; remaining planner suite passes **69/69**. Exact names & receipts are in `docs/TEST_QUALITY_INVENTORY_2026-10-06.md`. Full browser checkpoint passes with zero runtime issues; full remaining-suite checkpoint passes 2,154/2,154 before these two additional deletions.

Latest verified inventory: **313 deleted / 260 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**; net isolated-case reduction **311**. All 21 HTML workflows pass native authoring/structural operations, full table/list topology, exact bytes, undo/redo, save & reload (`html-structural-topology-full.log`). Remaining suite passes **2,134/2,134** (`reduction-expanded-r7-results.json`). Exact 18 additional planner deletions appear in inventory. Shared-crate moves must preserve app-level outcomes; browser fixtures certify frontend behavior while installed native acceptance separately checks actual host bindings.

Contextual-control conversion adds seven deletions: **320 cumulative / 267 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, net isolated-case reduction **318**. Real list/table selection exposes correct contextual controls & Properties, then validates complete edit/history/save/reload outcomes (`html-contextual-list.log`, `html-contextual-table.log`). Exact deleted callback/context cases appear in inventory.

Insertion/draft checkpoint: **328 deleted / 275 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**; net isolated-case reduction **326**. Seven native sibling insertions & three edited-cell workflows pass exact render/source/history/save/reload outcomes. E2E exposed unwanted paragraph insertion in plain table cells; inline-authored cells now use inline schema while authored block children keep block schema. Exact eight deletions & receipts appear in inventory; full remaining-suite/HTML verification is running.

Post-deletion checkpoint: **2,119/2,119 pass** (`reduction-expanded-r8-results.json`); production build, typecheck, regression guards & changed-file static checks pass. Expanded 31-fixture HTML browser run remains in progress (`html-expanded-cell-full.log`).

Native formatting/mutation checkpoint: **343 deleted / 290 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, net isolated-case reduction **341**. Eight formatting workflows & comment/attribute-preserving rename replace 15 isolated cases after exact native outcomes pass. Full 31-fixture structural/draft HTML checkpoint passed (`html-expanded-cell-full.log`). Exact names/receipts are in inventory.

Uniquely necessary isolated mutation guards currently include `rejects overlapping patches`, `rejects a patch outside the mutation boundary`, `rejects a mutation boundary that leaks out of the impact boundary`, `rejects an impact boundary outside the editable body`, `rejects a stale exact slice (expectedText guard)` & `a stale inverse fails closed instead of guessing` in `htmlMutationEngine.test.ts`. These six cases inject invalid internal mutation plans unreachable through valid user commands; they independently prove rejection before any authored bytes change. Positive mutation/history behavior moved to native browser workflows; other surviving cases remain conversion backlog.

Post-deletion verification: **2,104/2,104 pass** (`reduction-expanded-r9-results.json`); 114 focused HTML cases pass (`html-format-after-deletion-r2.log`), named guards & changed-file static checks pass. Integrated browser verification with 40 HTML fixtures is running (`reduction-browser-html-format-full.log`). Initial focused run found an empty describe left by deletion; removed empty wrapper before passing rerun.

Integrated browser checkpoint passes (`reduction-browser-html-format-full.log`, status `ok`), including all 40 HTML fixtures, 58 source-map fixtures, corpus, commands, tables, tabs, settings & existing PDF/format checks. Runtime issues are empty. Property workflows added afterward are undergoing focused verification & are not credited to this checkpoint.

Property checkpoint: **351 deleted / 298 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, net isolated-case reduction **349**. Five native property workflows pass authored field/value inspection, empty-name rejection, Cancel, Escape from actual input/Apply focus, exact bytes/render/history/save/reload (`html-property-native-r2.log`). Eight superseded cases deleted. Native probe found in-frame action-button Escape missing standalone keyboard handling; both overlay paths now dismiss before closing editor & restore focus. Exact names/receipts appear in inventory.

Link/image prompt checkpoint: **365 deleted / 312 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, net isolated-case reduction **363**. Five native prompt workflows pass prefills, negative dismissal/focus, exact source/render/history/save/reload & actual image decoding (`html-prompt-native-r4.log`). Fourteen superseded cases deleted. E2E repaired original-href capture & ampersand escaping; literal `&copy;` property value round trip passes (`html-property-entity-r3.log`). Full remaining-suite & 50-fixture HTML verification are running. Exact names/receipts appear in inventory.

Post-deletion suite passes **2,082/2,082** (`reduction-expanded-r10-results.json`); typecheck, production build & named guards pass (`html-prompt-final-*.log`). Deletion audit finds no surviving individually declared cases among current 333-case tranche. Full 50-fixture HTML run remains live (`html-properties-prompts-full.log`).

Combined HTML checkpoint passes all **50 fixtures** (`html-properties-prompts-full.log`), covering authoring, structural commands, spans/nested tables, draft sequencing, insertions, formatting, properties, link/image prompts & exact history/save/reload after current fixes. Five new image replacement/property fixtures added afterward are pending focused verification.

Image authoring checkpoint: six superseded isolated cases removed after five native browser workflows passed (`html-image-native-r3.log`): replacement with data/local authored src & alt/title/data-origin properties, exact bytes/render, undo/redo, save/reload. Cumulative deletions: 371; 318 browser-E2E replacements, 40 integration replacements & 13 redundant oracle cases. Net isolated reduction: 369. Exact names in `TEST_QUALITY_INVENTORY_2026-10-06.md`.

Full current HTML authoring corpus: **55/55 PASS**, runtime gate clear (`html-authoring-full-r11.log`). Covers structural edits, table drafts, inline formatting, attributes, links & images with exact source preservation, history & persistence.

Image-viewer checkpoint: deleted one callback-mock zoom test after native keyboard zoom & rendered-size workflow passed (`image-viewer-native-r10.log`). Cumulative 372 deletions: 319 browser-E2E replacements, 40 integration replacements & 13 oracle duplicates. Net isolated reduction: 370. Full inventory records exact case.

PDF authoring checkpoint: replaced one size callback mock with native input, scaled-font/placement, incremental save, repeated-save preservation & fresh reopened raster workflow (`pdf-authoring-native-r8.log`); screenshots inspected. Browser broker uses persisted mock PDF bytes on reopen. Cumulative **373 deletions**: **320 browser-E2E replacements**, **40 integration replacements**, **13 oracle duplicates**. Net root-suite reduction **371**. Native PDF backend acceptance remains separate.

Latest broad source verification: `pnpm verify:js` **PASS** (`reduction-verify-js-r14.log`): 274 test files / 2,074 cases, typecheck, lint (five existing warnings), regression guards, font gate, DOCX fidelity, production build, format graph & source Mac association checks. Installed native acceptance is separate. Final PDF native-input browser rerun passes after label extraction (`pdf-authoring-native-r9.log`); screenshots inspected.

Native lifecycle & PDF statistics checkpoint: **382 deleted / 329 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **380 net root-suite reduction**. Nine exact deletions appear in inventory. `app-lifecycle-native-r10.log` proves native creation, two exact persisted text drafts & saved-active restoration, live title/statistics, Markdown save-as/fresh reopen & brokered opens. `pdf-authoring-native-r10.log` proves PDF excludes text statistics alongside native authoring/save/reopened raster. Broad post-deletion verification pending.

Post-deletion broad source verification: `pnpm verify:js` **PASS** (`reduction-verify-js-r15.log`): **274 files / 2,065 cases**, typecheck, lint, regression guards, fonts, DOCX fidelity, production build, format graph & source Mac associations. Deletion audit passes: 295 individual declarations + 55 parameterized rows = 350 expanded deletions, zero survivors; initial tranche adds 32. Production output excludes QA Markdown observer markers. Integrated browser run is pending.

Restart extension: native untitled Markdown restoration failed before repair (`markdown-session-probe-r16.log`), then complete lifecycle passed after preserving Markdown format metadata (`markdown-session-fix-r17.log`). Exact source, rendered heading, dirty state, save-as & fresh saved-file reopen pass. Focused runtime/launch tests pass 16 cases & typecheck passes. Integrated browser run `reduction-browser-integrated-r15.log` failed intermittently at block-containing HTML table-cell draft insertion: expected paragraph wrapper was absent in saved bytes. Single-case reproduction passes (`html-block-cell-repro-r16.log`); three-case draft sequence under investigation. Release signoff remains unissued.

Post-repair broad source verification: `pnpm verify:js` **PASS** (`reduction-verify-js-r18.log`), still **2,065 cases**. Full browser rerun r18 exposed an overstrict new readiness assertion comparing later edits against initial fixture; corrected observer to compare currently persisted document topology. This is QA correction, with no weakened saved-byte expectation.

Corrected target-topology readiness passes all three draft-table workflows (`html-draft-topology-r19.log`), including block-containing cells, exact history/save/reload & fixture restoration. Full integrated rerun is active (`reduction-browser-integrated-r20.log`); no integrated acceptance claim yet.

Save-as consolidation removes two additional App mocks after complete lifecycle passes: live first-line default filename, exact saved bytes, active-path replacement & fresh reopened rendering (`markdown-session-fix-r17.log`). Current inventory **384 deleted / 331 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **382 net root-suite reduction**. Expanded journal 352 cases.

Latest post-deletion broad verification: `pnpm verify:js` **PASS** (`reduction-verify-js-r21.log`), **274 files / 2,063 cases**. Focused App tests pass **53/53** (`save-as-post-deletion-r20.log`). Integrated browser r20 again fails exact paragraph-wrapper preservation in block-containing HTML table-cell draft insertion; target-topology readiness did not resolve this defect. Bounded 28-fixture sequence with read-only editor-state observations is running (`html-draft-isolation-r22.log`). No integrated or release signoff.

Block-cell repair: visual table schema accepts inline-only cells, so parsing authored block children through a table wrapper flattened paragraph structure. In-frame block-cell editor now parses its authored inner fragment directly; paste follows same boundary. Focused HTML checks pass 62 cases; typecheck passes. Native browser draft sequence passes all three workflows (`html-block-fragment-browser-r24.log`), with read-only DOM observations proving paragraph remains during typing & exact structural/history/save/reload outcomes. Full integrated r25 & broad r24 verification running. Bounded diagnostic r22 stopped before draft cases due initial numeric range; range now follows named final draft fixture.

Broad source verification after block-cell repair: `pnpm verify:js` **PASS** (`reduction-verify-js-r24.log`), **274 files / 2,063 cases**, with typecheck, lint, named guards, fonts, DOCX fidelity, production build, format graph & source Mac association checks. Current inventory remains **384 deletions**, including **331 browser-E2E replacements**, **40 integration replacements** & **13 oracle duplicates**. Full integrated browser r25 remains active.

Table context/bounds consolidation: two additional microtests deleted after integrated r25 passed all 18 native table workflows, including actual toolbar context, rendered topology/alignment, source-range selection, history/save/reload & exact unchanged bytes at row/column caps. Current inventory **386 deletions / 333 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **384 net root-suite reduction**. Full runner remains active.

Integrated browser checkpoint: `reduction-browser-integrated-r25.log` **PASS**, exit 0 / status `ok`, runtime gate clear. Includes full 55-fixture HTML corpus with repaired block-cell fidelity, image zoom, PDF authoring/persistence, untitled Markdown restart, 27 Markdown corpus fixtures, 24 command fixtures, 18 table fixtures with exact no-change bytes, 58 source-map fixtures, protected editing, tabs/settings & legacy UI/PDF checks. Mixed-alignment table extension added afterward is undergoing separate acceptance (`table-alignment-vector-r27.log`), with no deletion credited yet. Post-deletion focused Markdown/table suite passes **39/39** (`table-context-post-deletion-r26.log`).

Mixed-alignment consolidation deletes two additional table microtests after native insertion/deletion workflows pass: every cell alignment, exact full Markdown, history/save & fresh reopen (`table-alignment-vector-r27.log`). Current inventory **388 deletions / 335 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **386 net root-suite reduction**; table corpus now 20 workflows.

Post-consolidation verification: full table browser corpus **20/20 PASS**, runtime gate clear (`table-corpus-20-r28.log`); broad `pnpm verify:js` **PASS**, **274 files / 2,059 cases** (`reduction-verify-js-r28.log`). Deletion audit passes 301 individual declarations + 55 parameterized rows = 356 expanded deletions; initial 32 produces current 388 total. Four new native HTML inline-preservation workflows are being verified (`html-inline-preservation-r29.log`), with no deletion credited.

## HTML preservation consolidation — 2026-10-07

Five native HTML workflows now verify exact authored attributes, quoting, custom CSS, entities & whitespace across formatting, Cancel, history, save & reopen. Deleted two superseded planner cases after their browser replacements passed. Exact names & receipts appear in [replacement inventory](TEST_QUALITY_INVENTORY_2026-10-06.md#html-authored-byte-preservation--2026-10-07). Current total: 390 deletions, including 337 replaced by browser E2E, 40 by integration & 13 redundant oracle duplicates; net root-suite reduction 388. Remaining cases are conversion backlog except explicitly documented unique isolated guards.

Native tab reordering now verifies pointer drops before target & after last tab, plus own-slot jitter activation, using rendered tab geometry, exact order, active document/pane & exact cleanup (`tab-reorder-r41.log`). Three mocked App cases & unused drag helpers deleted after PASS. Current cumulative deletion inventory: 393 cases, 340 replaced by browser E2E; net root-suite reduction 391.

Four additional native HTML text-edit workflows replace four byte-preservation planner cases after exact source, history & save/reopen PASS (`html-text-preservation-r42.log`). Current total: 397 deleted cases, 344 replaced by browser E2E, net root-suite reduction 395; default HTML corpus 64 workflows.

Native partial-link Bold/unbold workflows verify exact single-anchor bytes & unknown attributes, mark extent, undo/redo & save/reopen. Four AddLink microtests & two link-resolution planner cases deleted after PASS. Current cumulative inventory: 403 deleted cases, 350 replaced by browser E2E, 40 by integration, 13 redundant oracle duplicates; net root-suite reduction 401. Exact names & receipts remain in inventory. Default HTML corpus: 66 workflows.

Whole-document wrapped prose plus protected code/Mermaid/raw HTML workflow replaces three serializer/projection microtests after rendered flow & exact untouched source pass through native typing/history/save/reload (`markdown-wrapped-prose-r49.log`). Current cumulative: 406 deletions, 353 replaced by browser E2E, 40 by integration, 13 oracle duplicates; net root-suite reduction 404. Markdown corpus: 28 workflows.

Native Markdown structural workflow verifies repeated typing, shifted-block edits, type/delete clean restoration without save, Enter insertion, exact paragraph deletion, shared history & persisted reopen. Four projection microtests deleted after `markdown-structural-r59.log` PASS. Current cumulative: 410 deletions, 357 replaced by browser E2E, 40 by integration, 13 oracle duplicates; net root-suite reduction 408. Workflow is registered in default browser suite.

Integrated browser verification `reduction-browser-integrated-r60.log` PASS after structural Markdown replacements: HTML 66 workflows, Markdown corpus 28, commands 24, tables 20, source-map 58, protected editors, PDF/image/lifecycle & tab stress; runtime issues empty. Broad verification `reduction-verify-js-r60.log` PASS: 274 files / 2,037 root cases.

DOCX keyboard table workflow replaces both picker microtests after `docx-authoring-r65.log` PASS: native grid navigation, 3×4 rendered table, actual DOCX ZIP dimensions, exact saved hash & fresh reopen. Default browser suite includes DOCX authoring. Current cumulative: **412 deleted / 359 browser-E2E replacements / 40 integration replacements / 13 oracle duplicates**, **410 net reduction**, 50 original files. DOCX browser persistence is confined to disposable QA profile; production marker check PASS.

Four whole-document Markdown workflows replace eight parameterized parser/source-slice checks after `whole-markdown-r69.log` PASS: protected fixture, architecture, features & editor plan, untouched original bytes, native typing/history, exact save & fresh reopen. Default corpus now 32 workflows. Current cumulative: 420 deletions, 367 browser-E2E replacements, 40 integration replacements, 13 oracle duplicates; net reduction 418 across 50 original files.

Full default 32-workflow Markdown corpus regression PASS (`corpus-32-r70.log`), zero runtime issues; post-deletion parser check PASS (2 files / 6 cases).

Markdown insertion checkpoint (2026-10-07): 13 complete native-input insertion workflows plus tab/source/Escape ownership transitions pass. Six superseded cases deleted; **426 cumulative deletions / 373 browser-E2E replacements / 424 net reduction**. Exact names & receipts live in inventory. Workflow runs by default; source-only fallbacks & template cursor metadata remain conversion backlog. E2E repaired slash-menu notification overlap & missing live footnote rendering.

Interactive HTML checkpoint: one complete story replaces seven generated-code assertions with actual inline/HTTP script execution, confinement, multiple-block live CSS, persisted reopen, viewport & unsupported-source outcomes. **433 cumulative deletions / 380 browser-E2E replacements / 431 net reduction**. `html-interactive-r82.log` passes; remaining file cases pass 20/20. Exact names live in inventory.

Latest verified checkpoint: full integrated browser suite r78 PASS with zero runtime issues; interactive HTML r82 separately PASS. `pnpm verify:js` r86 PASS: 272 files / 2,014 cases. Inventory audit: 54 original files / 433 deleted cases / zero surviving deleted declarations.
