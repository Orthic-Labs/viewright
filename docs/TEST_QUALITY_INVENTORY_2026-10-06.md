# ViewRight test replacement inventory — 2026-10-06

32 smaller tests replaced by 5 browser E2E workflows: 8 cases in `86b712a0`, 24 cases in current cleanup. Counts refer to individual `it(...)` cases, not assertions. No new isolated test cases added. Two entire test files deleted; five test files pruned.

## Exact totals

| Original file | Removed cases | Replacement workflow |
|---|---:|---|
| `src/app/App.test.tsx` | 5 | Text disk lifecycle |
| `src/app/useGlobalShortcuts.test.tsx` | 3 | Keyboard overflow tabs |
| `src/settings/SettingsPanel.test.tsx` | 5 | Settings persistence & rendered geometry |
| `src/documents/html/HtmlDocument.find.test.tsx` | 4 | HTML Find/source round trip |
| `src/styles/chromeContrast.test.ts` | 1 | Settings persistence & rendered geometry |
| `src/documents/markdown/markdownReadingMeasure.test.ts` | 6 | Settings persistence & rendered geometry |
| `src/app/tabs/TabStrip.test.tsx` | 8 | Tab overview |
| **Total** | **32** | **5 workflows** |

## Replacement outcomes

| Workflow | Observable acceptance criteria |
|---|---|
| Tab overview | Pointer & keyboard opening, search focus, empty search, case-insensitive displayed-title search, Enter/row activation, Escape/focus return, format counts/filtering, bulk removal & exact surviving Markdown order/pane |
| Text disk lifecycle | Unicode edit, dirty state, Cancel retains unsaved content without changing disk, Save-on-close persists bytes/SHA, reopen clean, Don't save discards buffer, reopen/reload retain saved disk content |
| Keyboard overflow tabs | 21 real tabs, 42 forward switches, reverse cycling, digit selection, exact active path & pane, selected tab visible inside overflowing strip, close removes correct tab, file reopen restores identity/order, untitled buffers discarded & stress buffers cleaned |
| Settings persistence & rendered geometry | Spellcheck, session restore, source size, contrast & automatic update preference survive reload; source size affects rendered editor; 4 themes have readable selected controls/chrome; real theme rows fit without overlap; 900/1500px reading geometry, protected containment/local scroll, one ordinary table, full-width expansion & protected editor surface/contrast |
| HTML Find/source round trip | Preview matches, switching surfaces closes stale Find, source edit & source highlights, saved source appears in real sandboxed preview, real child-DOM match marks/active match, original fixtures restored through UI save |

## Full removed-case inventory

### `src/app/App.test.tsx` — 5 cases

1. marks dirty on edit and saves to the same path
2. keeps saved content through the full open, edit, save, close, and reopen lifecycle
3. prompts before closing a dirty document and saves on confirm
4. prompts before closing a dirty TXT tab
5. reopening a file closed without saving shows disk content, not the discarded edits

### `src/app/useGlobalShortcuts.test.tsx` — 3 cases

1. cycles tabs with Ctrl+Tab / Ctrl+Shift+Tab
2. jumps to a tab with Ctrl+<digit> (0-based)
3. reopens a closed tab with Ctrl+Shift+T

### `src/settings/SettingsPanel.test.tsx` — 5 cases

1. persists the spellcheck toggle
2. persists the session restore toggle
3. uses primary text color for selected segmented settings
4. lays theme controls out as four full-width rows
5. persists automatic update check preference

### `src/documents/html/HtmlDocument.find.test.tsx` — 4 cases

1. registers an html-preview provider in interactive mode with the drawer closed (find searches the rendered page)
2. hands find to the source drawer (a 'source' provider) when the drawer is open
3. the bound FindBar finds matches in the source once the drawer is open
4. re-finds in the source when the drawer is opened with find already active (provider switch)

### `src/styles/chromeContrast.test.ts` — 1 cases

1. prevents accent foreground tokens from becoming unreadable inside app chrome

### `src/documents/markdown/markdownReadingMeasure.test.ts` — 6 cases

1. centres prose on the persisted measure inside a full-width document
2. lets tables and code break out of the measure but never past the edge margin
3. keeps protected blocks within document width & scrollable locally
4. removes legacy prose measure breakout rules
5. keeps the supported table on the reader surface with no duplicate overlay editor
6. keeps protected block editors continuous with the reader surface

### `src/app/tabs/TabStrip.test.tsx` — 8 cases

1. renders the overview popover with a focused search field when overviewOpen
2. overview shows type chips with counts and hides zero-count groups
3. overview search narrows the list by filename (case-insensitive)
4. overview type chip narrows within its format group
5. Enter in the overview search field activates the first match and closes
6. overview bulk Close sends the filtered paths to onClosePaths
7. overview row click activates and closes
8. overview Escape closes via the shared popover dismiss

## Retained coverage

Keep source serialization/round-trip corpora, HTML mutation/sandbox safety, PDF save planning, native IPC authority, external-file conflicts, session restoration races, listener freshness, secure licensing/update failures & async preference hydration. HTML provider cleanup ordering & 25ms callback churn tests remain: timing regressions deserve controlled isolated reproduction.

Removed CSS-rule spelling/legacy-selector checks now have rendered outcome coverage; former source syntax itself is not acceptance criteria. Browser persistence uses disposable session-storage disk at Tauri IPC boundary, with real app/editor/save/reopen paths; no native filesystem writes. Installed Mac/Windows behavior requires separate native acceptance. Production bundle must exclude QA disk/readback strings.

## Verification receipts

- Full compiled hidden-browser suite: `.cache/qa-functional/quality-journeys-final.log`; new receipts in `.cache/qa-functional/quality-journeys.json`; runtime issues `[]`.
- 21-tab stress: 42 forward switches, reverse/digit selection, actual pane identity, overflowing-strip visibility & cleanup passed.
- Four themes: selected reading-control contrast minimum 10.49:1; chrome minimum 13.34:1; protected editor 14.22:1, matching reader background.
- Reading geometry: 1500px viewport → 700px prose & 780px table/code rails; 900px viewport → 572.25px prose/rails; wide table scrolls locally; no document horizontal overflow or duplicate table editor.
- HTML preview: authored child content painted, 2 visible match marks, 1 active; source match count 2; both surface changes close stale Find.
- Production build, typecheck, changed-file Biome, 27 named guards/7 marker self-tests, explicit QA disk/readback bundle exclusion & all 32 named deletion checks passed.
- Project policy source updated in `docs/agent-rules.md`; generated `AGENTS.md` synchronized & checked. Workspace doctrine source unchanged.
- Retained Vitest suite: **276 files, 2,413 cases passed** in 149.86s (`quality-retained-tests.log`); previous tranche had 2,437 cases, so current cleanup removes exactly 24.

**GO: test-quality cleanup verified.**
