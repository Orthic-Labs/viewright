# ViewRight Format Architecture Pack

**Date:** 2026-08-19  
**Basis:** current connected GitHub `main` for `bogusyogi/viewright`, plus the final HTML/Markdown decisions from this review.  
**Purpose:** architecture handoff and adversarial review pack for Fable.  
**Priority:** correctness/data safety is a hard floor; **within that floor, resident resource usage is the primary optimization objective**, followed by input latency, cold-start/first-open cost, and warm-switch smoothness.

> This pack can only see the connected GitHub `main`. Unpushed local changes are not represented.

---

## Reading order

1. `01-PERFORMANCE-AND-RESOURCE-CONTRACT.md`  
   Cross-format non-negotiables. Every other document is subordinate to this contract.

2. `02-RICH-EDITING-SHARED-CONTRACT.md`  
   What HTML/Markdown share and, more importantly, what they do not.

3. `03-MARKDOWN-FINAL-SHAPE.md`

4. `04-HTML-FINAL-SHAPE.md`

5. `05-DOCX-FINAL-SHAPE.md`

6. `06-TXT-FINAL-SHAPE.md`

7. `07-IMAGE-FINAL-SHAPE.md`

8. `08-PDF-FINAL-SHAPE-AND-EDITING-PATH.md`

9. `97-REVISION-NOTES.md`  
   Changes incorporated after adversarial review.

10. `98-EVIDENCE-MAP.md`  
   Repo/current-source evidence map and external primary references.

11. `99-FABLE-REVIEW-BRIEF.md`  
   Adversarial review questions and failure modes.

---

# One architecture, format-specific engines

The pack intentionally does **not** create a universal document engine.

```text
                         VIEWRIGHT APP
                             │
              ┌──────────────┼──────────────┐
              │ shared app/UX primitives   │
              │ toolbar / find / file I/O  │
              │ tab lifecycle / drafts     │
              └──────────────┼──────────────┘
                             │
      ┌──────────────┬───────┼────────┬──────────────┐
      │              │       │        │              │
      ▼              ▼       ▼        ▼              ▼
    TXT/CM       Markdown    HTML    DOCX           Image
                             │        │              │
                    source engines    │       edit recipe/canvas
                                      │
                                  EigenPal
                                  OOXML engine

                             PDF
                              │
                       pdf.js viewer/editor
                              │
                 PDFium only if a proven gap remains
```

The formats share **interaction and shell mechanisms** where the semantics are genuinely the same. They do not share parsers, canonical models or mutation engines merely for symmetry.

---

# Current repo strengths to preserve

The current codebase already has unusually strong performance instincts:

- format viewers are `React.lazy()` in `src/documents/DocumentRouter.tsx`;
- Rollup/Vite isolates large format-specific dependencies into format chunks;
- only the immediately previous pane is paint-warm;
- CodeMirror is constructed once and reconfigured with compartments rather than recreated on ordinary settings changes;
- CodeMirror destroys its `EditorView` on unmount;
- PDF pages and thumbnails are viewport/window virtualized;
- PDF off-screen canvases are destroyed except for a bounded set of expensive-to-rerender pages;
- image text/crop tooling is nested-lazy, so Fabric and `react-image-crop` are not paid for merely by opening an image;
- image edits are stored as a compact recipe rather than full bitmap snapshots;
- the binary stream protocol already supports byte-range reads.

These are architectural invariants, not implementation trivia.

---

# Highest-value changes identified by this review

## P0 — resource/correctness foundation

1. **Observability first.**  
   Add deterministic runtime counters and a repeatable resource benchmark harness before claiming any optimization is a win. Track live editor/worker/canvas instances, peak/steady memory where available, and first-use latency.

2. **PDF range loading is a P0 experiment, not a presumed win.**  
   `viewright-stream://` already supports `Range`/`206`, but custom-protocol behavior differs across WKWebView and WebView2. Benchmark current full-fetch vs URL/range loading on both platforms and ship only the measured winner.

3. **TXT: isolate plain CodeMirror from Markdown/HTML source enhancements.**  
   A `.txt` file should not load Markdown analysis, smart-paste assets, or HTML/Markdown/JS language machinery merely because those features share `TxtEditor`.

4. **Image: externalize `NativeImageEdit` + recipe history.**  
   This is the first cheap way to make a protected/dirty heavyweight format evictable. It directly attacks the current unbounded protected-pane growth.

5. **Make tab mount policy format/resource-aware only after state can be evicted safely.**  
   Clean heavyweight panes should shell sooner, and protected heavy panes should become evictable where their edit state has an external owner.

6. **Preserve lazy format isolation with a full module-graph ownership guard.**  
   Guard both `node_modules` and first-party `src/` imports. Checking only `format-*` chunk edges is insufficient.

7. **Markdown browser QA lifecycle fix** before using browser QA as an acceptance gate for the rest of rich editing.

8. **HTML rich-edit fidelity**: narrow PM changes back to canonical HTML source rather than replacing an entire inner fragment when a smaller source surgery is provable.

## P1 — editing UX after the resource baseline

9. **Shared toolbar convergence / Markdown polish / HTML double-click rich-edit shell.**  
   These are valuable, but they come after the resource and correctness foundation.

## Later / requirement-gated

10. **DOCX hibernation:** measure dirty DOCX residency first. Add checkpoint hibernation only if it is materially needed.

11. **PDF annotation/form editing:** evaluate PDF.js first for editor-layer operations that `annotationStorage` + `saveDocument()` can persist.

12. **PDF content/object editing:** do not assume PDF.js can do this. Introduce PDFium only for a demonstrated required capability gap, preferably behind a lazy edit-only/native boundary.

## Current implementation status — remote `24665234`

The following review items are closed in source and tests; their remaining gates stay explicit.

| Item | Closing evidence | Remaining gap | Measurement gate / next allowed action |
|---|---|---|---|
| Image dirty-state ownership | `51bc6bc0`; lossless snapshot retention and explicit tab-close cleanup in `1d84e7f5` | Fabric/decoded-image residency still needs measurement | Shared A–E resource scenarios; then tune only if residency is material |
| HTML final rich-edit shape | Phase A `0a3affd9`; properties/applicability/fidelity/browser completion `24665234` | Installed native acceptance remains part of final cross-format QA | Run installed native editing/visual checks with final format matrix |
| Markdown lifecycle proof | genuine React `StrictMode` replay/final-unmount proof in `cf04702b`; lifecycle fix `6db211a5` | Browser/native acceptance remains separate | Run lifecycle plus browser/native gates before broad rich-edit signoff |
| First-party format isolation | graph guard `0435231e` covers first-party runtimes and image first-open editing engines | No further guard expansion without a reachability regression | `pnpm verify:format-graph`; investigate only a failing boundary |
| PDF loading | range-capable transport exists; current loader still full-fetches | URL/range transport experiment is unresolved | Compare full-fetch vs range on WKWebView and WebView2; ship only measured winner |

Status rows record implementation evidence, not architectural approval for future engines or abstractions.


# Global stop rule

Do not add an abstraction, dependency, persistent editor, cache, worker, native engine or background pane because it “may be useful later.”

Add it only when:

```text
required behavior
    +
measured bottleneck or correctness gap
    +
cheapest sufficient mechanism
    +
bounded lifetime
    +
clear cleanup owner
```

are all known.

That is the governing rule for this entire pack.
