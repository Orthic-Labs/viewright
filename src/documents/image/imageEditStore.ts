import type { NativeImageEdit } from "./nativeImageEdit";

export interface ImageEditSnapshot {
  readonly edit: NativeImageEdit;
  readonly undo: readonly NativeImageEdit[];
  readonly redo: readonly NativeImageEdit[];
}

const snapshots = new Map<string, ImageEditSnapshot>();

function key(path: string): string {
  return path;
}

export function getImageEditSnapshot(path: string): ImageEditSnapshot | undefined {
  const k = key(path);
  const entry = snapshots.get(k);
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
