import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "./MarkdownDocumentCore";
import { diffLogicalMarkdown } from "./markdownLogicalDiff";
import { makeNearestNodeIdLookup, DIFF_BUDGET_MS } from "./MarkdownSourceAdapter";

describe("MarkdownSourceAdapter — diff utilities", () => {
  it("computes a minimal diff for a small change", () => {
    const edits = diffLogicalMarkdown("hello", "hello world");
    expect(edits.length).toBeGreaterThan(0);
  });

  it("diff budget constant is positive", () => {
    expect(DIFF_BUDGET_MS).toBeGreaterThan(0);
  });
});

describe("MarkdownSourceAdapter — nearestNodeId lookup", () => {
  it("returns the node id whose range contains the offset", () => {
    const map = {
      nodes: [
        { id: "a", range: { from: 0, to: 5 } },
        { id: "b", range: { from: 10, to: 20 } },
      ],
    };
    const lookup = makeNearestNodeIdLookup(map);
    expect(lookup(2)).toBe("a");
    expect(lookup(15)).toBe("b");
    expect(lookup(7)).toBeNull();
  });

  it("returns null for an empty node list", () => {
    const lookup = makeNearestNodeIdLookup({ nodes: [] });
    expect(lookup(0)).toBeNull();
  });
});

describe("MarkdownSourceAdapter — core interaction smoke", () => {
  it("create core, apply, snapshot reflects change", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "test",
      initialLogicalSource: "hello",
    });
    core.applyCommand({
      edits: [{ from: 5, to: 5, insert: " world", inheritMode: "preserve" }],
      origin: "source",
      label: "Typing",
    });
    expect(core.snapshot().logicalSource).toBe("hello world");
  });
});
