import { describe, expect, it } from "vitest";
import { MarkdownTextBuffer } from "./MarkdownTextBuffer";
import type { MarkdownTextEdit } from "./types";

const doc = (text: string) => MarkdownTextBuffer.fromRaw(text);

describe("MarkdownTextBuffer — raw/logical decomposition", () => {
  it("materializes a large document within an input-frame budget", () => {
    const buffer = doc("line\r\n".repeat(30_000));
    const started = performance.now();
    expect(buffer.toRaw()).toHaveLength(180_000);
    expect(performance.now() - started).toBeLessThan(100);
  });

  it("returns the logical source itself for an all-LF document and memoizes the result", () => {
    const buffer = doc("﻿# a\n\nb\n");
    expect(buffer.toRaw()).toBe(buffer.logicalSource);
    expect(buffer.toRaw()).toBe(buffer.toRaw());
    const mixed = doc("a\nb\r\nc\rd");
    expect(mixed.toRaw()).toBe("a\nb\r\nc\rd");
    expect(mixed.toRaw()).toBe(mixed.toRaw());
  });

  it("still rejects a line-ending vector that does not match the logical newlines", () => {
    const buffer = MarkdownTextBuffer.fromParts({
      logicalSource: "a\nb\n",
      lineEndings: ["\n"],
      preferredLineEnding: "\n",
      hasBom: false,
    });
    expect(() => buffer.toRaw()).toThrow(/newline count mismatch/);
  });
});

describe("MarkdownTextBuffer — apply", () => {
  it("applies multiple non-overlapping edits in source order", () => {
    const buffer = doc("aaa bbb ccc");
    const edits: MarkdownTextEdit[] = [
      { from: 0, to: 3, insert: "AAA", inheritMode: "preserve" },
      { from: 4, to: 7, insert: "BBB", inheritMode: "preserve" },
      { from: 8, to: 11, insert: "CCC", inheritMode: "preserve" },
    ];
    const result = buffer.apply(edits);
    expect(result.buffer.toRaw()).toBe("AAA BBB CCC");
  });

  it("uses document ending for 'document' mode", () => {
    const buffer = doc("alpha\r\nbravo\r\n");
    const result = buffer.apply([{ from: 0, to: 0, insert: "X\nY\n", inheritMode: "document" }]);
    const insertedText = result.buffer.toRaw().slice(0, 4);
    expect(insertedText).toBe("X\r\nY");
  });

  it("uses parsed endings for 'preserve' mode", () => {
    const buffer = doc("alpha\nbravo\n");
    const result = buffer.apply([{ from: 0, to: 0, insert: "X\nY\n", inheritMode: "preserve" }]);
    expect(result.buffer.toRaw().startsWith("X\nY")).toBe(true);
  });

  it("uses 'inherit' mode to reuse removed endings", () => {
    const buffer = doc("alpha\r\nbravo\r\n");
    const result = buffer.apply([{ from: 0, to: 6, insert: "X\nY\nZ\n", inheritMode: "inherit" }]);
    // Two removed CRLFs supply two endings for the insertion.
    expect(result.buffer.toRaw().startsWith("X\r\nY\r\nZ")).toBe(true);
  });
});

describe("MarkdownTextBuffer — property tests", () => {
  it("inverse restores raw equality under random LF edits", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const random = mulberry32(seed);
      const initial = randomSentence(random, 80);
      const buffer = doc(initial);
      const edits = randomEdits(random, initial, 4);
      const result = buffer.apply(edits);
      const restored = result.buffer.applyResolved(result.inverse);
      expect(restored.toRaw()).toBe(initial);
      expect(restored.lineEndings).toEqual(buffer.lineEndings);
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

function randomSentence(random: () => number, maxLen: number): string {
  const len = Math.floor(random() * maxLen);
  const chars = "abcdefghijklmnop \n";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(random() * chars.length)];
  }
  return out;
}

function randomEdits(random: () => number, source: string, count: number): MarkdownTextEdit[] {
  const edits: MarkdownTextEdit[] = [];
  const used: Array<[number, number]> = [];
  let attempts = 0;
  while (edits.length < count && attempts < count * 8) {
    attempts++;
    const from = Math.floor(random() * (source.length + 1));
    const to = Math.min(
      source.length,
      from + Math.floor(random() * Math.max(1, source.length - from)),
    );
    const overlaps = used.some(([a, b]) => !(to <= a || from >= b));
    if (overlaps) continue;
    used.push([from, to]);
    edits.push({
      from,
      to,
      insert: "X",
      inheritMode: "preserve",
    });
  }
  edits.sort((a, b) => a.from - b.from || a.to - b.to);
  return edits;
}
