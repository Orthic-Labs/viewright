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
