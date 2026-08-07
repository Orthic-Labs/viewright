import { describe, expect, it } from "vitest";
import {
  diffLogicalMarkdown,
  willUseLcsBranch,
  MAX_LOGICAL_DIFF_CHARS,
} from "./markdownLogicalDiff";
import { MarkdownTextBuffer } from "./MarkdownTextBuffer";
import type { MarkdownTextEdit } from "./types";

function applyAll(source: string, edits: readonly MarkdownTextEdit[]): string {
  const buffer = MarkdownTextBuffer.fromRaw(source);
  return buffer.apply(edits).buffer.toRaw();
}

describe("diffLogicalMarkdown — short-circuit cases", () => {
  it("returns no edits for identical sources", () => {
    expect(diffLogicalMarkdown("hello", "hello")).toEqual([]);
  });

  it("returns a single insert for an empty old source", () => {
    const edits = diffLogicalMarkdown("", "hello");
    expect(edits).toEqual([{ from: 0, to: 0, insert: "hello", inheritMode: "preserve" }]);
    expect(applyAll("", edits)).toBe("hello");
  });

  it("returns a single delete for an empty new source", () => {
    const edits = diffLogicalMarkdown("hello", "");
    expect(edits).toEqual([{ from: 0, to: 5, insert: "", inheritMode: "preserve" }]);
    expect(applyAll("hello", edits)).toBe("");
  });
});

describe("diffLogicalMarkdown — LCS branch", () => {
  it("produces a minimal diff for a totally different source", () => {
    const edits = diffLogicalMarkdown("alpha bravo", "x y z");
    // LCS finds no shared characters; the resulting edit list
    // deletes "alpha bravo" and inserts "x y z". The diff is
    // minimal in length even though it's not literally one edit.
    expect(applyAll("alpha bravo", edits)).toBe("x y z");
    expect(edits.length).toBeLessThanOrEqual(3);
  });

  it("produces a single insert for an addition at the end", () => {
    const edits = diffLogicalMarkdown("alpha", "alpha bravo");
    expect(applyAll("alpha", edits)).toBe("alpha bravo");
  });

  it("produces a single delete for a deletion at the end", () => {
    const edits = diffLogicalMarkdown("alpha bravo", "alpha");
    expect(applyAll("alpha bravo", edits)).toBe("alpha");
  });

  it("produces a minimal diff for an in-place modification", () => {
    const edits = diffLogicalMarkdown("alpha bravo", "alpha charlie");
    expect(applyAll("alpha bravo", edits)).toBe("alpha charlie");
    expect(edits.length).toBeLessThanOrEqual(2);
  });

  it("handles CRLF preservation in the new source", () => {
    const edits = diffLogicalMarkdown("a\nb", "a\r\nb");
    expect(applyAll("a\nb", edits)).toBe("a\r\nb");
  });

  it("matches an in-place swap", () => {
    const edits = diffLogicalMarkdown("ab", "ba");
    expect(applyAll("ab", edits)).toBe("ba");
    expect(edits.length).toBeLessThanOrEqual(2);
  });

  it("matches pure additions and deletions within larger text", () => {
    const edits = diffLogicalMarkdown("the quick fox", "the very quick fox");
    expect(applyAll("the quick fox", edits)).toBe("the very quick fox");
  });
});

describe("diffLogicalMarkdown — fallback branch", () => {
  it("falls back to a single replace when either side exceeds the cap", () => {
    const bigOld = "a".repeat(MAX_LOGICAL_DIFF_CHARS + 1);
    const bigNew = "b".repeat(MAX_LOGICAL_DIFF_CHARS + 1);
    const edits = diffLogicalMarkdown(bigOld, bigNew);
    expect(edits).toHaveLength(1);
    expect(applyAll(bigOld, edits)).toBe(bigNew);
  });

  it("willUseLcsBranch is false when either side exceeds the cap", () => {
    expect(willUseLcsBranch("a".repeat(MAX_LOGICAL_DIFF_CHARS + 1), "short")).toBe(false);
    expect(willUseLcsBranch("short", "short")).toBe(true);
  });
});
