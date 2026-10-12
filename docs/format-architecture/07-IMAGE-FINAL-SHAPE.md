> Historical (2026-08-20). Current state: docs/FEATURES.md.

# ViewRight Image Viewing and Editing — Final Shape

**Status:** final architecture recommendation  
**Date:** 2026-08-19  
**Primary owner:** `src/documents/image/`  
**Performance authority:** `01-PERFORMANCE-AND-RESOURCE-CONTRACT.md`

---

# 0. Final decision

Keep the current native/lightweight image architecture.

It is already close to the correct resource-first shape:

```text
decoded source image
        +
small NativeImageEdit recipe
        +
DOM/CSS transform for view/edit preview
        +
Fabric ONLY for editable text overlays
        +
react-image-crop ONLY during crop
        +
Canvas2D export ONLY on save/print
```

Do not replace this with a general-purpose Photoshop-style canvas framework.

---

# 1. Canonical edit state

The final editable state should remain a compact non-destructive recipe:

```ts
NativeImageEdit {
  crop
  rotation
  flipX
  flipY
  adjustments
  text[]
  resize
}
```

This is excellent for resource use.

Do not store:

- one bitmap per undo entry;
- one canvas snapshot per edit;
- base64 copies of every intermediate;
- Fabric's object graph as canonical state.

Fabric is a transient interaction engine for text, not the image document model.

---

# 2. Current strong decisions to preserve

## Nested lazy tooling

`ImageViewerStage.tsx` already lazy-imports:

```text
FabricTextOverlay
ImageCropTool
```

only when those tools are needed.

Keep this exactly.

Opening a JPEG/PNG just to view it must not pay for Fabric or crop tooling.

## Fabric cleanup

`FabricTextOverlay` constructs one `Canvas` and calls `canvas.dispose()` on cleanup.

Keep that ownership explicit.

## Export-on-demand

`exportNativeImageEdit()` creates a full export canvas only on:

- Save;
- Save As;
- Print/export.

Keep it out of ordinary edit/view state.

## Export cap

Current:

```text
MAX_EXPORT_CANVAS_PIXELS = 50,000,000
```

provides a hard runaway allocation guard.

Keep a tested cap. Adjust only from measured compatibility needs.

## Same-folder paging

The image router is keyed by folder rather than file so sibling paging reuses one viewer and decodes the next image before swapping it.

This avoids:

```text
unmount
→ blank
→ new decode
→ resize
```

Keep this.

---

# 3. P0 resource fix: externalize the edit recipe — implemented

This is not merely a cleanup. The current tab policy keeps protected/dirty panes live additively and without a hard bound. Image is the easiest heavyweight format to make safely evictable because its authoritative dirty state is already a compact recipe.

Therefore image recipe externalization belongs in the resource/correctness foundation, before toolbar/UX consolidation.

Before implementation, `ImageViewer` owned:

- `NativeImageEdit`;
- undo recipe stack;
- redo recipe stack.

That coupled a dirty image's unsaved state to its mounted heavy viewer.

But the edit state itself is tiny.

It now lives in the per-document `src/documents/image/imageEditStore.ts`; `ImageViewer` consumes that snapshot.

Concept:

```ts
interface ImageDraft {
  edit: NativeImageEdit;
  undo: NativeImageEdit[];
  redo: NativeImageEdit[];
  selectedTextId?: string | null; // only if useful to restore
}
```

The app/store owns it, with explicit cleanup when its image tab closes.

The viewer consumes it.

### Result

```text
dirty image
→ decoded image / Fabric / crop UI can be destroyed
→ small recipe remains
→ revisit lazily decodes source + reapplies recipe
```

This is a large architectural win for multi-tab memory without adding complex serialization.

---

# 4. Keep view state separate from edit state

Do not persist pan/zoom as document edits.

Separate:

```text
ImageEditState
  crop/rotate/filter/text/resize

ImageViewState
  zoom
  fit/actual
  pan offset
  active tool
```

When evicting a pane:

- always preserve edit state;
- preserve only lightweight view state that materially improves revisit UX.

Do not keep decoded pixels just to remember a zoom.

---

# 5. Decoded image lifetime

A decoded high-resolution image can be one of the largest allocations in the app.

Rules:

- active image decoded;
- next/previous sibling predecode only when needed for paging;
- do not predecode an entire folder;
- release old image references after the new sibling swap;
- background clean images should cold-unmount under the heavy-pane policy;
- dirty background images become cold-unmountable after edit recipe externalization.

Current `useDecodedImageSwap()` only creates a temporary `Image` for the requested next source and swaps after decode. Keep the bounded behavior.

---

# 6. Tool lifetime

## View

No Fabric.  
No crop component.

## Crop

Lazy-load `react-image-crop` when entering crop.

On exit:

```text
apply/cancel
→ unmount crop tool
```

## Text

Fabric is justified for text interaction because it owns:

- selection handles;
- textbox editing;
- transform gestures.

But:

```text
enter text tool
→ lazy Fabric
→ one Fabric Canvas

leave text tool and no interaction needed
→ interaction canvas may unmount
```

If rendered text still needs to remain visible outside text mode, consider a lightweight DOM/canvas display projection rather than keeping Fabric interactive solely for display.

Do this only if measurement shows Fabric residency is material.

---

# 7. Adjustment preview

CSS filters are appropriate for real-time preview.

They avoid re-rasterizing the source image on every slider move.

Keep:

```text
edit recipe
→ CSS filter preview
```

and bake pixels only during export.

Do not introduce GPU/WebGL processing unless:

- Canvas2D export becomes the measured bottleneck; and
- the added context/GPU memory is justified.

---

# 8. Undo/redo

Current history stores `NativeImageEdit` recipes.

Keep that.

Potential optimization after externalization:

- cap history by operation count or estimated recipe bytes;
- coalesce continuous slider drags into one history entry;
- avoid pushing an entry for every pointer movement if the interaction can commit on gesture end.

Do not store rendered images in history.

---

# 9. Export

Final export path:

```text
source image
→ crop
→ filters
→ rotation/flip
→ text
→ resize
→ output codec
```

Rules:

- allocate one export canvas;
- validate pixel count before allocation;
- release references after completion;
- never keep export canvas in React state;
- no base64 round-trip unless an external API strictly requires it;
- print should reuse the same baked export path instead of separately rendering an edited screen tree.

Current implementation already follows most of this.

---

# 10. Toolbar

`ImageViewerToolbar.tsx` already uses the same:

```text
TBtn
Group
Sep
```

primitives used elsewhere.

Keep that.

Image is a persistent editing/viewing surface, so its top toolbar can remain visible while the image pane is active.

Do not force image controls into the Markdown/HTML text-action abstraction.

Share primitives, not action semantics.

---

# 11. Native image processing?

Do not move image editing native merely because Rust exists.

Current operations are cheap enough to preview in CSS and export in Canvas2D.

A native image backend becomes justified only if:

- very large image export blocks/crashes;
- additional codecs require native libraries;
- color-management requirements exceed browser canvas;
- measured memory peaks are lower with a native streaming pipeline.

If added, make it export-only first. Keep interactive state as the small recipe.

---

# 12. File plan

## Keep

```text
src/documents/image/ImageViewer.tsx
src/documents/image/ImageViewerShell.tsx
src/documents/image/ImageViewerStage.tsx
src/documents/image/ImageViewerToolbar.tsx
src/documents/image/nativeImageEdit.ts
src/documents/image/imageViewerState.ts
src/documents/image/useDecodedImageSwap.ts
src/documents/image/useImageSiblingPaging.ts
src/documents/image/imageSave.ts
```

## Keep nested-lazy

```text
src/documents/image/FabricTextOverlay.tsx
src/documents/image/ImageCropTool.tsx
```

## Existing external recipe owner

A small external per-document recipe owner:

```text
src/documents/image/imageEditStore.ts
```

Snapshots are not capped at a fixed count; they are cleared explicitly when tabs close (`1d84e7f5`).

Do not create an image “core” framework unless the store actually needs one.

---

# 13. Implementation order

## I0 — add observability (complete baseline)

Count and test:

- live ImageViewer instances;
- live decoded source images where observable;
- Fabric Canvas count;
- protected dirty image count;
- estimated dirty image recipe/history size.

Record representative RSS/heap externally through the shared benchmark harness.

## I1 — externalize `NativeImageEdit` (complete)

Recipe + undo/redo state moved out of `ImageViewer` (`51bc6bc0`); lossless retention beyond the former cap is proven by `1d84e7f5`.

## I2 — heavy-aware image eviction (complete)

Dirty image viewers can cold-unmount after recipe restore (`81641420`, `09b562e4`).

## I3 — verify Fabric lifetime (measurement-gated)

If Fabric remains loaded/interacting after leaving text tool and costs materially, narrow its mount lifetime.

Gate: run shared A–E resource scenarios with decoded-image, Fabric, and recipe residency. Next action: make no further image lifetime change unless those measurements show material cost.

## I4 — stop

Do not replace the image stack with a monolithic editor framework.

---

# 14. Acceptance

- opening an image does not load Fabric or crop dependencies;
- entering text loads at most one Fabric canvas;
- leaving/unmounting disposes Fabric;
- dirty image edits survive viewer cold-unmount;
- undo/redo stores recipes, not pixels;
- folder paging keeps only bounded decode state;
- Save/Print is the only path that allocates a full export canvas;
- export pixel cap prevents runaway allocation;
- opening image format does not pull PDF/DOCX/Markdown engines.

---

# 15. Final rule

**Keep the image model non-destructive and tiny. Spend bitmap/canvas memory only at the moment a visible or exported raster actually needs to exist.**
