import { describe, expect, it } from "vitest";
import { ChangeSet } from "@codemirror/state";
import { MarkdownChangeMap } from "./MarkdownChangeMap";

function makeMap(
  oldLength: number,
  edits: Array<{ from: number; to: number; insert: string }>,
): MarkdownChangeMap {
  return new MarkdownChangeMap(ChangeSet.of(edits, oldLength));
}

describe("MarkdownChangeMap — position mapping", () => {
  it("maps a position before any change unchanged", () => {
    const map = makeMap(10, [{ from: 4, to: 6, insert: "abcd" }]);
    expect(map.mapPos(2)).toBe(2);
  });

  it("maps a position after all changes with accumulated delta", () => {
    const map = makeMap(10, [{ from: 4, to: 6, insert: "abcd" }]);
    // pos=8 is past toA=6; delta = +2 → 10.
    expect(map.mapPos(8)).toBe(10);
  });

  it("maps a position inside a replaced range to the replacement start (assoc=-1)", () => {
    const map = makeMap(10, [{ from: 4, to: 6, insert: "abcd" }]);
    expect(map.mapPos(5, -1)).toBe(4);
  });

  it("maps a position inside a replaced range to the replacement end (assoc=+1)", () => {
    const map = makeMap(10, [{ from: 4, to: 6, insert: "abcd" }]);
    expect(map.mapPos(5, 1)).toBe(8);
  });

  it("maps a boundary to the start of the next change", () => {
    const map = makeMap(20, [{ from: 5, to: 8, insert: "abcd" }]);
    expect(map.mapPos(8, -1)).toBe(9);
    expect(map.mapPos(8, 1)).toBe(9);
  });

  it("handles a pure insertion at offset 0", () => {
    const map = makeMap(5, [{ from: 0, to: 0, insert: "abcd" }]);
    expect(map.mapPos(0, -1)).toBe(0);
    expect(map.mapPos(0, 1)).toBe(4);
    expect(map.mapPos(3)).toBe(7);
  });

  it("handles a pure deletion", () => {
    const map = makeMap(10, [{ from: 3, to: 7, insert: "" }]);
    expect(map.mapPos(2)).toBe(2);
    expect(map.mapPos(5, -1)).toBe(3);
    expect(map.mapPos(5, 1)).toBe(3);
    expect(map.mapPos(9)).toBe(5);
  });

  it("maps multiple changes in order", () => {
    const map = makeMap(20, [
      { from: 2, to: 4, insert: "ab" },
      { from: 10, to: 12, insert: "ab" },
    ]);
    expect(map.mapPos(1)).toBe(1);
    // pos=11 falls inside the second change (fromA=10, toA=12). With
    // assoc=-1, map to fromB of change 2 = 10.
    expect(map.mapPos(11, -1)).toBe(10);
    // With assoc=+1, map to toB of change 2 = 12.
    expect(map.mapPos(11, 1)).toBe(12);
  });

  it("mapRange returns deleted for fully replaced ranges", () => {
    const map = makeMap(10, [{ from: 4, to: 6, insert: "abcd" }]);
    const result = map.mapRange(5, 6);
    expect(result.deleted).toBe(true);
  });

  it("touchesRange returns cover when fully covered", () => {
    const map = makeMap(10, [{ from: 4, to: 8, insert: "abcdefgh" }]);
    expect(map.touchesRange(5, 7)).toBe("cover");
  });

  it("touchesRange returns true when partially covered", () => {
    const map = makeMap(10, [{ from: 4, to: 8, insert: "abcdefgh" }]);
    expect(map.touchesRange(2, 5)).toBe(true);
    expect(map.touchesRange(0, 1)).toBe(false);
  });

  it("agrees with CodeMirror ChangeSet on LF-only randomized cases", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const random = mulberry32(seed);
      const oldText = "abcdefghijklmnop";
      const insertText = randomInsert(random);
      const from = Math.floor(random() * oldText.length);
      const to = from + Math.floor(random() * (oldText.length - from));
      const map = makeMap(oldText.length, [{ from, to, insert: insertText }]);
      const cs = ChangeSet.of({ from, to, insert: insertText }, oldText.length);
      for (let pos = 0; pos <= oldText.length; pos++) {
        expect(map.mapPos(pos, -1)).toBe(cs.mapPos(pos, -1));
        expect(map.mapPos(pos, 1)).toBe(cs.mapPos(pos, 1));
      }
    }
  });

  it("summary form serializes change ranges correctly", () => {
    const map = makeMap(10, [
      { from: 1, to: 3, insert: "abc" },
      { from: 6, to: 6, insert: "x" },
    ]);
    const summary = map.summary;
    expect(summary.changes.length).toBe(2);
    expect(summary.changes[0]).toEqual({ fromA: 1, toA: 3, fromB: 1, toB: 4 });
    expect(summary.changes[1]).toEqual({ fromA: 6, toA: 6, fromB: 7, toB: 8 });
  });

  it("reports the mapped new length after replacement", () => {
    const map = makeMap(10, [{ from: 4, to: 6, insert: "abcd" }]);
    expect(map.oldLength).toBe(10);
    expect(map.newLength).toBe(12);
    expect(map.summary.newLength).toBe(12);
  });
});

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInsert(random: () => number): string {
  const len = 1 + Math.floor(random() * 5);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(97 + Math.floor(random() * 26));
  }
  return out;
}
