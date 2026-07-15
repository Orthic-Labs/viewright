# ViewRight Roadmap

Parked, prioritized future work. Not commitments — each item goes through normal design/GTM gates before build. Created 2026-07-15; source context: [PERF-AUDIT-2026-07-15.md](PERF-AUDIT-2026-07-15.md) (fixed items + deferred tail) and the SOL second-opinion audit of the same date.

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

## 2. Performance (deferred from the 2026-07-15 fix pass)

### P1 — high value, needs dedicated design

- **PDF: stream instead of full-buffer load.** `usePdfDocumentLoader.ts` fetches the whole PDF into an ArrayBuffer (+ a Uint8Array copy) before pdf.js sees it — first page waits on the full download and large PDFs hold multiple copies in memory. The `viewright-stream` protocol already serves 206 range responses; pass the URL (or a range transport) to `getDocument` so pdf.js range-loads. Needs real-app dogfood on large/password/linearized PDFs before shipping. *(SOL catch.)*
- **Markdown preview virtualization + parse worker** (audit T4-3). Windowing variable-height blocks with find-highlight + outline scroll-sync intact. Add SOL's refinement: make the parse cache **byte-bounded per document**, not a fixed 8-revision LRU (8 revisions of a multi-MB source retains hundreds of MB).
- **HTML preview asset budgets.** MAX_INLINE caps count (250) but not bytes (each asset ≤ 8 MB Rust-side → ~2 GB theoretical); the parallelized fetch has no concurrency pool and no cancellation on re-render. Add an aggregate byte budget (~64 MB), a small fetch pool (~8), cancellation, and per-session asset caching. *(SOL catch on our own parallelization.)*

### P2 — worthwhile, lower urgency

- **DOCX save encode off the renderer thread** (audit T1-3 / SOL H5): byte-loop + `btoa` freeze the UI on very large saves even though the Rust write is now offloaded. Options: worker-side encode, or binary/streaming IPC for writes (read side already has `binary_stream`).
- **Settings context split** (SOL M2): one context value change reaches every warm hidden viewer; `DocxPane` rebuilds theme CSS on ANY settings change. Split into theme/typography/behavior slices (or selector subscriptions) and keep document zoom local to the active tab.
- **Fabric/image memory ceiling** (SOL H6): editing overlay at natural resolution + full-res export canvas ≈ 200 MB RGBA at the 50 MP cap. Scaled editing overlay (display-resolution canvas, transform-mapped edits) + OffscreenCanvas/worker export with an adaptive pixel budget.
- **Keep-alive tab eviction** (SOL M1): previously-activated hidden tabs stay fully mounted (deliberate, preserves iframe/editor state) — add an idle eviction ("unmount viewers not activated in N minutes, keep the session state"), so 30-tab day-long sessions don't accumulate warm editors/canvases/observers.

### P3 — nits / notes

- Pause the PDF page IntersectionObserver (and canvas retention) while a tab is hidden (SOL M3).
- `path_broker` sync `canonicalize`/metadata before `spawn_blocking` can stall on network/removable/dead paths (SOL M5) — deliberate today (cheap on local disks); revisit if network-drive complaints appear.
- True DOM windowing of PDF page slots (audit T4-5 was done conservatively via `content-visibility`) — only if huge-PDF DOM size still shows up in profiles.

### Fixed 2026-07-15 (SOL round-2 items closed same day)

- PDF search chunk-publish quadratic rescan → per-page scan-once + flatten (`usePdfSearch.ts`).
- Session restore stampede → bounded concurrency of 4 (`useDocumentRuntimeEffects.ts`).
- MDX iframe 1 s height-post churn → dedupe + interval only without ResizeObserver (`mdxRuntimeScript.txt`).
- `watch_files([])` leaving the previous watcher armed → watcher dropped on empty list (`document_io.rs`).

### SOL claims reviewed and rejected (do not re-chase)

- "Restore concurrently defeats lazy loading" as stated — restore was *serialized* before (the actual bug); island prefetch on background open is deliberate (first-activation latency). The valid kernel — unbounded fan-out — is fixed via the concurrency bound.
- Deadlock/lock-order concerns — none found by either audit; the Rust crate has no `.await`-holding-lock pattern.
