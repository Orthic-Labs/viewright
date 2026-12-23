# ViewRight Roadmap

Open future work only. Each item goes through the normal design and GTM gates before build. Items are checked against the source as of 2026-12-23; the RightKit paths are where the shared document code now lives. Current app state is in `state.md`. Published builds as of 2026-12-23: macOS 0.1.123, Windows 0.1.48.

---

## 1. BYOK AI (feature track)

Fit: keys in the OS keyring (existing `license.rs` pattern), calls go app → user's provider directly (zero ongoing server cost, HR-Groq BYOK precedent), documents never touch our servers. An **Ollama/local-endpoint option** makes the AI story fully offline — on-brand and hard for cloud-first competitors to copy. Provider-agnostic client: OpenAI-compatible endpoint + Anthropic + Groq + Ollama URL. HR's BYOK key-validation lane is the reference implementation. Selection/document-scoped only — no indexing service, no background daemon (minimum mechanism).

Ranked by differentiation-per-effort:

1. **Semantic find across open tabs** — natural-language "smart find" mode in the existing unified FindBar; model ranks passages across all open docs (PDF page text is already extracted/cached; cross-doc search plumbing exists). The standout differentiator.
2. **Ask-this-document** — selection or whole-doc Q&A with citations that jump via existing find/scroll-to plumbing. Category table stakes.
3. **Selection-scoped writing tools** (md/txt/docx) — rewrite / fix grammar / change tone, always shown as a **diff preview before apply** (CodeMirror + ProseMirror DOCX bridge both support this). The diff-first flow is the trust move.
4. **Markdown-native generation** — messy paste → GFM table; selected prose → mermaid diagram (rendered natively); section → summary block. Cheap, demo-able, targets the actual buyer.
5. **Vision** — image alt-text, extract-text-from-screenshot, scanned-PDF page → markdown/table.

**GTM gate (decide BEFORE build):** pricing lock is "free app, ALL features, paid = lifetime updates." BYOK AI either ships free (costs nothing, sells the app) or becomes the first Pro-gated `update`-tier release per the release contract — that amends the all-features-free lock and is Adrian's call. Re-read `docs/GO-TO-MARKET.md` first.

---

## 2. Performance

### P1 — high value, needs dedicated design

- **PDF: stream on Windows.** On Mac, the default load mode is already custom range (`rightkit/packages/document-workspace/src/documents/pdf/pdfBenchTransport.ts:9-15`). Windows still loads the whole file into a buffer (same lines: `"buffer"` on Windows) until a Windows corpus confirms range loading. Needs real-app dogfood on large, password and linearized PDFs before changing the Windows default.
- **Markdown preview block virtualization** — see §5 for the open item (issue #305).
- **HTML preview asset budget, remaining parts.** The aggregate byte budget (64 MB, `rightkit/packages/html-editor/src/documents/html/htmlInline.ts:12`) and bounded fetch concurrency (8, `htmlInline.ts:14`) have landed. Still open: cancellation of in-flight asset fetches on re-render, and per-session asset caching. Not checked in source beyond these two constants.

### P2 — worthwhile, lower urgency

- **DOCX save encode off the renderer thread** (audit T1-3 / SOL H5): byte-loop and `btoa` froze the UI on very large saves. The only `btoa` found in the DOCX packages is the blank-document builder (`rightkit/packages/docx-editor/src/documents/docx/blankDocx.ts:177`), so the save path needs to be located before this item is worked. Options: worker-side encode, or binary/streaming IPC for writes.
- **Settings context split** (SOL M2): one settings context value (`rightkit/packages/document-core/src/settings/settings.tsx:342, 475`; `useSettings` at `:482`) reaches every mounted consumer. Split into theme/typography/behavior slices or add selector subscriptions, and keep document zoom local to the active tab. Measure first.
- **Fabric/image memory ceiling** (SOL H6): editing overlay at natural resolution plus full-resolution export canvas ≈ 200 MB RGBA at the 50 MP cap. Scaled editing overlay plus OffscreenCanvas or worker export with an adaptive pixel budget. `OffscreenCanvas` was not found in the document-workspace or html-editor packages; the editing overlay was not located.
- **Keep-alive tab eviction, idle time** (SOL M1): a count cap has landed: `LIVE_TAB_LIMIT = 8`, weighted by recency (`rightkit/packages/document-workspace/src/app/tabMountPolicy.ts:27`). Still open: unmount viewers that have not been activated for N minutes, keeping session state, so long sessions do not accumulate warm editors and canvases.

### P3 — nits / notes

- Pause the PDF page IntersectionObserver (and canvas retention) while a tab is hidden (SOL M3). Not confirmed in source; `PdfViewer.tsx` releases page rasters while hidden for view-only panes (`rightkit/packages/document-workspace/src/documents/pdf/PdfViewer.tsx:316`), and editor panes keep layers.
- Sync `canonicalize` before `spawn_blocking` in the path broker can stall on network, removable or dead paths (SOL M5) — deliberate while local disks are the norm; revisit if network-drive complaints appear. The broker source is `rightkit/crates/rightkit-document-workspace/src/tauri_host/path_broker.rs`; the synchronous canonicalize cited in the 2026-07 audit was not found there on 2026-12-23, so locate the current call before acting.
- True DOM windowing of PDF page slots — only if huge-PDF DOM size still shows up in profiles. Slots still use `content-visibility: auto` (`rightkit/packages/document-workspace/src/documents/pdf/PdfViewerBody.tsx:112`).

---

## 3. PDF engine spike — PDFium (parked 2026-08-09)

Question: does a PDFium-backed renderer (`pdfium-render` crate, BSD, ships in Chrome/Edge) beat pdf.js enough on ViewRight's real worst-case PDFs to justify rebuilding the text layer?

- **Order matters:** do the Windows streaming item in §2 FIRST — it is already designed against the existing `viewright-stream` 206-range protocol and may remove the pain that motivates PDFium at all. PDFium is only on the table if streaming + pdf.js still lose on render latency/memory for large documents.
- **Spike shape (1 day, bounded):** render the worst real-world PDFs (large scanned, image-heavy, CJK) through `pdfium-render` behind the existing `PdfViewer` contract; measure first-page latency, full-render throughput, and peak memory vs pdf.js on the same files. No text layer, no search — measurement only.
- **Decision criteria:** adopt only if the measured win is large (≥2× on first-page or memory for the worst cases), because adoption costs: native binary per platform (~5 MB), and reimplementing text selection, find, and the text layer that pdf.js provides for free.
- **Owner gate:** Adrian decides on the spike numbers; no adoption work before that.

---

## 4. Chrome design refresh — open items

1. **Caret-anchored `/` insert menu, source and MDX.** The hybrid Markdown editor already opens the insert menu at the caret on a typed `/` (`rightkit/packages/markdown-editor/src/documents/markdown/MarkdownEditor.tsx:267-268, 619`). The CodeMirror completion for source and MDX was not found under `rightkit/packages/markdown-editor/src` on 2026-12-23; check before work. The hybrid whitespace-mid-line trigger was intentionally not added.
2. **Context menus** — custom HTML (theme control) vs native (OS consistency); currently custom. Undecided. Owner decision.
3. **Spacing/elevation token pass** — the refresh used existing colour tokens only; a deliberate type-scale and elevation scale was not introduced.

---

## 5. Product items not yet built

- **MarkItDown (Microsoft) — non-md → markdown import/export.** Converts PDF, Word, Excel and PowerPoint to clean Markdown. ViewRight angle: "Export/Copy as Markdown" for non-md documents, distinct from the shipped "Copy rendered Markdown" (md → html/text). Not found in source on 2026-12-23.
- **In-app ReviewPage (GTM)** — a dedicated review/testimonial page, fired once after the "aha moment" (first document opened or first save). Brand character, single CTA, no "not now" button. Right-Suite-wide pattern; replicate to ViewRight at launch. Not found in source on 2026-12-23.
- **HTML Interactive → Safe switch is silent.** A double-click on Interactive content switches the view to Safe before the block editor opens (`rightkit/packages/html-editor/src/documents/html/useHtmlSafeBlockEntry.ts:275-287`) with no notice. Owner decision on 2026-10-11: accept the switch, but make it visible to the user. Not yet done.
- **Markdown preview block virtualization (issue #305).** Not built. `MarkdownDocumentBody` renders every semantic block into one `<article>` (`rightkit/packages/markdown-editor/src/documents/markdown/MarkdownDocumentBody.tsx`). Find, outline and scroll-sync read that DOM, so they must move to the block model first. Plan (dated, in git): `git show HEAD:docs/port/305-virtualization-plan.md`.

---

## 6. Owner gates and decisions

- BYOK AI pricing gate (§1).
- PDFium adoption, decided on the spike numbers (§3).
- Context menus, custom or native (§4, item 2).
