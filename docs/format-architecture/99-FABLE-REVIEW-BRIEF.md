> Historical (2026-08-19). Current state: docs/FEATURES.md.

# Fable Adversarial Review Brief — ViewRight Format Architecture

You are reviewing the attached ViewRight format architecture pack.

Do **not** optimize for elegance, framework consistency or theoretical abstraction.

Review against this priority:

1. correctness / no data loss;
2. **resident memory and resource lifetime**;
3. hot-path input latency;
4. cold launch and first-open cost;
5. warm tab-switch UX;
6. implementation complexity / maintainability;
7. visual/API consistency.

A proposal that is prettier but keeps more engines/workers/canvases alive should lose.

---

# 1. Core question

Does this pack produce the **simplest resource-bounded architecture** for a multi-format desktop viewer/editor?

Challenge both:

- missing optimizations;
- unnecessary optimizations that introduce ceremony or state duplication.

---

# 2. Cross-format architecture to challenge

The intended principle is:

```text
share:
  app shell
  toolbar primitives
  find surface
  file lifecycle
  draft lifecycle where semantics match
  resource/mount policy

do not share:
  parser
  canonical document model
  serializer
  mutation engine
  format-specific editing semantics
```

Is this boundary correct?

If not, identify the exact duplicated mechanism worth sharing and the exact cost of sharing it.

Do not recommend a universal document model merely because multiple formats edit text.

---

# 3. Resource/lazy-loading questions

The original pack underweighted protected/dirty panes. The current repo explicitly permits protected panes to grow beyond the bounded MRU; treat this as a first-class failure mode.

## Q1

Does `React.lazy` + manual format chunks actually prevent heavy engines from entering the cold app shell?

What CI/build guard would prove it across the **full Rollup module graph**, including first-party `src/` modules?

Reject a guard that only checks chunk names such as `format-*`.

## Q2

The current app can keep an MRU of up to eight live panes plus protected panes.

Should the policy become format/resource-aware?

Review this proposed rule:

```text
active → live
immediately previous → optional paint-warm
clean heavyweight after that → shell/cold
lightweight MRU → bounded live
dirty/stateful heavy → protected until checkpointable
```

Is there a simpler way with equal memory benefit?

## Q3

Which formats can safely externalize edit state and unmount?

Expected candidates:

- TXT: yes;
- Markdown: yes/core-owned;
- HTML: yes/source/page-buffer-owned;
- image: yes after lifting `NativeImageEdit`;
- PDF view: yes;
- DOCX dirty: not yet.

Challenge this classification.

---

# 4. TXT questions

Current shared CodeMirror modules statically reference:

- Markdown language;
- HTML language;
- JS language;
- Markdown analysis/completion;
- Markdown smart-paste assets.

Plain TXT does not use those semantics.

Should these be split into conditional/lazy extensions, or will Rollup already eliminate enough that the refactor is wasted?

Require bundle evidence.

Also review the current whole-string `doc.toString()` on each CodeMirror change.

At what measured file size/GC cost does a range-based app text store become justified?

Do not prescribe one without evidence.

---

# 5. Markdown questions

Review the existing Markdown final-shape document.

Specific challenges:

- one persistent PM rich surface;
- source CodeMirror lazy;
- protected editors transient;
- `MarkdownDocumentCore` canonical;
- top toolbar is the reference ViewRight rich-edit UI.

Is any proposed shared UI layer likely to accidentally pull PM into non-Markdown formats or create mirrored selection state?

---

# 6. HTML questions

Review:

- normal HTML has no rich-edit toolbar;
- double-click opens one source-backed rich edit;
- same top toolbar language as Markdown;
- transient PM only for active target;
- `commitHtmlMutation` remains canonical authority;
- simple text edits must stop replacing/re-serializing an unnecessarily large inner fragment.

Can fragment→canonical provenance be implemented more simply than proposed?

Does any narrower source patch strategy fail on authored HTML edge cases?

---

# 7. DOCX questions

The pack keeps EigenPal as the OOXML/layout/edit engine.

Challenge:

- Is using a specialist DOCX engine still the right economic/technical choice?
- Is vendoring the matched package set still justified?
- Could exact-pinned upstream packages provide the same reproducibility with less repo maintenance?
- Would that worsen the custom host bridge?
- Does the current integration accidentally load EigenPal `agents`/`i18n` code that ViewRight does not use?
- Is it worth optimizing?

Most important:

Should clean inactive DOCX panes cold-unmount?

For dirty DOCX, is checkpoint hibernation worth building, or is it overengineering unless stress measurements show a real problem?

Reject any scheme that serializes a large DOCX on every tab switch.

---

# 8. Image questions

The image editor stores a small edit recipe and uses:

- CSS preview;
- Fabric only for text;
- crop module only for crop;
- Canvas2D only on Save/Print.

Challenge whether anything heavier is necessary.

Review proposal:

```text
move NativeImageEdit + undo/redo recipes outside ImageViewer
→ dirty viewer can unmount
→ remount from recipe
```

Is there any hidden state in Fabric/crop/selection that prevents exact restore?

Should only edit state survive, while ephemeral tool selection/pan/zoom may reset?

---

# 9. PDF questions

This deserves the most scrutiny.

## Current P0 experiment

Rust `viewright-stream://` supports byte ranges, but JS currently fetches the full PDF into memory before `pdfjs.getDocument({data})`.

Challenge URL/range loading against the current full-fetch path. The pack no longer assumes range loading is automatically superior.

Look specifically for:

- WKWebView custom scheme behavior;
- WebView2 behavior;
- pdf.js `useWorkerFetch` implications;
- range size/configuration;
- cancellation;
- duplicate buffering;
- password PDFs;
- print/save behavior.

## Editing

The pack now distinguishes:

```text
annotation/form/editor-layer editing
  → evaluate PDF.js first

structural/page editing
  → capability matrix

existing page-content/object editing
  → do not assume PDF.js
  → likely PDFium/native candidate if required
```

Challenge this separation.

Current PDF.js has editor infrastructure and `PDFDocumentProxy.saveDocument()`, but that must not be overstated as arbitrary page-content editing.

Would integrating PDF.js annotation editing through its viewer-layer APIs create an unstable/private API dependency worse than introducing PDFium?

Which required editing operations are actually stable/public?

Create a matrix:

```text
requirement
PDF.js
PDFium
implementation complexity
runtime memory
binary/bundle cost
fidelity
API stability
```

At minimum evaluate:

- highlight;
- ink;
- free text;
- stamp/image;
- forms;
- signatures;
- page rotate;
- page reorder;
- page delete;
- page insert;
- text object edit;
- image object edit;
- redaction;
- save/incremental save.

Do **not** equate low-level PDF object mutation with Word-style text editing.

## Dual engine

Reject any architecture that keeps pdf.js + PDFium open for every PDF unless measurements prove it is still the lowest resource option.

---

# 10. Canvas/memory questions

Current PDF retains up to a small count of “expensive” off-screen page canvases.

Should the budget also use estimated bytes?

Would byte estimates from:

```text
canvas.width * canvas.height * 4
```

be sufficient, or does browser/native backing make this too inaccurate to use as the primary budget?

Propose the simplest robust budget.

---

# 11. Performance evidence required before implementation

Identify the minimum benchmark suite needed to approve this pack.

At least:

```text
cold shell
first open each format
A→B→A switches
10-tab mixed workload
50-tab stress
large TXT
long Markdown
heavy arbitrary HTML
large DOCX
high-res image
large PDF
scanned PDF
```

For each, specify the load-bearing metrics.

Prefer:

- RSS / working set;
- JS heap;
- editor/worker/canvas instance counters;
- peak allocation;
- steady-state memory;
- long tasks/input latency;
- first useful paint;
- bytes/chunks loaded.

---

# 12. Overengineering check

Flag anything in the pack that violates YAGNI.

Specific candidates to challenge:

- new shared toolbar shell if existing primitives are already enough;
- generic rich-selection abstraction;
- TXT range-core;
- DOCX hibernation;
- PDFium;
- native image export;
- canvas byte budget complexity;
- format-weighted mount policy.

For each one, classify:

```text
implement now
measure first
defer
delete
```

and justify.

---

# 13. Expected output from Fable

Return:

1. **Verdict:** implement / implement with changes / reject.
2. **Top 10 findings**, ordered by resource and correctness impact.
3. **Architecture changes** with exact file/component ownership.
4. **Things to remove from the plan** as unnecessary ceremony.
5. **Things missing from the plan**.
6. **Final implementation order**.
7. **Resource regression gates**.
8. **PDF engine verdict:** pdf.js first vs PDFium vs hybrid, with evidence.
9. **DOCX vendoring verdict**.
10. **Any claim in the pack that is unsupported or too confident.**

The goal is not to make the plan bigger.

The goal is to make it harder to accidentally ship a multi-format editor that feels light with one tab and becomes unusable with ten.
