> Historical (2026-08-20). Current state: docs/FEATURES.md.

# ViewRight Performance and Resource Contract

**Status:** cross-format architecture authority  
**Date:** 2026-08-19  
**Applies to:** TXT, Markdown, HTML, DOCX, image, PDF, MDX/web where the same shell rules apply  
**Primary objective:** after correctness and data safety, minimize **resident resource cost** and make every heavy lifetime explicit.

---

# 0. Why this exists

ViewRight is not a single-editor application. A tab can contain:

- CodeMirror;
- ProseMirror;
- an iframe/site runtime;
- a DOCX OOXML/layout editor;
- PDF worker/document/page/canvas state;
- decoded full-resolution images;
- Fabric canvas state.

The dangerous optimization is to make each format individually fast while allowing many heavyweight format runtimes to remain resident.

The architecture therefore has to optimize **the whole application**, not just first render of each component.

---

# 1. Hard invariants

## R1 — cold launch pays for the shell, not document engines

The app shell must not statically import:

- EigenPal DOCX runtime;
- pdf.js;
- Fabric;
- crop editor;
- Markdown parser stack;
- Mermaid/Shiki/KaTeX;
- HTML sanitizer/editor internals;
- MDX compiler/runtime.

Current `DocumentRouter.tsx` already lazy-imports every heavy format viewer. Preserve that boundary.

If a shared component imports a format engine, the shared component is in the wrong layer.

---

## R2 — format chunks stay format islands

Current `vite.config.ts` deliberately groups:

```text
format-docx-*
format-pdf
format-image
format-md-*
format-html-sanitize
format-mdx
```

Preserve this architecture.

A new shared toolbar must import only small UI primitives/types. It must not pull ProseMirror, parse5, pdf.js, Fabric, EigenPal, unified/remark or MDX into the shell.

### CI/module-graph guards to add

A chunk-name-only guard is not sufficient.

`vite.config.ts` only manually classifies selected vendor/`node_modules` packages; first-party `src/` modules can still cross format boundaries while receiving automatically generated chunk names.

Build with module metadata and assert **ownership across the actual module graph**, including first-party modules.

Examples:

```text
cold shell reachable graph:
  MUST NOT contain heavy format modules from:
    src/documents/pdf/*
    src/documents/docx/*
    src/documents/image/FabricTextOverlay*
    src/documents/image/ImageCropTool*
    src/documents/markdown/analysis/*
    src/documents/mdx/*
    or their heavyweight vendor dependencies

TXT first-open reachable graph:
  MUST NOT contain:
    src/documents/markdown/analysis/*
    Markdown smart-paste/assets
    @codemirror/lang-markdown
    @codemirror/lang-html
    Markdown-only completion/diagnostics

Image first-open reachable graph:
  MUST NOT contain Fabric or react-image-crop until the corresponding tool is invoked
```

The guard should inspect Rollup/Vite output module membership/import edges, not merely assert that the entry chunk lacks an edge to a chunk named `format-*`.

Do not rely only on bundle-size warning thresholds.

---

## R3 — one canonical editing engine per active format surface

Never run two equivalent editors for the same document merely to make UI synchronization convenient.

Examples:

- Markdown: one PM rich editor; CodeMirror source only when the source drawer is actually opened.
- HTML: no whole-document PM; one transient PM boundary editor only during an active rich-edit session.
- DOCX: one EigenPal editor.
- Image: one decoded image stage; Fabric only when text editing requires it.
- PDF: one pdf.js document for view/edit unless a later proven PDFium-only requirement exists.

---

## R4 — inactive does not imply resident, and protected growth is the real unbounded case

Current policy:

```text
ORDINARY_LIVE_PANE_LIMIT = 2  # paint-warm concept
LIVE_TAB_LIMIT = 8            # live MRU
protected tabs are additive and unbounded
```

This gives good switch UX but is format-blind.

The clean MRU is bounded. The dangerous case is **protected/dirty panes**, because their live count can exceed `LIVE_TAB_LIMIT` without a hard ceiling.

Therefore the optimization sequence must be:

```text
externalize authoritative dirty state where cheap
        ↓
prove remount/checkpoint restore
        ↓
make protected heavyweight panes evictable
        ↓
then tune clean heavyweight MRU behavior
```

Eight live TXT panes and eight live DOCX/PDF/image panes do not have remotely equivalent resident cost.

### Final direction: resource-class-aware mount policy

Do not replace the current policy with another arbitrary magic number. Extend it with format/lifetime knowledge.

Conceptually:

```ts
type RuntimeClass =
  | "light"        // TXT / cheap source surfaces
  | "medium"       // Markdown or other bounded editor state
  | "heavy"        // PDF, DOCX, decoded image, iframe/site runtime
  | "stateful";    // cannot currently unmount without losing unsaved/runtime state
```

Rules:

```text
active
  → always live + visible

immediately previous
  → may remain paint-warm for smooth A↔B switching

clean lightweight MRU
  → may remain live within existing bounded MRU

clean heavyweight background pane
  → prefer shell/cold state after the previous-pane window

protected/dirty stateful pane
  → MUST remain live only while its authoritative edit state has no external/checkpoint owner
  → once state restore is proven, it becomes eligible for resource eviction even while logically dirty
```

### Important

Do not force-unmount a dirty DOCX or dirty image until its unsaved state has an external/checkpoint owner.

The correct sequence is:

```text
externalize/checkpoint authoritative edit state
        ↓
prove remount restores it exactly
        ↓
allow heavy runtime eviction
```

not:

```text
lower LIVE_TAB_LIMIT
        ↓
lose edits
```

---

# 2. Paint warmth vs runtime warmth

Keep these concepts separate.

## Paint-warm

The immediately previous pane remains:

- mounted;
- `contentVisibility: visible`;
- `visibility: visible`;
- opacity 0;
- pointer-events none.

This avoids visible cold-return flashes.

Current code already limits this to one previous pane. Preserve it.

## Runtime-live but cold

A hidden pane may still own:

- workers;
- decoded images;
- PDF document caches;
- ProseMirror state;
- iframe JS heaps;
- vendor editor state.

`content-visibility:hidden` reduces rendering work but **does not make those resources disappear**.

Therefore resource policy must track mounted engine instances, not only CSS visibility.

---

# 3. State externalization rule

Heavy component-local edit state creates a hidden residency requirement.

Prefer:

```text
small canonical/draft state outside heavy renderer
        ↓
renderer can be destroyed
        ↓
renderer reconstructs from state on remount
```

when reconstruction is deterministic and cheap enough.

Good examples:

- HTML source/page buffer;
- Markdown canonical source/core snapshot;
- TXT edit text/ranges;
- image `NativeImageEdit` recipe.

Harder example:

- live DOCX EigenPal internal OOXML/PM editor state.

Do not build expensive hibernation machinery for DOCX until measurements justify it.

---

# 4. Binary data rules

## Never use base64 as the normal binary transport

Base64:

- inflates data;
- creates extra strings/copies;
- increases peak memory;
- stresses JS/native IPC.

Use:

- brokered file URLs;
- range-capable stream protocol;
- binary buffers only when the engine requires complete bytes;
- native/temp-file checkpointing for very large persisted transient state.

Current DOCX uses asset URL → `ArrayBuffer` for saved documents and base64 only for never-saved documents. Keep that direction.

## PDF range loading is a P0 measured experiment

The Rust `viewright-stream://` server already:

- advertises `Accept-Ranges: bytes`;
- parses single byte ranges;
- returns `206 Partial Content`;
- emits `Content-Range`;
- reads only the requested slice on a background OS thread;
- has a test explicitly named for pdf.js range requests.

Current `usePdfDocumentLoader.ts` defeats that by:

```text
fetch(url)
→ response.arrayBuffer()
→ Uint8Array(full file)
→ pdfjs.getDocument({ data })
```

That makes URL/range loading an obvious candidate, but **not an assumed win**.

Custom-scheme network behavior can differ between WKWebView and WebView2, and range loading trades one large read/allocation for multiple protocol requests. On scan-heavy/image-heavy PDFs, the request pattern may be slower or produce a worse peak/steady memory curve.

Therefore benchmark:

```text
A. current full-fetch
B. pdf.js URL/range loading
C. custom PDFDataRangeTransport if required

on macOS WKWebView + Windows WebView2
```

Ship range loading only if the measured end-to-end result is better or materially reduces memory without unacceptable latency.

The benchmark must include Print/Save/export behavior so a later full-file fetch does not silently erase the memory benefit.


# 5. Hot-path rules

## No whole-document work per keystroke when range edits exist

For large editable source:

```text
keystroke
→ changed ranges
→ bounded update
```

not:

```text
keystroke
→ serialize entire document
→ diff entire document
→ rewrite entire document
```

Current Markdown source integration already uses CodeMirror `ChangeSet.iterChanges()` to feed bounded edits to `MarkdownDocumentCore`.

Extend the same principle where profiling proves TXT whole-string materialization is expensive.

## No O(document) visual decoration pass for viewport-local UI

Current invisibles implementation walks `view.visibleRanges`, not the whole CodeMirror document. Preserve that pattern.

---

# 6. Canvas/bitmap rules

A single high-DPI page or image can cost much more memory than a large text document.

Rules:

1. create full-resolution export canvases only for Save/Print/export;
2. destroy/release page canvases when they leave the active window;
3. bound exceptional keep-alives by actual estimated bytes as well as count;
4. do not store undo history as bitmap snapshots if a small edit recipe is sufficient;
5. do not keep Fabric/WebGL/crop editors mounted when the tool is inactive;
6. avoid pixel data through JSON/base64 IPC.

Current image edit history is metadata-only. Preserve it.

Current PDF page rendering destroys ordinary off-screen canvases. Preserve it.

---

# 7. Worker/native-engine rules

Workers and native engines are not “free” because they are off the main thread.

Track:

```text
PDFWorker count
PDFDocumentProxy count
EigenPal editor count
ProseMirror EditorView count
CodeMirror EditorView count
Fabric Canvas count
active iframe/site runtime count
future PDFium document handles
```

Add deterministic diagnostic counters in dev/stress builds.

Acceptance should be instance-count based as well as memory based.

---

# 8. Cleanup ownership

Every heavyweight allocation needs one explicit owner and teardown.

| Resource | Owner | Teardown |
|---|---|---|
| CodeMirror `EditorView` | `useCodeMirrorSourceEditor` | `view.destroy()` |
| HTML transient PM | active HTML edit session | close Done/Cancel/session |
| Markdown PM | Markdown live pane | pane/core teardown |
| Fabric `Canvas` | `FabricTextOverlay` | `canvas.dispose()` |
| PDF render task | page render slot | cancel + remove children |
| PDF `PDFDocumentProxy`/loading task | PDF loader | `task.destroy()` / cleanup |
| EigenPal editor | `DocxPane` | component unmount/vendor dispose path |
| future PDFium handle | native edit session | explicit close on exit/eviction |

If an implementation cannot name its cleanup owner, it is not ready.

---

# 9. Observability and measurement protocol

This is the **literal first implementation step**.

Do not optimize from bundle intuition alone.

Add deterministic runtime counters before changing lifetime policy:

```text
live CodeMirror EditorViews
live ProseMirror EditorViews
live EigenPal editors
live PDFDocumentProxy instances
live PDF workers
rendered PDF canvases
estimated rendered PDF canvas bytes
live Fabric Canvas instances
live decoded image viewers
live iframe/site runtimes
```

Where the platform permits, also record process RSS/working set, JS heap, peak/steady memory, first useful paint, long tasks/input latency, bytes/chunks loaded, and PDF range request count/bytes.

The deterministic instance counters should be test-asserted, following the same philosophy as `tabMountPolicy.test.ts`, so lifetime claims remain falsifiable even when exact RSS differs by platform.

Then add a reproducible resource benchmark suite with these scenarios.

## Scenario A — cold launch

No document opened.

Measure:

- app JS loaded;
- format chunks requested;
- JS heap;
- native RSS;
- workers;
- editor instances.

Pass:

- zero heavy format engines loaded.

## Scenario B — first open per format

Open one representative:

- TXT;
- Markdown;
- HTML;
- DOCX;
- image;
- PDF.

Record:

- chunk transfer/parse;
- time to useful paint;
- peak memory;
- steady memory;
- worker/editor count.

## Scenario C — A→B→A switch

For every heavy format pair.

Verify:

- only previous pane is paint-warm;
- returning to A is acceptable;
- no duplicate workers/editors accumulate.

## Scenario D — 10/50 tab stress

Mix realistic heavyweight formats.

Verify:

- memory plateaus under mount policy;
- live heavy engine count is bounded except protected state;
- closing tabs releases resources;
- no monotonically increasing canvas/editor/worker counts.

## Scenario E — large files

At minimum:

- large plain text;
- long Markdown;
- arbitrary HTML;
- large DOCX;
- high-resolution image;
- large multi-page PDF;
- scanned/image-heavy PDF.

Use the same fixtures across regressions.

---

# 10. Budget style

Do not invent hard MB thresholds without baseline data.

Start with hard **architectural budgets**:

```text
cold shell:
  zero format engines

HTML:
  max 1 transient PM per editing document

image:
  max 1 Fabric canvas per active text-edit tool
  no bitmap undo snapshots

PDF:
  only viewport/overscan page canvases
  bounded expensive offscreen canvas bytes
  range loading, no mandatory full-file prefetch

DOCX:
  one vendor editor per live DOCX pane
  clean background DOCX eligible for cold eviction

TXT:
  no Markdown/HTML analysis modules for plain text
```

After measuring representative files on the target low-memory machine, convert those into numeric regression budgets.

---

# 11. Suggested mount-policy evolution

Do this incrementally.

## Step 1 — observability

Add counters and log per-pane runtime class + live/warm/shell state.

## Step 2 — clean heavyweight eviction

Without touching dirty/protected semantics:

```text
PDF/image-clean/DOCX-clean
→ previous pane can be paint-warm
→ after it leaves previous slot, shell unless explicitly retained
```

Benchmark switch UX.

## Step 3 — image dirty-state externalization

Move `NativeImageEdit` + undo/redo recipe history outside `ImageViewer`.

Then dirty images can become shell state without losing edits.

## Step 4 — DOCX only if needed

If dirty DOCX residency dominates memory, add a measured hibernation mechanism.

Candidate:

```text
eviction boundary
→ serialize once to binary checkpoint/temp file
→ destroy EigenPal
→ mark dormant-dirty
→ remount from checkpoint
```

Do not serialize on every tab switch.

---

# 12. Dependency admission rule

A new dependency must answer:

1. Which format owns it?
2. Is it loaded before that format opens?
3. Is it loaded when the feature using it is inactive?
4. Can the existing format engine already perform the task?
5. What resident state does it allocate?
6. What destroys that state?
7. Does it introduce another parser/editor/canvas/worker?
8. Is the capability worth that lifetime?

A “smaller implementation effort” is not sufficient if it creates a permanent resident engine.

---

# 13. Cross-format implementation priority

Under the correctness floor:

```text
P0-0  observability counters + benchmark harness

P0-1  PDF range-loading experiment
      benchmark on WKWebView + WebView2; ship only if it wins

P0-2  TXT plain/source dependency isolation
      prove with full module-graph ownership guard

P0-3  image edit-state externalization
      make dirty image panes evictable

P0-4  resource-aware mount policy
      now that heavyweight dirty state can actually be evicted where safe

P0-5  lazy/module graph regression guards

P0-6  Markdown QA lifecycle blocker

P0-7  HTML narrow source-fidelity blocker

──────── RESOURCE/CORRECTNESS BASELINE ────────

P1     shared toolbar convergence
P1     Markdown table/selection polish
P1     HTML double-click/top-toolbar UX

P2     DOCX dirty hibernation only if measured
P2     PDF.js annotation/form/editor-layer editing evaluation

P3     PDFium only after a documented content/object-editing capability gap
```


## Residual gap at the baseline

Image recipe state and TXT/Markdown/HTML source state now have app-owned restore paths, so those dirty panes may be evicted. Dirty DOCX remains protected and unbounded until the P2 hibernation measurement. PDF is read-only today, so it has no dirty-pane state to exercise.

The baseline therefore satisfies the resident-cost objective only partially, and the benchmark acceptance must record it explicitly:

```text
report at baseline:
  live heavy engines by format
  protected/dirty live count by format
  which of those are evictable and which are not
```

A baseline that plateaus only because the stress mix happens to be clean or image-heavy has not demonstrated the objective. Scenario D must include dirty DOCX panes so the remaining unbounded path stays visible. Record PDF as `not_applicable: { pdf: "read-only" }` until PDF editing exists; once editing ships, dirty PDF becomes mandatory in this scenario.

The pack should be rejected if implementation work reverses this priority and spends weeks on UI/framework refactors while avoidable heavy runtimes remain resident.
