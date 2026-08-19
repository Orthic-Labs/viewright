import type { NativeImageEdit } from "./nativeImageEdit";

export interface ImageEditSnapshot {
  readonly edit: NativeImageEdit;
  readonly undo: readonly NativeImageEdit[];
  readonly redo: readonly NativeImageEdit[];
}

const snapshots = new Map<string, ImageEditSnapshot>();
const IMAGE_EDIT_STORE_MAX = 64;

function key(path: string): string {
  return path;
}

export function getImageEditSnapshot(path: string): ImageEditSnapshot | undefined {
  const k = key(path);
  const entry = snapshots.get(k);
  if (entry) {
    // LRU: move to end on access
    snapshots.delete(k);
    snapshots.set(k, entry);
  }
  return entry ? { edit: entry.edit, undo: [...entry.undo], redo: [...entry.redo] } : undefined;
}

export function setImageEditSnapshot(path: string, snapshot: ImageEditSnapshot): void {
  const k = key(path);
  snapshots.delete(k);
  snapshots.set(k, {
    edit: snapshot.edit,
    undo: [...snapshot.undo],
    redo: [...snapshot.redo],
  });
  if (snapshots.size > IMAGE_EDIT_STORE_MAX) {
    const oldest = snapshots.keys().next().value as string | undefined;
    if (oldest !== undefined) snapshots.delete(oldest);
  }
}

export function clearImageEditSnapshot(path: string): void {
  snapshots.delete(key(path));
}

export function resetImageEditStoreForTests(): void {
  snapshots.clear();
}

// INTERNAL: for diagnostics, not part of contract
export function getImageEditStoreSizeForTests(): number {
  return snapshots.size;
}
