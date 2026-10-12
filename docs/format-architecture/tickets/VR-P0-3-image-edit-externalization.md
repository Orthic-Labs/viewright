> Historical (2026-08-19). Current state: docs/FEATURES.md.

# VR-P0-3 — Externalize the image edit recipe

**Size:** medium
**Files:** `src/documents/image/ImageViewer.tsx`, a new store module in `src/documents/image/`
**Do not touch:** `nativeImageEdit.ts`'s recipe format, export behavior, the 50M export pixel guard

---

## Problem

`ImageViewer` owns its unsaved state in component-local refs:

```
src/documents/image/ImageViewer.tsx
  const [edit, setEdit]     = useState<NativeImageEdit>(...)   // the recipe
  const undoStackRef        = useRef<NativeImageEdit[]>([])
  const redoStackRef        = useRef<NativeImageEdit[]>([])
```

Unmounting the viewer therefore destroys unsaved edits, so an edited image tab can never be
cold-unmounted. It stays resident with its decoded bitmap for as long as it is open.

This is the cheapest way to make a heavyweight format evictable-while-dirty, because the
authoritative state is already a compact recipe — no bitmaps, no bulky snapshots. It is the
prerequisite for VR-P0-4.

## What to do

Move the recipe and its undo/redo history into a module-level store keyed by document path,
outside the React component, and have `ImageViewer` read from and write to that store instead of
owning the state.

Then mark the census entry as externalized. `ImageViewer` already registers itself:

```ts
// src/documents/image/ImageViewer.tsx — existing
updateResource(censusRef.current, { dirty: edited, stateExternalized: false });
```

Change `stateExternalized` to `true` **only once remount provably restores the exact recipe and
history** — that ordering is the point of the ticket, not a detail.

Requirements:

- remount restores the recipe, the undo stack, and the redo stack exactly;
- closing a tab for good clears its entry, so the store cannot grow without bound
  (`markdownResourceLifecycle.ts` has a bounded-map pattern worth copying);
- no bitmaps or pixel data in the store — recipes only (resource contract §6.4).

## Acceptance

The acceptance harness already exists:
`src/documents/image/imageEvictability.acceptance.test.tsx`

It contains a tripwire written as `it.fails(...)`, which passes today and **fails once your change
lands**. That is the signal the ticket is done.

1. Implement the externalization.
2. `pnpm vitest run src/documents/image/imageEvictability.acceptance.test.tsx` — the tripwire now
   fails, because the image is no longer pinned.
3. Flip that one `it.fails` to `it`. Change nothing else in the file: not the assertions, not the
   other two tests.
4. Re-run — all three pass.
5. Add a test proving remount restores recipe + undo + redo exactly. Unmount, remount, then undo
   back through the pre-unmount history.
6. `pnpm vitest run src/documents/image/` and `pnpm typecheck` clean.
7. Manual check: edit an image, switch to another tab and back, confirm the edits and undo history
   survive; save and confirm the exported file matches.

**Do not** flip the tripwire before the implementation works. It is the only thing distinguishing
"done" from "claimed done".

## Out of scope

DOCX hibernation, the mount policy change itself (VR-P0-4), Fabric lifetime tuning.
