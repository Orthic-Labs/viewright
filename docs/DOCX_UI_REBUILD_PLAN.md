# DOCX Editor — UI Rebuild Plan ("build our own chrome on the engine")

> **⚠ SUPERSEDED (2026-06-05).** This PROPOSED plan was not implemented as written. The shipped DOCX
> editor uses the vendor's `renderToolbar` prop (see `src/documents/docx/` + `vendor-upgrade-guard.test.ts`),
> NOT the `showToolbar={false}` + fully-custom-toolbar approach proposed below. Kept for history only —
> do not treat it as the current architecture. Authoritative: `state.md` + the actual `docx/` code.

Status: PROPOSED — for Codex validation before implementation.
Date: 2026-05-23 · Repo: `github.com/adrdsouza/viewright` · Fork: `vendor/docx-editor` (`@eigenpal/*`, Apache-2.0)

> Every architectural claim below cites `file:line` in the vendored fork so it can be independently verified. If a claim is wrong, the plan is wrong — check them.

---

## 0. What went wrong (the detour this plan corrects)

We agreed to **fork the engine and build our own UI on it** ("build the UI for the engine… a lightweight, simpler system… absorb it into our tool"). Instead I **forked eigenpal's entire React UI package and re-themed it in place** — search-and-replacing ~120 hardcoded colors across ~25 files. That is why the color issues are endless: I am patching a large foreign UI where **chrome colors and Word/Office content colors are interleaved in the same files** (e.g. `TableStyleGallery.tsx` holds the Word theme palette `#4472C4/#ED7D31/#70AD47…` that must NOT change, next to chrome grays that must). Every sweep risks breaking WYSIWYG fidelity, and I kept finding more.

The fix is not "patch harder." It is to **stop rendering eigenpal's chrome and render our own**, which the engine supports directly (proven below). The always-visible chrome (the toolbar) becomes 100% ours and natively themed; eigenpal's hardcoded colors stop mattering for it.

---

## 1. Decision (one line)

Mount eigenpal's editing **canvas with its toolbar disabled** (`<DocxEditor showToolbar={false}>`) and drive it from **our own themed toolbar** via the public ref + core command exports. Keep eigenpal's engine, rendering, parsing, and serialization untouched.

---

## 2. Evidence the engine supports this (Codex: verify each)

| Claim | Evidence (path : line) |
|---|---|
| `core` is the bare engine; the React package is just an adapter | `packages/core/package.json:5` "Framework-agnostic core for DOCX parsing, editing, and rendering"; `packages/react/package.json:4` "React DOCX editor adapter for …-core" |
| The editing canvas renders **from `core`** (layout-painter), not from React | `packages/core/package.json` exports `./layout-painter` (:116), `./layout-painter/renderPage` (:261), `./layout-bridge` (:121), `./layout-engine` (:111) |
| The full editing engine (schema, commands, conversion, click→pos) is public from `core` | exports `./prosemirror` (:30), `./prosemirror/commands` (:45), `./prosemirror/schema` (:306), `./prosemirror/conversion` (:40), `./docx/parser` (:226), `./docx/serializer` (:101), `./managers/AutoSaveManager` (:266) |
| **The toolbar can be turned off via a prop** | `packages/react/src/components/DocxEditor.tsx:130` `/** Whether to show toolbar (default: true) */ showToolbar?: boolean;` (destructured default `showToolbar = true` at :460) |
| The canvas is a discrete component (not welded to the toolbar) | `packages/react/src/components/DocxEditor/PagedEditor.tsx:236` `forwardRef<PagedEditorRef, PagedEditorProps>(function PagedEditor…)`; exported `:816` |
| We can drive the live selection from outside | `PagedEditor.tsx:191` `getView(): EditorView`, `:189` `getState()`, `:199` `dispatch(tr)`, `:201/203` `undo()/redo()`, `:205` `setSelection()` — reached via `DocxEditorRef.getEditorRef()` (`DocxEditor.tsx:274`) |
| The formatting commands are public from `core` | `packages/core/src/prosemirror/commands/formatting.ts:54-59` `toggleBold/Italic/Underline/Strike/Superscript/Subscript: Command`; `:62` `setTextColor`, `:72` `setFontSize`, `:77` `setFontFamily`, `:67` `setHighlight`, `:87` `insertHyperlink`; index re-exports `insertPageBreak` (:118), `generateTOC` (:125), `splitActiveTableCell` (:140) |
| High-level ops are on the public ref | `DocxEditor.tsx:276` `save()`, `:278` `setZoom`, `:308` `openPrintPreview`, `:310` `print`, `:312/314` `loadDocument(Buffer)`, `:390` `onContentChange`, `:392` `onSelectionChange`, `:380` `getSelectionInfo` |
| The toolbar already exists as a standalone export (reference, not used) | `packages/react/src/ui.ts` exports `Toolbar`, `ToolbarButton/Group/Separator`, `EditorToolbar` — confirms toolbar ≠ canvas |

A ProseMirror `Command` runs as `cmd(view.state, view.dispatch, view)`. So "bold the selection" is literally:
```ts
import { toggleBold } from "@eigenpal/docx-editor-core/prosemirror/commands/formatting";
const view = editorRef.current!.getEditorRef()!.getView()!;
toggleBold(view.state, view.dispatch, view);
```

---

## 3. Architecture (three layers)

```
┌── OUR CODE (ViewRight, themed with ViewRight tokens natively) ────────────┐
│  ViewRightDocxToolbar — bold/italic/u, font, size, color, align, lists,    │
│                       headings, insert(table/image/link), undo/redo,       │
│                       zoom, save, print  → drives the canvas via the ref   │
│  (later) ViewRightDialogs — our insert-table / link / image dialogs        │
└───────────────────────────────────────────────────────────────────────────┘
            │ getEditorRef().getView()  +  core commands
┌── EIGENPAL CANVAS (unchanged engine, toolbar OFF) ────────────────────────┐
│  <DocxEditor showToolbar={false} ref={editorRef}>                          │
│   → PagedEditor (visible pages) + HiddenProseMirror + selection/pointer    │
│     + tables + comments + track-changes + images + headers/footers         │
└───────────────────────────────────────────────────────────────────────────┘
            │ layout-painter / docx parser+serializer / prosemirror
┌── ENGINE (@eigenpal/docx-editor-core, never touched) ─────────────────────┐
│  parse → Document model → PM doc → layout-painter pages → serialize        │
└───────────────────────────────────────────────────────────────────────────┘
```

Our chrome only ever emits ViewRight theme tokens. The Word/Office content palette stays in the engine where it belongs. **The class of bug we keep hitting cannot occur in code we write.**

---

## 4. Toolbar command map (action → exact call)

Our `ViewRightDocxToolbar` takes `editorRef: RefObject<DocxEditorRef>` and renders themed controls. Each control resolves the view once and runs a core command or a ref method:

| Control | Call |
|---|---|
| Bold / Italic / Underline / Strike | `toggleBold/Italic/Underline/Strike(view.state, view.dispatch, view)` |
| Font family / size | `setFontFamily(name)` / `setFontSize(n)` → run against view |
| Text color / highlight | `setTextColor({rgb})` / `setHighlight(color)` |
| Headings / paragraph style | core `setParagraphStyle`-equivalent (`prosemirror/commands/paragraph`) or `DocxEditorRef.setParagraphStyle` |
| Align / lists / indent | core `prosemirror/commands` (align, list) against view |
| Insert table / image / link / page break | core commands (`insertHyperlink`, `insertPageBreak`, table cmds); table/image insert may open **our** dialog (Phase 2) or a minimal prompt (Phase 1) |
| Undo / Redo | `editorRef.getEditorRef().undo()/redo()` |
| Zoom / Save / Print | `editorRef.setZoom()` / `save()` / `print()` / `openPrintPreview()` |
| Active-button state | subscribe `editorRef.onSelectionChange(sel => …)` (`DocxEditor.tsx:392`) and/or read `getEditorRef().getState()` marks |

---

## 5. What stays eigenpal (and how it's handled)

`showToolbar={false}` removes the **always-visible toolbar** — the bulk of the color problem (`Toolbar.tsx`, `FontSizePicker`, `AlignmentButtons`, all `Table*` pickers, `EditingModeDropdown`). It does **not** remove on-demand chrome:

- Dialogs (insert table/image, hyperlink, page setup, image properties, footnote)
- Right-click context menus
- Comments sidebar (CommentCard / ReplyThread …)
- Title bar, rulers

**Phase 1 disposition:** leave these as eigenpal components, themed via the existing CSS-variable injection (`DocxPane`/`eigenpalTheme.ts`) which already covers them, guarded by `eigenpalTheme.test.ts`. They are on-demand and far fewer surfaces than rebuilding everything. The toolbar — the part you actually look at constantly — is ours.

**Phase 2 (optional, later):** progressively replace each on-demand surface with our own component driven by the same ref + core commands, retiring eigenpal chrome entirely. Incremental, no big-bang.

---

## 6. Disposition of the current color-patch work

- The **toolbar** color edits (`Toolbar.tsx`, pickers) become **moot** once `showToolbar={false}` — that chrome no longer renders. They can be reverted or left as dead code in the fork (harmless).
- The **dialog / sidebar / context-menu / title-bar** color edits **remain useful** (those surfaces still render in Phase 1) and stay guarded by `eigenpalTheme.test.ts`.
- Net: we stop chasing toolbar colors entirely; the remaining themed surfaces are a bounded, test-guarded set, not an open-ended sweep.

---

## 7. Build steps (Phase 1)

1. `ViewRightDocxToolbar.tsx` (ViewRight) — themed toolbar component; props `{ editorRef }`; controls per §4. Pure ViewRight theme tokens.
2. `DocxPane.tsx` — render `<ViewRightDocxToolbar editorRef={ref}/>` above `<DocxEditor showToolbar={false} ref={ref} …/>`.
3. Wire active-state via `onSelectionChange`; debounce re-render.
4. Keep `eigenpalTheme.ts` var injection for the remaining on-demand eigenpal chrome.
5. Verify checklist (§9). Rebuild installer.

---

## 8. Why this is better than continuing to patch

| | Patch fork chrome (current detour) | Our toolbar on the engine (this plan) |
|---|---|---|
| Toolbar theming | ~120 literals, whack-a-mole, content-color risk | none — we wrote it, tokens only |
| WYSIWYG content colors | at risk every sweep | untouched (in engine) |
| Ownership of visible chrome | foreign, patched | ours |
| Remaining eigenpal chrome | all of it | only on-demand dialogs/sidebar (Phase 1), themed+tested |
| Upstream re-pull | re-patch everything | re-pull engine freely; our toolbar unaffected |

---

## 9. Risks / open checkpoints (Codex: scrutinize these)

1. **Does `showToolbar={false}` also suppress the ruler row + title bar, or only the format toolbar?** The ruler lives in `DocxEditorShell.tsx` (`HorizontalRuler` :189), possibly gated by `readonly`, not `showToolbar`. If rulers/title bar still render, we either pass additional props, render `readonly` selectively, or accept+theme them. **Verify in `DocxEditor.tsx` render where `showToolbar` gates children.**
2. **Selection-state granularity.** `onSelectionChange` gives `SelectionState`; confirm it carries the active marks/format we need for button highlighting, else read `getEditorRef().getState()` and compute from `schema.marks`.
3. **Command parity.** Confirm every toolbar action maps to a public core command or ref method (align, lists, indent, clear-format). Anything missing would need a small command in our code using `view`/`schema` — still our code, no fork edit.
4. **Insert dialogs in Phase 1.** Table/image/link insertion may still invoke eigenpal dialogs (themed) or a minimal inline control until Phase 2. Decide acceptable Phase-1 UX.
5. **`PagedEditor` direct mount is NOT proposed** (it's an internal component, not a public subpath). We use the public `<DocxEditor showToolbar={false}>` instead — stable API. Flagged so no one "optimizes" into the private path.
6. **License.** Fork is Apache-2.0; retain LICENSE/NOTICE on vendoring. Current repo state intentionally tracks `vendor/docx-editor/` for reproducible builds; do not add nested `.git`, `.github`, or `node_modules`.

---

## 10. Verification (before "done")

- `ViewRightDocxToolbar` drives bold/italic/font/size/color/align/lists/heading/undo/redo/zoom/save/print on a real `.docx` (manual + a vitest that asserts a command reaches the view via a mocked ref).
- No viewright-authored chrome contains a hardcoded hex/gray (lint/test).
- Remaining eigenpal on-demand chrome passes `eigenpalTheme.test.ts` var coverage.
- App build (`tsc && vite build`) + `tauri build` green; open installer, theme-switch, confirm toolbar follows theme and the page renders a real docx.
