> Historical (2026-08-27). Current state: docs/FEATURES.md.

# ViewRight Engineering Findings — Aug 2026

Investigation notes from a working session covering four areas: scoping DevTools to
the preview iframe, the HTML rich-editor UX, HTML edit/render performance, and a path
to PDF editing. Written against `0.1.108` (`cdc1f86e`).

Status: **analysis + recommendations, not yet implemented.**

---

## 1. DevTools / inspector scoping

### Goal
When the user opens the inspector on an HTML preview, it must show **only the preview
iframe**, never the ViewRight shell (sidebar, panes, `<div id="root">`). Today it
exposes the whole window. Codex could not resolve it, and the reason is architectural,
not a bug.

### Root cause
There are **two** HTML previews, both same-document `<iframe srcdoc>` inside the **one**
Tauri WebView, and the scoping problem spans both:

- **Safe** surface — `sandbox="allow-same-origin"`, scriptless
  ([`HtmlViewer.tsx:759`](../src/documents/html/HtmlViewer.tsx), rationale at `:65`). The
  app reads its `contentDocument` directly to power Find etc.
- **Interactive** surface — `sandbox="allow-scripts"`, opaque-origin, editable
  ([`HtmlDocumentView.tsx:52`](../src/documents/html/HtmlDocumentView.tsx)). This is the
  surface users most want to inspect.

Inspection granularity is **per-WebView, not per-frame** on both engines:

- **macOS (WKWebView):** `isInspectable` is decided per-`WKWebView`. `WKInspector` has
  one page-wide element picker and its Elements tree is rooted at the WebView's *main
  frame* (the shell). `showMainResourceForFrame` reveals a frame resource but does not
  restrict picker scope. No public or private API scopes the inspector to a child frame.
- **Windows (WebView2/Chromium):** DevTools inspects the whole `CoreWebView2` — main
  frame plus nested iframes in one tree. Current path is just `window.open_devtools()`
  ([`external.rs:213`](../src-tauri/src/commands/external.rs)).

The current mitigation is more layered than "disables the picker": beyond disabling the
element picker + forcing the Elements tab via injected inspector-frontend JS
([`external.rs`](../src-tauri/src/commands/external.rs)), the app also focus-gates the
native shortcut per surface (`setDevtoolsShortcutScope` in
[`HtmlViewer.tsx`](../src/documents/html/HtmlViewer.tsx) and
[`HtmlDocumentView.tsx`](../src/documents/html/HtmlDocumentView.tsx)), swallows the
chord at the shell (`useGlobalShortcuts`), and suppresses the per-surface context menu.
Together these achieve **entry-point-only-from-the-HTML-preview on both OSes** — a real
partial win. But the point stands: once the panel is *open* in the shared WebView it is
not scoped — Sources / Console (`top`) / Layers still reach the shell — so this is an
entry gate, not a boundary.

### Confirmed against sources
- `isInspectable` is per-`WKWebView`
  ([WebKit blog](https://webkit.org/blog/13936/enabling-the-inspection-of-web-content-in-apps/)).
- WebKit's inspector uses a single **Page target** aggregating all frames. The recent
  **Site Isolation** work adds per-*Frame* inspector targets
  ([Site Isolation docs](https://docs.webkit.org/Deep%20Dive/SiteIsolation.html),
  [inspect-issues #241](https://github.com/inspectdev/inspect-issues/issues/241)) — but
  that is internal inspector plumbing, not a drivable API, and it only isolates
  **cross-origin** frames into separate processes. ViewRight's same-origin `srcdoc`
  iframe shares the process, so it never gets an isolated target.

### The two real fixes

> Superseded: ViewRight keeps the native inspector, for the HTML it opens only and never for the app itself (decision D2, 2026-10-17, bogusyogi/rightkit#771; `src-tauri/src/html_devtools.rs`).

1. **In-app inspector (recommended primary — lower risk).** Drop the native inspector;
   build a DOM/Styles inspector that reads only the same-origin `iframe.contentDocument`
   subtree. Full scope control, keeps the embedded layout, no `unstable` feature, and —
   critically — **no re-architecture of preview integration** (see blast-radius below).
   Cost is reimplementing Elements/Styles/etc.
2. **Separate child WebView for the preview (higher fidelity, heavier).** Render the
   preview in its own WebView, not an iframe. Keep the shell WebView
   `inspectable = false`; set the preview child `inspectable = true`; route F12 /
   Cmd+Option+I to the focused HTML child and open *its* inspector. Its DOM contains only
   the HTML document, so shell selection is impossible; non-HTML pages have no
   inspectable child, so shortcuts no-op. Tauri/Wry supports this via child webviews /
   `add_child`. **This is not a localized swap — see blast-radius.**

### Blast radius of the child-WebView fix (why it is not localized)
The **Safe** surface depends on **same-document** access: it reads
`iframe.contentDocument` directly for Find highlights (CSS Custom Highlight API),
safe-block target resolution, wheel-zoom, link-hover, and selection
([`HtmlViewer.tsx:469-783`](../src/documents/html/HtmlViewer.tsx)). A separate WebView is
**cross-webview, not cross-frame** — that direct-DOM integration breaks and must move to
the `postMessage` bridge (as the Interactive surface already does). So option 2 is a
platform re-architecture of HTML-preview integration, plus the `unstable` feature flag.
That is why option 1 is the recommended primary.

### Codex agreement + refinements
Codex reached the **same root cause and the same fix** (child webview split) — noted as
corroborating context, not an independent verification basis. Adopt its correct addition
and mind the caveats:

- **Adopt:** On **Windows/WebView2 the Inspect *entry point* can be gated per-frame**
  via `ICoreWebView2ContextMenuTarget.IsRequestedForMainFrame` / `FrameUri` — suppress
  "Inspect" unless the context-menu target is inside the iframe. No webview split needed
  on Windows for that gate.
- **Distinction:** that gates the **entry point**, not the **opened panel**. Once
  DevTools is open in a shared WebView, the tree still shows the whole document. macOS
  has no equivalent per-frame gate at all. Only the child-webview split truly scopes the
  *opened inspector* on both OSes.
- **Caveats Codex omitted:** Tauri `add_child` multiwebview is behind the **`unstable`**
  Cargo feature (currently *not* enabled — features are just `["devtools"]`), and
  layered webviews have focus / z-order quirks, more so on Windows. A fully-stable
  variant uses a separate `WebviewWindow` (real second OS window), but that detaches the
  preview from the embedded layout.

### Cross-platform summary
| | macOS (WKWebView) | Windows (WebView2) |
|---|---|---|
| Per-frame inspect API within one webview | none | entry-point gate only (`IsRequestedForMainFrame`) |
| Scope the *opened* panel within one webview | impossible | impossible |
| Child webview → own inspector | works (`inspectable` per view) | works (own `CoreWebView2`) |

---

## 2. HTML rich editor — toward "Gutenberg minus drag-and-drop"

### Assessment
The **engine is rigorous, the interaction model is what feels unfinished.** Canonical
truth is the HTML source string; every edit is an atomic source-patch through
[`htmlMutationEngine.ts`](../src/documents/html/htmlMutationEngine.ts) +
[`htmlOperationPlanner.ts`](../src/documents/html/htmlOperationPlanner.ts), with a
ProseMirror schema mirroring the allowlist ([`htmlPmParse.ts`](../src/documents/html/htmlPmParse.ts)).
That core can support Gutenberg-level UX — the gap is the interaction layer, not a rewrite.

Editing today is a **block-scoped transient editor — one block at a time**. It is *not*
a floating modal overlay: the CE-5 path mounts the transient ProseMirror editor **in
document flow, directly inside the Safe iframe's target element**
([`HtmlSafeBlockEditor.tsx:433`](../src/documents/html/HtmlSafeBlockEditor.tsx),
`:531` — "mount onto the targetElement", no fixed overlay / geometry translation). What
makes it feel unfinished is the *scope and commit model*, not the mounting: you activate
one block, edit it, and hit **Done** to commit (Cancel/Escape discard; focus loss
ignored, [`:1153`](../src/documents/html/HtmlSafeBlockEditor.tsx)). That is editing one
block at a time, not flowing through a document.

The five improvements below are framed against this in-frame implementation — they are
about continuity, insertion, and reorder across blocks, none of which the in-flow mount
provides today.

### Improvements, highest leverage first
1. **Continuous canvas + autosave.** One persistent editor over the whole body; Enter →
   new sibling block; selection flows across blocks; drop the Done/Cancel modal. This
   single change turns "cells" into "a document." Biggest win.
2. **Block inserter.** A `/` slash menu and a "+" between blocks to insert
   paragraph / heading / list / quote / code / divider / table / image. The planner
   already has `insertSibling` / `imageInsert`, but there is **no canvas affordance
   driving them** — so you currently cannot add new content from the page. Most glaring
   functional hole.
3. **Block reorder (the sanctioned "minus drag").** Move-up / move-down buttons and
   `⌥↑/↓`. Gutenberg-without-DnD still reorders.
4. **Markdown input rules + real transforms.** `## `→h2, `- `→list, `> `→quote,
   ` ``` `→code; and "transform to" that reshapes structure (paragraph→list,
   list→quote), not just the current tag rename.
5. **Split the toolbar.** A contextual *block* bar (transform / move / delete) separate
   from the *inline* format bar, instead of one flat horizontal scroll strip with a
   "More" catch-all that buries "Delete block" next to Properties
   ([`HtmlRichEditToolbar.tsx`](../src/documents/html/HtmlRichEditToolbar.tsx)).

### Secondary
- Cross-block multi-select operations (select N paragraphs → make a list; select →
  delete).
- Media depth: figure + caption, alt-text prompt, width control beyond raw attribute.
- List/table **creation** from scratch — today you can only add rows/items to an
  *existing* table/list.

### What is already good — do not rewrite
Source-patch mutation engine, planner-backed applicability (`canRichOp` /
`canStructuralOp`), the PM schema mirroring the allowlist, and sanitization
([`htmlVisualSanitize.ts`](../src/documents/html/htmlVisualSanitize.ts)).

---

## 3. Performance (HTML edit / render)

**Much of the obvious work is already shipped — do not present it as unimplemented.**
Already in place: warm-pane capped to the previous pane, resize disables warming, cold
panes held with `visibility:hidden` to dodge WebView2 srcdoc reloads
([`DocumentRouterTable.tsx:178`](../src/app/DocumentRouterTable.tsx)); 120 ms rebuild
debounce with CSS-only edits hot-applied and no per-keystroke `srcDoc` rebuild; a
memoized parse5-tree cache in sourceMap ([`sourceMap.ts:543`](../src/documents/html/sourceMap.ts));
a recent fix that reduced structural planning from quadratic; and the
`viewright-site://` `<base href>` subresource path (so asset-heavy previews already avoid
inlining). So the remaining wins are narrow:

1. **Memoize `sourceChecksum(source)`.** It has ~12 call sites in
   [`HtmlDocument.tsx`](../src/documents/html/HtmlDocument.tsx) (several inside
   `useCallback`/`useEffect`/handlers, so not every render — but they cluster on each
   edit/commit cycle); if it hashes the whole string each call that is repeated O(n) per
   edit. Cheap, high-frequency win.
2. **Route the mutation engine's *source-side* parse through the existing cache.** The
   commit path validates by parsing both `source` and the new `candidate`
   ([`htmlMutationEngine.ts:510-511`](../src/documents/html/htmlMutationEngine.ts) via
   `parseWithDiagnostics` at `:240`, calling `parse5.parse` directly). The `candidate` is
   a fresh post-edit string and legitimately can't be pre-cached — but the `source` parse
   duplicates the tree sourceMap already holds
   ([`sourceMap.ts:543`](../src/documents/html/sourceMap.ts)). Reuse it on the source side
   so the pre-edit string isn't reparsed. (Smaller than originally implied — the tree
   cache and reduced-quadratic planning already shipped.)
3. **Avoid full srcdoc swaps on structural edits.** A structural commit rebuilds the
   whole iframe (reparse + re-inline + scripts re-run + scroll lost) — the biggest
   large-doc latency source. Extend the existing CSS hot-apply pattern to patch the
   changed node's DOM in the live iframe for single-block commits, falling back to full
   rebuild only on structural-impact edits.
4. **(Already shipped — regression guard only.)** The `viewright-site://` `<base href>`
   path already keeps asset-heavy previews off the 250-asset inline fallback in
   [`htmlInline.ts`](../src/documents/html/htmlInline.ts). No new work; just keep the
   fallback off the hot path when the base-href path regresses.

---

## 4. PDF editing (Setapp ask)

### Current state
ViewRight ships **`pdfjs-dist ^6.2`** ([`package.json:111`](../package.json)) as a pure
renderer — view / search / print / thumbnails / outline
([`src/documents/pdf/`](../src/documents/pdf/)). No pdf-lib, no PDFium. The pdf.js
annotation/editor stack is present but **intentionally unwired**:
`annotationEditorUIManager: null` ([`PdfViewer.tsx:381`](../src/documents/pdf/PdfViewer.tsx)),
`annotationStorage: null` (`:387`), `renderForms: false` (`:399`) — so editing is a
wiring job, not a missing capability.

### Recommended path — easiest + best, reuse first
1. **Wire pdf.js's built-in `AnnotationEditorLayer`.** Set `annotationEditorUIManager`
   (currently `null`, [`PdfViewer.tsx:381`](../src/documents/pdf/PdfViewer.tsx)) and bind
   toolbar buttons to `annotationEditorMode`. Gives FreeText, Ink, Highlight,
   Stamp / image, and **drawn/image signatures** (visual stamps — *not* cryptographic
   PKI signing, which is a separate problem pdf.js does not solve). Budget this as a
   real spike, not a checkbox: `AnnotationEditorLayer` is coupled to the Firefox/pdf.js
   viewer machinery, and Mozilla declined ("not planned") a generic third-party
   embedding API — so integration into a custom viewer takes wiring, even though it is
   far cheaper than adopting a second engine. Covers the
   80% Setapp users mean by "PDF editing": annotate, highlight, sign, add text/images.
   Reuses the installed renderer; zero new engine.
2. **Save via pdf.js `saveDocument()`.** Serializes editor annotations + form values
   back to PDF bytes; write through the existing Tauri file path.
3. **Evaluate `pdf-lib`** (small, MIT, pure-JS) for **page operations** — merge, split,
   reorder, rotate, delete, programmatic form-fill. It is **not currently a dependency**,
   and the PDF architecture says to capability-test structural operations first — so
   scope it as a capability spike, not an assumed add; lazy-load it and do **not** keep a
   parsed pdf-lib document resident during ordinary viewing. Note pdf-lib **cannot edit
   or remove existing page text** — it complements pdf.js, it does not reach the
   deferred content-editing tier in #4. Pairs cleanly with #1 if adopted.
4. **In-place existing-text editing — DECISION (2026-08-27): build it natively, do not
   defer.** Product direction is to genuinely edit the original text baked into a PDF,
   not merely annotate over it. This is content-stream rewriting (find the `Tj`/`TJ`
   text-show operators, replace the string, write back) plus the hard part: embedded
   **font subsets** (retyping a glyph the subset lacks requires subsetting/embedding a
   fallback font) and no reflow.
   - **Engine choice: `lopdf` (pure Rust, MIT), in `src-tauri/`.** Lighter than PDFium
     (no bundled native binary) and license-clean. PDFium (`pdfium-render`, BSD) is the
     escalation path only if lopdf's manual glyph/width work proves too painful. **MuPDF
     is rejected on licensing** (AGPL / paid commercial — a landmine for a paid product).
   - **pdf.js stays** as the render + annotation layer (#1–#2); the native lopdf layer
     only handles edit-and-write-back. They are complementary, not redundant.
   - Sequenced as a **feasibility spike first** (`src-tauri/src/commands/pdf_text_edit.rs`):
     prove one existing-text edit round-trips and measure the font-subset wall before
     scoping the full click-to-edit-text feature (est. ~1–2 weeks, font edge-cases the
     variable).

This stays **view-first** (locked invariant): the pure viewer and annotation layer must
not regress when the native edit path lands.

---

## Suggested sequencing
1. **Inspector:** recommended primary is the **in-app inspector** (lower risk: no
   `unstable`, no preview-integration re-architecture). Ship the Windows-only
   `IsRequestedForMainFrame` entry gate as a quick partial hardening. Treat the
   child-webview split as a later higher-fidelity option, gated on accepting its
   blast radius (Safe-surface same-document access must move to `postMessage`).
2. **PDF:** spike pdf.js `AnnotationEditorLayer` + `saveDocument` wiring (unblock the
   `annotationEditorUIManager: null` at [`PdfViewer.tsx:381`](../src/documents/pdf/PdfViewer.tsx)).
3. **Editor UX:** continuous canvas (#1) then block inserter (#2) — the two changes that
   move it from "cells" to a document.
4. **Performance:** land the checksum memoization + shared parse-tree reuse alongside
   editor work; it directly reduces per-edit cost.
