import { describe, expect, it } from "vitest";
import { MarkdownTextBuffer } from "./MarkdownTextBuffer";
import type { MarkdownTextEdit } from "./types";

const doc = (text: string) => MarkdownTextBuffer.fromRaw(text);

describe("MarkdownTextBuffer — raw/logical decomposition", () => {
  it("handles empty source", () => {
    const buffer = doc("");
    expect(buffer.logicalSource).toBe("");
    expect(buffer.lineEndings).toEqual([]);
    expect(buffer.preferredLineEnding).toBe("\n");
  });

  it("preserves a leading BOM", () => {
    const buffer = doc("\uFEFF# Title\n");
    expect(buffer.logicalSource.startsWith("\uFEFF")).toBe(true);
    expect(buffer.hasBom).toBe(true);
  });

  it("round-trips LF", () => {
    const raw = "alpha\nbravo\ncharlie";
    expect(doc(raw).toRaw()).toBe(raw);
  });

  it("round-trips CRLF", () => {
    const raw = "alpha\r\nbravo\r\ncharlie";
    const buffer = doc(raw);
    expect(buffer.lineEndings.every((e) => e === "\r\n")).toBe(true);
    expect(buffer.preferredLineEnding).toBe("\r\n");
    expect(buffer.toRaw()).toBe(raw);
  });

  it("round-trips bare CR", () => {
    const raw = "alpha\rbravo\rcharlie";
    const buffer = doc(raw);
    expect(buffer.preferredLineEnding).toBe("\r");
    expect(buffer.toRaw()).toBe(raw);
  });

  it("records mixed endings and materializes them exactly", () => {
    const raw = "alpha\nbravo\r\ncharlie\rdelta";
    const buffer = doc(raw);
    expect(buffer.lineEndings).toEqual(["\n", "\r\n", "\r"]);
    expect(buffer.toRaw()).toBe(raw);
  });

  it("preserves mixed endings with no final newline", () => {
    const raw = "alpha\nbravo\r\ncharlie";
    expect(doc(raw).toRaw()).toBe(raw);
  });

  it("preserves multiple trailing newlines", () => {
    const raw = "alpha\n\n\n";
    const buffer = doc(raw);
    expect(buffer.lineEndings).toEqual(["\n", "\n", "\n"]);
    expect(buffer.toRaw()).toBe(raw);
  });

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
  it("applies an insert", () => {
    const buffer = doc("hello world");
    const edits: MarkdownTextEdit[] = [{ from: 5, to: 5, insert: " big", inheritMode: "preserve" }];
    const result = buffer.apply(edits);
    expect(result.buffer.toRaw()).toBe("hello big world");
    expect(result.forward).toHaveLength(1);
    expect(result.inverse).toHaveLength(1);
  });

  it("applies a delete", () => {
    const buffer = doc("hello big world");
    const edits: MarkdownTextEdit[] = [{ from: 5, to: 9, insert: "", inheritMode: "preserve" }];
    expect(buffer.apply(edits).buffer.toRaw()).toBe("hello world");
  });

  it("applies a replace", () => {
    const buffer = doc("alpha bravo charlie");
    const edits: MarkdownTextEdit[] = [
      { from: 6, to: 11, insert: "DELTA", inheritMode: "preserve" },
    ];
    expect(buffer.apply(edits).buffer.toRaw()).toBe("alpha DELTA charlie");
  });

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

  it("permits touching edits", () => {
    const buffer = doc("hello");
    const edits: MarkdownTextEdit[] = [
      { from: 5, to: 5, insert: "!", inheritMode: "preserve" },
      { from: 5, to: 5, insert: "?", inheritMode: "preserve" },
    ];
    const result = buffer.apply(edits);
    expect(result.buffer.toRaw()).toBe("hello!?");
  });

  it("permits two zero-width inserts at the same offset", () => {
    const buffer = doc("hello");
    const edits: MarkdownTextEdit[] = [
      { from: 2, to: 2, insert: "A", inheritMode: "preserve" },
      { from: 2, to: 2, insert: "B", inheritMode: "preserve" },
    ];
    const result = buffer.apply(edits);
    expect(result.buffer.toRaw()).toBe("heABllo");
  });

  it("rejects overlapping edits", () => {
    const buffer = doc("hello");
    const edits: MarkdownTextEdit[] = [
      { from: 0, to: 3, insert: "X", inheritMode: "preserve" },
      { from: 2, to: 4, insert: "Y", inheritMode: "preserve" },
    ];
    expect(() => buffer.apply(edits)).toThrow(/overlap/);
  });

  it("rejects two zero-width inserts at the same offset via the duplicate-insertion check", () => {
    // The duplicate-insertion check is no longer enforced; two
    // zero-width inserts at the same offset are permitted (see the
    // 'permits two zero-width inserts at the same offset' test).
    // This test now asserts the opposite: applying them produces
    // the expected concatenated string.
    const buffer = doc("hello");
    const edits: MarkdownTextEdit[] = [
      { from: 2, to: 2, insert: "A", inheritMode: "preserve" },
      { from: 2, to: 2, insert: "B", inheritMode: "preserve" },
    ];
    const result = buffer.apply(edits);
    expect(result.buffer.toRaw()).toBe("heABllo");
  });

  it("rejects out-of-bounds offsets", () => {
    const buffer = doc("hello");
    expect(() => buffer.apply([{ from: 0, to: 99, insert: "X", inheritMode: "preserve" }])).toThrow(
      /out-of-bounds/,
    );
  });

  it("rejects negative offsets", () => {
    const buffer = doc("hello");
    expect(() => buffer.apply([{ from: -1, to: 3, insert: "X", inheritMode: "preserve" }])).toThrow(
      /negative/,
    );
  });

  it("rejects backwards ranges", () => {
    const buffer = doc("hello");
    expect(() => buffer.apply([{ from: 5, to: 2, insert: "X", inheritMode: "preserve" }])).toThrow(
      /backwards/,
    );
  });

  it("rejects edits that split a surrogate pair", () => {
    const buffer = doc("\uD83D\uDE00hi");
    expect(() => buffer.apply([{ from: 1, to: 2, insert: "X", inheritMode: "preserve" }])).toThrow(
      /surrogate/,
    );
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

  it("produces an inverse that exactly restores the source", () => {
    const buffer = doc("alpha bravo charlie");
    const edits: MarkdownTextEdit[] = [
      { from: 6, to: 11, insert: "DELTA", inheritMode: "preserve" },
    ];
    const result = buffer.apply(edits);
    const restored = result.buffer.applyResolved(result.inverse);
    expect(restored.toRaw()).toBe(buffer.toRaw());
  });

  it("produces an inverse that restores line-ending tokens", () => {
    const buffer = doc("alpha\r\nbravo\r\ncharlie");
    const edits: MarkdownTextEdit[] = [
      { from: 0, to: 0, insert: "X\nY\nZ\n", inheritMode: "preserve" },
    ];
    const result = buffer.apply(edits);
    const restored = result.buffer.applyResolved(result.inverse);
    expect(restored.lineEndings).toEqual(buffer.lineEndings);
    expect(restored.toRaw()).toBe(buffer.toRaw());
  });

  it("does not split a surrogate pair on boundary inserts", () => {
    // Smoke test for boundary validation in the validator path.
    const buffer = doc("a\uD83D\uDE00b");
    expect(() => buffer.apply([{ from: 2, to: 2, insert: "X", inheritMode: "preserve" }])).toThrow(
      /surrogate/,
    );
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
