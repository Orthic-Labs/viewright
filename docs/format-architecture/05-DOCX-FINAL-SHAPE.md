> Historical (2026-08-22). Current state: docs/FEATURES.md.

# ViewRight DOCX Editing — Final Shape

**Status:** final architecture recommendation  
**Date:** 2026-08-20
**Primary owner:** `src/documents/docx/`  
**Engine:** vendored EigenPal DOCX editor/core, currently pinned as a matched `1.9.0` package set
**Performance authority:** `01-PERFORMANCE-AND-RESOURCE-CONTRACT.md`

---

# 0. Final decision

**Keep a specialist DOCX engine. Do not hand-roll OOXML/layout/editing.**

Keep the current architectural boundary:

```text
VIEWRIGHT OWNS
────────────────────────────────
file lifecycle
open/save/save-as policy
toolbar + menus
find/replace
print integration
outline integration
theme
app shortcuts
dirty/close behavior
resource lifetime policy

             │ thin bridge
             ▼

EIGENPAL OWNS
────────────────────────────────
OOXML parse/serialize
Word document model
ProseMirror schema/editor semantics
pagination/layout
selection restoration
DOCX round-trip
```

This is different from HTML and Markdown for a reason.

A `.docx` is a ZIP/OOXML graph with relationships among document parts, styles, numbering, media, sections, headers/footers and layout semantics. Rebuilding that engine would add large correctness and fidelity risk without creating a useful ViewRight differentiator.

---

# 1. Current architecture is fundamentally right

Current `DocxPane.tsx` already states the intended boundary:

> ViewRight owns the visible toolbar; EigenPal owns the DOCX engine/canvas.

Keep that.

Current integration also correctly:

- lazy-loads `DocxPane` only when a DOCX is opened;
- uses ViewRight's own toolbar;
- disables the vendor's find UI and plugs the live PM view into ViewRight's shared FindBar;
- uses ViewRight's print path because the vendor browser-window print flow is unsuitable in Tauri;
- keeps Save/Open policy in ViewRight;
- exposes only a thin command bridge to formatting/page/insert operations.

This is exactly how a vendored specialist engine should be integrated.

---

# 2. Keep ViewRight's toolbar, not EigenPal's product chrome

Current:

```text
src/documents/docx/ViewRightDocxToolbar.tsx
```

already uses:

```text
src/documents/toolbarPrimitives.tsx
```

including the same:

- `TBtn`;
- `Group`;
- `Sep`;
- `Dropdown`;
- `Item`;
- `ColorGrid`;

that Markdown/image can reuse.

Preserve this.

Do not re-enable EigenPal's toolbar.

The adapter-boundary tests already protect this ownership.

---

# 3. Vendoring decision

## Keep vendoring for now

Do not make “unvendor EigenPal” part of the format-unification work.

Current vendoring gives ViewRight:

- an exact reproducible engine snapshot;
- an offline build;
- a human-gated upgrade;
- a tested host integration seam;
- protection from upstream optional-prop/API drift;
- control over matching core/react/i18n/agents package versions.

The repo already has:

```text
vendor/docx-editor/VERSION
scripts/check-eigenpal-currency.mjs
scripts/re-vendor-eigenpal.mjs
src/documents/docx/vendor-upgrade-guard.test.ts
```

That is a legitimate controlled-vendor workflow.

### What vendoring does *not* justify

Do not fork deep engine behavior casually.

The ideal vendor tree is:

```text
upstream release
+ tiny, explicit host adapter seam
+ reproducible upgrade guards
```

not:

```text
ViewRight-owned fork of the DOCX engine
+ accumulating private behavior
+ impossible upstream upgrades
```

### Future simplification gate

If upstream eventually exposes every required host seam as stable public API, evaluate moving from the vendored source package to an exact-pinned package.

Only do that if it reduces maintenance without worsening:

- offline build reproducibility;
- toolbar/find/outline integration;
- ProseMirror dedupe;
- bundle isolation;
- upgrade control.

There is no architectural need to do this now.

## Official upstream checkpoint (2026-08-20)

The official public successor namespace is `@docx-editor.dev/core` +
`@docx-editor.dev/react`, currently `2.7.0`. Core and React are Apache-2.0; `@docx-editor.dev/pro`
and `@docx-editor.dev/editor-api` are separately commercial/evaluation products. The public facade is a credible
future migration seam, but the active 2.x API/package/license line is not a drop-in replacement
for our vendored `1.9.0` bridge.

Keep the matched vendored set now. Reconsider migration only when a version is pinned and the
public facade preserves ViewRight's host seams without raw ProseMirror runtime coupling, then
pass DOCX fidelity, bundle, offline-build, and native acceptance checks. A newer registry version
alone is not a migration trigger.

---

# 4. Resource contract

DOCX is one of the heavyweight formats.

The resource objective is **not** to make EigenPal globally shared.

It is to ensure EigenPal exists only when a DOCX runtime actually needs to exist.

## Current good behavior

`DocumentRouter.tsx` lazy-loads `DocxPane`.

`vite.config.ts` isolates:

```text
format-docx-eigenpal-core
format-docx-eigenpal-react
format-docx-eigenpal-i18n
format-docx-eigenpal-agents
format-docx-template
```

Keep this isolation.

No app-shell file should import EigenPal at runtime.

Type-only references are acceptable when erased.

---

# 5. DOCX binary loading

Saved DOCX files currently arrive through a brokered asset URL and are read into an `ArrayBuffer`.

That is acceptable because the EigenPal editor fundamentally opens a complete ZIP/OOXML package.

Rules:

- use the brokered binary path for saved files;
- do not convert normal DOCX files to base64;
- keep base64 only for the narrow unsaved/new-document path if necessary;
- do not duplicate the same DOCX bytes in multiple app state stores;
- do not cache serialized copies after Save unless they are needed for hibernation or history.

---

# 6. Inactive DOCX policy

The generic tab MRU is not the ideal final lifetime policy for a heavyweight DOCX editor.

## Clean DOCX

A clean, inactive DOCX has no unsaved state that requires the live EigenPal instance.

Target:

```text
active DOCX
  → live

immediately previous DOCX
  → may remain paint-warm

clean DOCX after it leaves the previous slot
  → eligible for shell/cold unmount
```

On revisit:

```text
broker URL
→ lazy DocxPane
→ reload engine
→ restore lightweight view metadata where supported
```

This trades a cold revisit for lower steady-state memory.

Under the stated project priority, that is the correct default unless measurements show unacceptable UX.

---

# 7. Dirty DOCX is different

Today the unsaved authoritative state lives inside the vendor editor.

Therefore:

```text
dirty DOCX
→ protected
→ cannot be cold-unmounted safely
```

Do not change that by simply lowering a mount count.

## Hibernation is optional and measurement-gated

If stress tests show dirty DOCX panes dominate memory, add a hibernation boundary.

Candidate:

```text
dirty live EigenPal editor
        │
        │ eviction required
        ▼
serialize ONCE to binary checkpoint
        │
        ├─ preferably brokered temp file / binary buffer owner
        └─ never base64
        ▼
destroy EigenPal runtime
        │
        ▼
dormant dirty tab
        │
        │ revisit
        ▼
lazy reload from checkpoint
```

Requirements:

- checkpoint only on actual eviction, not every tab switch;
- keep original document identity separate from checkpoint path;
- preserve dirty state;
- Save still writes to the intended original path;
- crash/close policy is explicit;
- checkpoint cleanup owner is explicit;
- byte-for-byte round-trip regression corpus must pass.

Do not build this before measuring.

---

# 8. Bundle/dependency audit

Current vendored React package declares dependencies on core, i18n and agents.

Do not delete packages merely because their names sound unnecessary.

Instead add a production-bundle audit:

```text
open DOCX
→ inspect actual loaded chunks
→ identify which subpackages are transferred/executed
```

If an unused package survives tree-shaking on the ViewRight execution path:

- first see whether upstream exposes a narrower entry point;
- otherwise add the smallest adapter-level import change;
- do not maintain a deep fork simply to save a small cold DOCX chunk.

Resource priority includes engineering complexity: a fragile fork is also a resource cost.

---

# 9. ProseMirror dedupe is a hard invariant

The vendor upgrade guard already checks that:

```text
prosemirror-view
prosemirror-state
prosemirror-model
```

resolve to one version.

Keep this.

Multiple ProseMirror copies can break plugin/selection identity at the host/vendor boundary and also waste memory/bundle bytes.

The shared ProseMirror chunk should eventually be named generically rather than `format-docx-prosemirror`, because Markdown also consumes ProseMirror.

Naming does not affect runtime, but architecture should reflect that it is a shared editor dependency, not DOCX-owned.

---

# 10. Command boundary

Keep:

```text
src/documents/docx/useDocxCommandBridge.ts
```

thin.

Good:

```text
ViewRight button
→ cmd.fmt(...)
→ vendor context
```

Bad:

```text
ViewRight reimplements Word paragraph/list/font semantics
→ manually mutates vendor PM schema
```

The command bridge should map intents, not become a second DOCX editor.

---

# 11. Find

Current architecture:

```text
EigenPal PM EditorView
→ ViewRight docxFind controller
→ shared FindBar
```

Keep it.

Resource rules:

- one find plugin/controller per live DOCX editor;
- unregister/clear on unmount;
- inactive DOCX must not publish the active FindBar;
- do not create a second hidden search index unless profiling proves vendor PM search too slow.

---

# 12. Print

Keep ViewRight's current print integration.

Do not call the vendor path that opens a separate browser window if it is not valid in the Tauri shell.

Printing should use the already-rendered/loaded document when possible and must not instantiate a second DOCX engine.

---

# 13. Upgrade process

Keep upgrades deliberate.

Required sequence:

```text
detect newer upstream
→ review core/react changes
→ re-vendor matched set
→ pnpm install
→ adapter guards
→ full tests
→ DOCX fidelity corpus
→ real Word documents
→ bundle/resource comparison
→ ship
```

Add resource regression checks to the existing vendor upgrade gate:

- loaded DOCX chunks did not grow unexpectedly;
- no new persistent worker/editor;
- no second ProseMirror copy;
- cold app shell still does not load DOCX code.

Do not auto-upgrade a document serialization engine simply because a semver is newer.

---

# 14. Fidelity corpus

Upgrade and hibernation tests should cover at minimum:

- ordinary paragraphs and character formatting;
- styles;
- nested lists/numbering;
- tables;
- page breaks;
- section breaks;
- headers/footers;
- images;
- hyperlinks;
- TOC;
- mixed fonts;
- tracked/unsupported constructs if encountered;
- save with no edits;
- edit + save + reopen in Word/LibreOffice/reference parser;
- repeated save;
- print;
- protected/open-close lifecycle.

Use representative real documents as well as synthetic fixtures.

---

# 15. Exact file ownership

## ViewRight layer

```text
src/documents/docx/DocxPane.tsx
src/documents/docx/ViewRightDocxToolbar.tsx
src/documents/docx/useDocxCommandBridge.ts
src/documents/docx/docxFind.ts
src/documents/docx/docxPrint.ts
src/documents/docx/menuApi.ts
src/documents/docx/eigenpalTheme.ts
src/documents/docx/eigenpalReact.ts
```

## Vendor layer

```text
vendor/docx-editor/
```

## Cross-format resource layer

```text
src/documents/DocumentRouter.tsx
src/app/DocumentRouterTable.tsx
src/app/tabMountPolicy.ts
vite.config.ts
```

---

# 16. Implementation order

## D0 — do nothing to the engine

Do not rewrite or migrate DOCX while HTML/Markdown toolbar work is underway.

## D1 — resource instrumentation — implemented; full measurement pending

Count live EigenPal editors and measure:

- clean active DOCX;
- clean inactive DOCX;
- dirty inactive DOCX;
- 5–10 DOCX tabs.

Evidence: `src/app/mountedTabResources.test.tsx`, `src/app/DocumentRouterTable.test.tsx`, and the
DOCX lifecycle/resource census tests. Cross-platform 5–10-tab measurements belong to final format QA.

## D2 — heavy-aware clean eviction — implemented

Allow clean DOCX panes to become shell state after leaving the previous-pane warm slot.

Verify remount.

Evidence: `src/app/tabMountPolicy.ts`, `src/app/mountedTabResources.test.tsx`, and the canonical
DOCX resource-identity lifecycle test.

## D3 — shared toolbar primitive convergence — implemented

Only remove duplicated toolbar rendering primitives where it is truly duplicate.

Do not change the vendor command model.

Evidence: `src/documents/docx/ViewRightDocxToolbar.tsx` and the DOCX adapter-boundary tests.

## D4 — bundle audit — implemented

Confirm only needed EigenPal chunks load on DOCX first-open.

Evidence: production module-graph guard excludes optional `@eigenpal/docx-editor-agents` and
`LocalizedAgentPanel` from the `DocxPane` static closure. The 2026-08-20 production build measures
the first-open DOCX entry at 1,027,107 raw bytes / 285,794 gzip bytes; optional agent UI is a
separate dynamic chunk.

## D5 — hibernation decision gate — pending measurement

If dirty DOCX residency is materially problematic, prototype checkpoint hibernation.

Otherwise stop.

---

# 17. Acceptance

- opening TXT/Markdown/HTML/image/PDF does not load EigenPal;
- a DOCX opens one vendor editor;
- no vendor toolbar is visible;
- ViewRight find/print/open/save remain authoritative;
- clean inactive DOCX can be evicted under the heavyweight policy;
- dirty DOCX is never evicted without a proven checkpoint;
- no base64 normal-path DOCX copies;
- no duplicate ProseMirror package instances;
- an upstream bump must pass fidelity and resource regressions.

---

# 18. Final rule

**Reuse EigenPal because DOCX is a specialist document-engine problem. Own the ViewRight experience around it. Keep the engine lazy, isolated, replaceable at the adapter boundary, and absent from memory whenever the document no longer requires a live DOCX runtime.**
