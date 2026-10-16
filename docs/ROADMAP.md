# ViewRight Roadmap

Parked, prioritized future work. Not commitments — each item goes through normal design/GTM gates before build. Created 2026-07-15; source context: [PERF-AUDIT-2026-07-15.md](PERF-AUDIT-2026-07-15.md) (fixed items + deferred tail) and the SOL second-opinion audit of the same date. Updated 2026-08-09: added §3 (PDF engine spike), §4 (chrome design refresh), the markdown projection cache under P2, and the tooling-defects note, from the 2026-08-09 performance/diagnostics session.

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

- **Markdown: cache the projected ProseMirror doc per core revision** (2026-08-09 session). `markdownToPmDoc` re-parses the whole document on every editor (re)mount — external-change reloads and tab close/reopen pay the full parse (~300 ms on a large doc). The preview/source-toggle remount itself was fixed 2026-08-09 (`chromeHidden` on `MarkdownWorkspacePanel`); this cache makes the remaining remount paths near-free. Keyed by `(documentId, revision)`, single-entry per document is enough.
- **DOCX save encode off the renderer thread** (audit T1-3 / SOL H5): byte-loop + `btoa` freeze the UI on very large saves even though the Rust write is now offloaded. Options: worker-side encode, or binary/streaming IPC for writes (read side already has `binary_stream`).
- **Settings context split** (SOL M2): one context value change reaches every warm hidden viewer; `DocxPane` rebuilds theme CSS on ANY settings change. Split into theme/typography/behavior slices (or selector subscriptions) and keep document zoom local to the active tab.
- **Fabric/image memory ceiling** (SOL H6): editing overlay at natural resolution + full-res export canvas ≈ 200 MB RGBA at the 50 MP cap. Scaled editing overlay (display-resolution canvas, transform-mapped edits) + OffscreenCanvas/worker export with an adaptive pixel budget.
- **Keep-alive tab eviction** (SOL M1): previously-activated hidden tabs stay fully mounted (deliberate, preserves iframe/editor state) — add an idle eviction ("unmount viewers not activated in N minutes, keep the session state"), so 30-tab day-long sessions don't accumulate warm editors/canvases/observers.

### P3 — nits / notes

- Pause the PDF page IntersectionObserver (and canvas retention) while a tab is hidden (SOL M3).
- `path_broker` sync `canonicalize`/metadata before `spawn_blocking` can stall on network/removable/dead paths (SOL M5) — deliberate today (cheap on local disks); revisit if network-drive complaints appear.
- True DOM windowing of PDF page slots (audit T4-5 was done conservatively via `content-visibility`) — only if huge-PDF DOM size still shows up in profiles.

### Deferred performance tail — status 2026-10-17

Source: `docs/audit/AUDIT-FINDINGS-DISPOSITION-2026-07-16.md` L-14, M-10, and M-16. Checked against
the working tree and `git log 4ca5380d..HEAD`. Verdicts: **Done** = fixed; **Partial** = some of the
item landed; **Deferred** = unchanged; **Obsolete** = the premise no longer holds. Items marked
"not traced" keep their original status until an owner confirms them.

| Item | Verdict | Evidence (file:line) | Next step / owner |
| --- | --- | --- | --- |
| PDF full-buffer load (M-10, P1 stream) | Obsolete premise; dogfood pending | `usePdfDocumentLoader.ts:161` passes `url` to `preparePdfLoading`; no `arrayBuffer()` in that loader; `binary_stream.rs:11` says PDFs are range-loaded; range transport set at `pdfBenchTransport.ts:239-257`; landed in `26bb17d3`. The default-mode branch of `preparePdfLoading` was not traced. | Confirm default mode range-loads on large, password, and linearized PDFs in dogfood, then close P1 item. Owner: PDF. |
| Settings-context breadth (L-14, P2 M2) | Partial (write path only) | One `SettingsContext` value with `useMemo` at `settings.tsx:354, 481-482`; no selector or slice hooks found in `src/`. Mirror write debounced at `settings.tsx:365` (`T2-2`). | Still deferred: split context or add selectors. Measure first. Owner: Settings. |
| Hidden PDF canvas retention (L-14, P3) | Partial | `PdfViewer.tsx:245` releases page rasters while hidden for pure-view panes; editor panes keep layers by design. An IntersectionObserver pause for hidden tabs was not confirmed. | Still deferred for editor panes. Confirm the observer pause, then decide. Owner: PDF. |
| Sync network-path canonicalization (L-14, P3 M5) | Deferred | Sync `std::fs::canonicalize` at `path_broker.rs:99` (macOS revoke branch). The caller's `spawn_blocking` wrapping was not traced. | Still deferred. Revisit only on network-drive reports, per roadmap. Owner: Rust shell. |
| True PDF slot DOM windowing (L-14, P3) | Deferred | `PdfViewerBody.tsx:90-110` keeps every slot mounted and uses `content-visibility` (T4-5, conservative). | Still deferred. Build only if profiles show huge-PDF DOM cost. Owner: PDF. |
| Keep-alive tab eviction (M-16, P2 M1) | Deferred, not re-verified | Not checked in this pass. | Keep as roadmap P2. |
| Markdown preview virtualization (M-13, P1) | Deferred, not re-verified | Not checked in this pass. | Keep as roadmap P1. |

### Fixed 2026-07-15 (SOL round-2 items closed same day)

- PDF search chunk-publish quadratic rescan → per-page scan-once + flatten (`usePdfSearch.ts`).
- Session restore stampede → bounded concurrency of 4 (`useDocumentRuntimeEffects.ts`).
- MDX iframe 1 s height-post churn → dedupe + interval only without ResizeObserver (`mdxRuntimeScript.txt`).
- `watch_files([])` leaving the previous watcher armed → watcher dropped on empty list (`document_io.rs`).

### SOL claims reviewed and rejected (do not re-chase)

- "Restore concurrently defeats lazy loading" as stated — restore was *serialized* before (the actual bug); island prefetch on background open is deliberate (first-activation latency). The valid kernel — unbounded fan-out — is fixed via the concurrency bound.
- Deadlock/lock-order concerns — none found by either audit; the Rust crate has no `.await`-holding-lock pattern.

---

## 3. PDF engine spike — PDFium (parked 2026-08-09)

Question: does a PDFium-backed renderer (`pdfium-render` crate, BSD, ships in Chrome/Edge) beat pdf.js enough on ViewRight's real worst-case PDFs to justify rebuilding the text layer?

- **Order matters:** do P1 "stream instead of full-buffer load" FIRST — it is already designed against the existing `viewright-stream` 206-range protocol and may remove the pain that motivates PDFium at all. PDFium is only on the table if streaming + pdf.js still lose on render latency/memory for large documents.
- **Spike shape (1 day, bounded):** render the worst real-world PDFs (large scanned, image-heavy, CJK) through `pdfium-render` behind the existing `PdfViewer` contract; measure first-page latency, full-render throughput, and peak memory vs pdf.js on the same files. No text layer, no search — measurement only.
- **Decision criteria:** adopt only if the measured win is large (≥2× on first-page or memory for the worst cases), because adoption costs: native binary per platform (~5 MB), and reimplementing text selection, find, and the text layer that pdf.js provides for free.
- **Owner gate:** Adrian decides on the spike numbers; no adoption work before that.

---

## 4. Chrome 2.0 design refresh

**Landed 2026-08-09:** Inter chrome default (mono demoted to an accent role), Phosphor icon vocabulary across app + viewer + markdown chrome, and the Markdown floating ToolDock (vertical icon rail + anchored inspector card) replacing the docked 44px band and 320px sidebar. Decisions recorded in `PRODUCT.md`.

Also landed: a shared restored 96rem reading width for the Markdown hybrid editor, with protected-block overflow contained, and the inspector card as a translucent layer with Escape-to-close.

Three traps found the hard way on 2026-08-09 — read before touching any of this:

- **Chrome font**: the CSS token in `src/styles/index.css` is only the **fallback**. The live value is `settings.fontFamily` → `--app-font`, written onto `<html>` at runtime (`src/settings/settings.tsx`), with a one-shot migration flag per default change (`appFontDefaultMigrated`, then `appFontInterMigrated`). Changing the CSS alone has no runtime effect *and the whole test suite still passes*.
- **Never import Phosphor icons from the barrel** (`@phosphor-icons/react`). It re-exports ~3,000 separate module files, so Vite/vitest resolve the whole graph per importing module: `App.test.tsx` import time went 1.8s → 38–157s, which surfaced as randomly timing-out "flaky" tests rather than an obvious perf bug. Production output was fine (tree-shaken), so the build gave no signal. Use `@phosphor-icons/react/dist/icons/<Name>`; type-only barrel imports are fine (erased). Pinned by `src/iconImports.test.ts`.
- **Reading width is shared.** `.vr-pm-markdown-doc { max-width: 96rem; }` is the shared cap; protected blocks use `max-width: 100%` plus local `overflow-x: auto`.

Still open:

1. **Caret-anchored `/` insert menu** for md/mdx (shipped: hybrid editor menu with filter/Enter/Esc; source/MDX via CodeMirror completion `slashInsertCompletionSource`; hybrid whitespace-mid-line trigger intentionally not added) — the insert surface is the one tool that belongs at the cursor rather than in a panel (Notion/Craft/Linear pattern). Templates and the grouped menu already exist in `src/documents/markdown/insert/`; only the trigger and positioning are missing.
2. **Context menus** — custom HTML (theme control) vs native (OS consistency); currently custom. Undecided.
3. **Spacing/elevation token pass** — the refresh used existing colour tokens only; a deliberate type-scale and elevation scale was not introduced.

## 5. Repo / test-infrastructure debt

Nothing in this section is user-facing. These do not ship, do not run on a user's machine, and cannot affect the installed app — they degrade confidence in the verification gate, which is a release-process problem, not a product defect. User-visible bugs belong in §6.

- **`AppRoot.test.tsx` and `App.test.tsx` are intermittently flaky in full-suite runs.** Symptoms: `AppRoot` reads an empty acceptance receipt; `App.test.tsx` fails one or two random cases with `Unable to find an element by: [data-testid=...]`. Both pass in isolation (54/54) and on immediate full re-runs, and a *different* case fails each time, so this is cross-test state leakage/timing. Independently reproduced on a clean stashed tree, so it predates the 2026-08-09 work. Worth isolating the shared `localStorage`/settings state between suites. **Cost of leaving it:** every full-gate run needs a confirming re-run before "green" means anything.
- **Do not reflexively write that signature off as flake.** During the 2026-08-09 refresh the identical symptom was produced by a *real* defect — the Phosphor barrel import (§4) — which the build could not detect. Triage rule: check suite import time first. Healthy `App.test.tsx` import is ~1.5–2s; 30s+ means a genuine module-graph problem, not flake.

## 6. User-facing defects

Fixed 2026-08-09: bottom-bar text overlap at narrow widths (`DocActionBar.tsx`). The 3-track grid let the centre reading-stats spill out of their track and paint over "unsaved"/the autosave switch at roughly ≤700px of bar width, reachable by snapping the window to half a 1920 screen. Each group now clips, and the decorative stats shed progressively via **container** queries (the bar's width depends on the sidebar's collapsed state, so a viewport breakpoint would have been wrong). Window `minWidth`/`minHeight` also raised 360×420 → 640×480 on Windows (the macOS config keeps 360×420, `src-tauri/tauri.macos.conf.json:11-12`): a phone-sized floor on a desktop document app, though note the minimum was never the real fix here since the bug appeared far above it.

None recorded in this file; current defects are tracked in `PENDING.md` and `state.md`.

---

## Tooling defects (not roadmap, do not lose)

- `pnpm qa:browser` (scripts/qa-browser.sh) fails on the primary Windows machine: the hidden PowerShell `Start-Process` spawn returns a PID but Vite never starts and neither log file is created (observed 2026-08-09). `scripts/qa-browser-functional.mjs` works and is the current QA path; the interactive hidden-server lane needs its launcher debugged.
