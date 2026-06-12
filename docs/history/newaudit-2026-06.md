# ViewRight Cheap Wins Audit - Disposition (historical)

Generated: 2026-06-03
Reviewed: 2026-06-04

## 2026-06-04 Implementation Pass (committed + pushed)

Implemented the clearly-correct items from "Valid, Not Fixed" (gates: vitest 222/222, tsc, cargo):

- **Done:** Ctrl+Shift+T reopen closed tab · Ctrl+Tab / Ctrl+Shift+Tab · Ctrl+1–9 jump · `?` shortcut help overlay · Ctrl+E toggle sidebar · Ctrl+0 reset font · Alt+Z word wrap · F3 / Shift+F3 find next/prev · sidebar tab filter · skip-to-content link · untitled "draft saved" indicator · middle-click close tab · copy document contents · **toast stack + aria-live announce** (one system, wired to save/save-as/copy) · duplicate-as-draft · PDF invalid-page shake.
- **Still open (need a product decision or are heavier):** markdown export to HTML/plain · distraction-free mode (Ctrl+Shift+F) · sidebar drag-reorder · find-query history · custom tooltip component · image info panel · image redo stack · persist PDF panel choice · format-on-save · HTML iframe console drawer · shared `useFocusTrap` applied to all dialogs.

The tables below are the original disposition; treat the "Valid, Not Fixed" rows above as superseded where listed Done.

Scope: validate the cheap-wins list against the current ViewRight codebase, fix items that are clearly correct and low-risk, and record what remains.

## Fixed In This Pass

| Area | Original item | Status | Files |
|---|---|---|---|
| Error handling | Add root React error boundary | Fixed | `src/app/ErrorBoundary.tsx`, `src/main.tsx`, `src/app/ErrorBoundary.test.tsx` |
| Error handling | Wrap lazy viewers in per-format boundary | Fixed | `src/documents/DocumentRouter.tsx` |
| Error handling | Replace generic `Loading...` with non-jumping skeleton | Fixed | `src/documents/DocumentRouter.tsx` |
| Form validation | Real-time/inline loopback URL validation in `OpenUrlDialog` | Fixed | `src/app/chrome.tsx`, `src/app/chrome.test.tsx` |
| Accessibility | Gate JS smooth scroll behind `prefers-reduced-motion` | Fixed | `src/state/motion.ts`, `src/state/motion.test.ts`, `src/documents/markdown/MarkdownView.tsx`, `src/documents/html/HtmlViewer.tsx`, `src/documents/html/htmlBridgeScript.ts` |

Notes:
- The per-format boundary currently offers `Reload`. The original "Open as text" fallback is valid only for text-backed formats and needs a new app-level route/action to avoid incorrectly treating PDF/DOCX/image bytes as text.
- URL validation accepts only `http(s)` loopback hosts: `localhost`, `127.0.0.1`, and `[::1]`/`::1`.

## Already Covered Or Partially Covered

| Area | Item | Disposition |
|---|---|---|
| Keyboard shortcuts | Command Palette discoverability | Partially covered. `Ctrl+Shift+P` exists and palette entries include hints. A dedicated `?` shortcut overlay is still valid but not strictly missing. |
| Keyboard shortcuts | `Ctrl+F`, replace, save/open/new/print/close | Already covered by `src/app/useGlobalShortcuts.ts` and format bridges. |
| Markdown/Text | Word wrap command palette action | Already covered: `useCommandPalette` has `Word wrap: On/Off`; editor toolbar also exposes wrap. `Alt+Z` binding is still missing. |
| Empty state | Drag/open hint | Already covered. Current empty state says: `drag md, txt, pdf, html, docx, or images onto the window`. A first-run dismissible strip is optional. |
| PDF | Text layer | Partially covered. `PdfViewer` renders pdf.js `.textLayer`; native text selection should work through pdf.js CSS. Custom right-click "Copy text" is not implemented. |
| Image viewer | Basic zoom status announcement | Partially covered. Toolbar zoom label has `aria-live="polite"`. A global announcement system is still missing. |
| CodeMirror integration | Source editing/history | Covered. CodeMirror source editing and history are implemented. |

## Valid, Not Fixed In This Pass

These are real product/UX improvements, but they are not "fix immediately" items because they need state shape, design, or runtime dogfooding decisions.

| Priority | Item | Why not fixed now |
|---|---|---|
| P0 | `Ctrl+Shift+T` reopen closed tab | Needs a closed-tab stack and decision about restoring unsaved state, not just a keybind. |
| P0 | `Ctrl+Tab` / `Ctrl+Shift+Tab` next/previous tab | Valid. Needs keymap conflict testing with editors and browser/WebView behavior. |
| P0 | `Ctrl+1..9` jump to tab N | Valid. Should be implemented with tab ordering and sidebar order after deciding reorder behavior. |
| P0 | Shortcut help overlay via `?` | Valid. Best paired with current command palette commands so shortcuts do not drift. |
| P0 | Sidebar tab filter | Valid for many open docs. Needs UI placement decision in collapsed vs expanded rail. |
| P0 | Markdown export as HTML/plain text | Valid. Needs command palette actions plus save/download behavior choice in Tauri. |
| P0 | Toast stack | Valid. Should replace one-off feedback messages consistently, not be added piecemeal. |
| P0 | Sidebar drag reordering | Valid. Needs persisted ordering and keyboard-accessible reorder semantics. |
| P0 | Duplicate document/tab | Valid. Needs semantics: duplicate tab view into same file vs create unsaved copy. |
| P1 | `Ctrl+Shift+F` distraction-free reading | Valid but product-level; needs chrome/sidebar/status hiding rules. |
| P1 | `Ctrl+0` reset zoom/font size | Valid. Needs per-format reset policy: reading font, source font, PDF zoom, HTML zoom, image zoom. |
| P1 | `Ctrl+E` toggle sidebar | Valid. Simple, but should land with shortcut help so it is discoverable. |
| P1 | `F3` / `Shift+F3` find next/previous | Valid. Should route through shared `FindBar` without reopening/focusing the bar unexpectedly. |
| P1 | `aria-live` announcement hook | Valid. Needs central app-level announce region and integration into save/find/open feedback. |
| P1 | Skip-to-content link | Valid. Needs first-focus placement in frameless shell. |
| P1 | Shared `useFocusTrap` | Valid. Current dialogs/palette have focus handling but not a reusable trap. Needs careful testing so editor shortcuts are not trapped incorrectly. |
| P1 | PDF page-number clamp/shake | Valid. The page box clamps through viewer commit logic, but visible invalid feedback is not present. |
| P1 | Find query history dropdown | Valid. Needs privacy/localStorage decision and keyboard behavior. |
| P1 | Custom tooltip component | Valid. Current native `title` tooltips are serviceable but visually inconsistent. |
| P1 | Copy document contents | Valid for text/markdown/html source. Needs PDF/DOCX/image semantics. |
| P1 | Untitled auto-saved indicator | Valid. Draft persistence exists; visible status does not. |
| P1 | Middle-click close tab | Valid for sidebar document buttons; needs pointer event handling in collapsed/expanded modes. |
| P1 | Image info panel | Valid. Needs source metadata path/size and natural dimensions display. |
| P1 | Image redo stack | Valid. Undo exists in image workflow; redo should be added as a real stack with toolbar/keybind coverage. |
| P1 | Persist PDF thumbnail/outline panel choice | Valid. Needs per-document or global preference decision. |
| P1 | `Alt+Z` word-wrap shortcut | Valid. Command exists; shortcut does not. |
| P1 | Format-on-save setting | Valid but potentially disruptive. Needs opt-in setting and per-language test coverage. |
| P1 | HTML iframe console drawer | Valid. Useful for interactive HTML, but requires postMessage protocol additions and UI design. |

## Rejected / Not Applicable As Written

| Item | Reason |
|---|---|
| Validate malformed hex in `ColorField` | Not applicable to the current component. `ColorField` uses `<input type="color">`, not a free-form hex text field, so the browser prevents malformed hex entry. If a future text hex field is added, validate then. |
| "EmptyState component is already great - don't touch" | Mostly still true. Copy has already been simplified from the earlier dotted extension list; no additional first-run strip was added here because the current empty state already provides the drag/open affordance. |

## Verification Run For This Pass

Focused verification after fixes:

```powershell
pnpm.cmd vitest run src\app\ErrorBoundary.test.tsx src\app\chrome.test.tsx src\state\motion.test.ts src\documents\markdown\MarkdownView.test.tsx src\documents\html\HtmlViewer.test.tsx src\documents\html\htmlInteractive.test.ts --testTimeout=15000
```

Result: 6 test files passed, 36 tests passed.

Full verification after the URL parser correction and document update:

```powershell
pnpm.cmd exec tsc --noEmit
pnpm.cmd vitest run --testTimeout=15000
pnpm.cmd build
```

Results:
- TypeScript: passed.
- Vitest: 47 test files passed, 199 tests passed.
- Production build: passed. Build emitted Rolldown's plugin timing advisory, not a module-resolution or browser-compat warning.
