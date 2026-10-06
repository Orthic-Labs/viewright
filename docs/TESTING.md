# Testing ViewRight

Prefer observable user outcomes over test counts. UI changes should extend browser workflows; add isolated tests for algorithms, serialization, security boundaries or timing failures that browser workflows cannot reliably reproduce.

## Required verification

`pnpm verify` runs source checks, hidden-browser functional QA, Rust checks & production dependency audit. `pnpm qa:functional:browser` runs browser workflows independently. Missing Chrome/Edge or failed browser assertions fail verification. Browser QA uses compiled app with production-disabled IPC fixtures; it does not certify installed native behavior. QA bundles live under `.cache/qa-functional/dist`, separate from production `dist`. Failures write bounded tab/search diagnostics to `.cache/qa-functional/failure.json` & capture `viewright-functional-failure.png`; these are last-failure artifacts, not current-run success receipts.

Browser workflows must assert resulting content/state, not only clicks, callback invocations or successful mounting. Inspect persisted bytes for save/reopen workflows, selected document & actual active pane for tab navigation, and surviving documents after close. Include negative transitions, runtime errors & cleanup. Keep production app data isolated.

## Reduction implemented, 2026-10-06

Eight mocked overview tests in `src/app/tabs/TabStrip.test.tsx` replaced by `scripts/qa-tab-overview.mjs`, executed within existing browser suite. One continuous workflow covers all-document listing, focus, empty search, case-insensitive displayed-title search, Enter activation, Escape/focus return, row activation, type counts/filtering & actual bulk removal with surviving Markdown pane intact. Retain strip focus & dirty-close warning coverage; callback-only global shortcut cases now have keyboard E2E outcomes.

Full browser run also exposed existing PDF FreeText save retry leaving its error overlay open. Workflow now dismisses observed stale-plan dialog before its single retry, preventing later pointer checks from hitting that overlay. Unexpected save failures still fail QA.

Removed arbitrary minimum test-file/case floors from regression guard. Test collection must still succeed & be nonempty; named regression requirements, collection boundaries & forbidden skip/only checks remain.

## Completed reduction map

| Existing coverage | Stronger replacement | Retain |
|---|---|---|
| `src/styles/chromeContrast.test.ts`, `src/documents/markdown/markdownReadingMeasure.test.ts` CSS substring/regex checks | Computed contrast & bounding-box/scroll assertions across narrow/wide viewports, reading-width settings & theme changes | Deliberate security/architecture boundaries separately |
| `src/app/App.test.tsx` mocked open/edit/save/close cases | One open → edit → cancel close → save → close → reopen workflow verifying persisted content & dirty state | Setup snapshots, external-file conflict identity, restore races |
| `src/app/useGlobalShortcuts.test.tsx` callback-only tab actions | Keyboard-driven selection, close/reopen & overflow workflow verifying exact active path/pane & order | Listener freshness, native-only dispatch contracts |
| `src/documents/html/HtmlDocument.find.test.tsx` provider registration checks | Preview Find → source → edit → Find again → preview transition with visible matches & no stale highlights | Provider cleanup/churn races |
| Settings toggle/layout microtests | Change preferences → close → reload → reopen Settings; verify persisted values & document behavior | Migration, secure license storage, async hydration conflicts |

32 cases across 7 files replaced by 5 browser workflows; see [full removed-case inventory](TEST_QUALITY_INVENTORY_2026-10-06.md). Each deletion follows passing replacement outcomes. PDF save planning, HTML mutation safety, Markdown round-trip corpus & native authority tests remain valuable: E2E fixtures cannot substitute for those algorithms or native effects.

## Evidence

Current change: `.cache/qa-functional/quality-journeys*.log` & `quality-journeys.json`; workflow receipt appears as `tabOverview` in successful browser-suite output. Browser screenshots & runtime issue receipts use existing `.gstack/qa-reports/screenshots/` & `.cache/qa-functional/` paths.

Validated: full hidden-browser suite passed (`test-quality-final-r3.log`), six initial tabs → four filtered text buffers closed → both original Markdown paths preserved in order; runtime issue receipt `[]`. Typecheck, retained Vitest suite, named regression guards, changed-file Biome checks & production build passed. QA cleanup reported no owned server running. Production `dist/index.html` SHA-256 remained `d74f7c09e8284f5e94633f4134f4b4f9fd7507d8fbefe764822bbc11ebbb2270` across browser run.

Expanded workflows live in `scripts/qa-quality-journeys.mjs`: disposable IPC-boundary disk, 21-tab stress navigation, preference reload/geometry/contrast & real HTML child-frame Find. `qaQuality=1` uses separate fixture disk namespace, preventing contamination of existing format QA. See inventory for final verification receipts.

Final expanded verification: 276 retained test files/2,413 cases passed; full hidden-browser suite passed with runtime issues `[]`; production build excludes QA disk/readback code. Exact 32-case removal inventory passed absence checks.
