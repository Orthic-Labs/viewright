# ViewRight Format Architecture Pack

**Date:** 2026-08-21
**Baseline:** `eb11e3a596408965a8f86681980f78e4e0c5fd2f`
**Implementation closure:** `86ff097b92192b33d346df66473532ad3dbe6746`
**Latest verified implementation:** `bc484ed3e393e7e9483a2c0cfdc1bb4bc0ea60e8`
**Native evidence ledger:** [`13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`](13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md)
**Purpose:** architecture handoff and adversarial review pack for Fable.  
**Priority:** correctness/data safety is a hard floor; **within that floor, resident resource usage is the primary optimization objective**, followed by input latency, cold-start/first-open cost, and warm-switch smoothness.

> `10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md` is master status and execution authority. `09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md` is the detailed Markdown/HTML acceptance specification. Documents `01`–`08` retain architecture/design rationale only; their historical status claims do not override `10`.

---

## Reading order

1. `10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md`
   Cross-format status, priorities, execution order, and definition of done.

2. `09-RICH-EDITING-PRODUCT-ACCEPTANCE-YARDSTICK.md`
   Detailed Markdown/HTML interaction acceptance for gaps referenced by `10`.

3. `01-PERFORMANCE-AND-RESOURCE-CONTRACT.md`
   Cross-format non-negotiables. Every other document is subordinate to this contract.

4. `02-RICH-EDITING-SHARED-CONTRACT.md`
   What HTML/Markdown share and, more importantly, what they do not.

5. `03-MARKDOWN-FINAL-SHAPE.md`

6. `04-HTML-FINAL-SHAPE.md`

7. `05-DOCX-FINAL-SHAPE.md`

8. `06-TXT-FINAL-SHAPE.md`

9. `07-IMAGE-FINAL-SHAPE.md`

10. `08-PDF-FINAL-SHAPE-AND-EDITING-PATH.md`

11. `11-MDX-FINAL-SHAPE.md`
   MDX canonical source, opaque sandbox, iframe resource ownership, & acceptance gates.

12. `12-WEB-LIVE-PREVIEW-FINAL-SHAPE.md`
   Session-only URL preview security, iframe lifetime, reload semantics, & inactive-runtime gate.

13. `97-REVISION-NOTES.md`
   Changes incorporated after adversarial review.

14. `13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`
   Installed/native receipts, open platform gates, and exact evidence scope.

15. `98-EVIDENCE-MAP.md`
   Repo/current-source evidence map and external primary references.

16. `99-FABLE-REVIEW-BRIEF.md`
   Adversarial review questions and failure modes.

Items `01`–`08` in this reading order are architecture/design rationale only. Their embedded
status prose is historical and cannot supersede `10`; use `13` for installed/native evidence.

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

# Historical baseline findings and rationale

The following list records the review’s baseline priorities. It is historical rationale, not a
current status table; use `10` for current disposition and [`13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`](13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md)
for installed/native proof.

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

## Current implementation status — latest verified `main` `bc484ed3`

Baseline was `eb11e3a596408965a8f86681980f78e4e0c5fd2f`; implementation closure was
`86ff097b92192b33d346df66473532ad3dbe6746`. This summary mirrors `10`; update detailed status
there first. Native receipts belong in [`13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`](13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md).

| Area | Status | Main gap |
|---|---|---|
| Shared lazy-loading/module isolation | **PASS** | Preserve guards; no broad rewrite. |
| Shared resource census/mount policy | **PASS** | MDX/Web iframe accounting, intrinsic costing, & CodeMirror ownership are closed. |
| Shared toolbar primitives | **PASS** | Preserve current interaction hardening. |
| Markdown core/source fidelity | **PASS / NATIVE GATE** | Installed interaction remains final proof. |
| Markdown cold first paint | **PASS** | Fallback/resolved geometry shares one contract. |
| Markdown direct table editing | **PASS / NATIVE GATE** | Focused/browser evidence passes; installed gate remains. |
| Markdown whole-table block editing | **PASS** | Ordinary tables reach contained grid editor. |
| Markdown toolbar state | **PASS** | Formatting/heading active state is surfaced. |
| HTML source/mutation architecture | **PASS / NATIVE GATE** | Narrow source surgery remains accepted. |
| HTML live H1→H2 state | **PASS** | Draft tag, typography, selection, & toolbar update before Done. |
| HTML toolbar hierarchy | **PASS** | Separate authoring row & aligned overlay verified. |
| HTML Properties / revision ownership | **PASS** | Exact attribute operations & monotonic revision guards implemented. |
| DOCX engine boundary | **PASS** | Preserve specialist vendored engine. |
| DOCX fidelity | **PASS / NATIVE GATE** | Recursive evidence extraction verifies all 24 fixtures at 1.000; external-reader evidence is LibreOffice only. |
| TXT architecture/isolation | **PASS** | Large-file range work stays measurement-gated. |
| Image architecture | **PASS** | Sibling paging preserves stored edits/history. |
| PDF viewer/resource architecture | **PASS / NATIVE GATE** | macOS custom-range evidence exists; Windows/WebView2 was NOT RUN and stays on safe buffer. Outline has no fixture; print route only was observed. |
| MDX/Web resource accounting | **PASS** | Iframes are counted, released, and intrinsically heavy. |

Current native record is intentionally bounded: macOS rich-edit/native checks are recorded, but PDF
outline acceptance has no fixture and PDF print only has route observation, not completed macOS print
dialog proof. Windows/WebView2 was NOT RUN. DOCX external-reader checks used LibreOffice, not Word.
Passing source tests do not close native gates. `10` owns all ticket-level status changes; detailed
receipts belong in [`13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md`](13-NATIVE-FORMAT-ACCEPTANCE-EVIDENCE.md).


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
