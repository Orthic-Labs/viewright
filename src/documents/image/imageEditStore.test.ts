import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initialNativeImageEdit, type NativeImageEdit } from "./nativeImageEdit";
import {
  clearImageEditSnapshot,
  getImageEditSnapshot,
  getImageEditStoreSizeForTests,
  resetImageEditStoreForTests,
  setImageEditSnapshot,
  type ImageEditSnapshot,
} from "./imageEditStore";

function snapshotFor(index: number): ImageEditSnapshot {
  const edit: NativeImageEdit = initialNativeImageEdit();
  edit.text = [
    {
      id: `text-${index}`,
      text: `dirty image ${index}`,
      x: index,
      y: index,
      width: 100,
      size: 16,
      color: "#000000",
      bold: false,
      angle: 0,
    },
  ];
  return { edit, undo: [initialNativeImageEdit()], redo: [] };
}

describe("image edit snapshot store", () => {
  beforeEach(resetImageEditStoreForTests);
  afterEach(resetImageEditStoreForTests);

  it("retains every dirty snapshot beyond the former capacity", () => {
    const expected = new Map<string, ImageEditSnapshot>();

    for (let index = 0; index < 80; index += 1) {
      const path = `/images/dirty-${index}.png`;
      const snapshot = snapshotFor(index);
      expected.set(path, snapshot);
      setImageEditSnapshot(path, snapshot);
    }

    expect(getImageEditStoreSizeForTests()).toBe(expected.size);
    for (const [path, snapshot] of expected) {
      expect(getImageEditSnapshot(path)).toEqual(snapshot);
    }
  });

  it("clears snapshots explicitly when their image tabs close", () => {
    const paths = ["/images/first.png", "/images/second.png"];
    paths.forEach((path, index) => setImageEditSnapshot(path, snapshotFor(index)));

    clearImageEditSnapshot(paths[0]);
    expect(getImageEditSnapshot(paths[0])).toBeUndefined();
    expect(getImageEditSnapshot(paths[1])).toBeDefined();
    expect(getImageEditStoreSizeForTests()).toBe(1);

    clearImageEditSnapshot(paths[1]);
    expect(getImageEditStoreSizeForTests()).toBe(0);
  });
});
