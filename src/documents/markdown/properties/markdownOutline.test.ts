import { describe, expect, it } from "vitest";
import { buildMarkdownOutline, nearestOutlineNode } from "./markdownOutline";
import type { MarkdownSourceNode } from "../core/MarkdownSourceMap";

function heading(
  id: string,
  depth: 1 | 2 | 3 | 4 | 5 | 6,
  from: number,
  to: number,
  title: string,
): MarkdownSourceNode {
  return {
    id,
    kind: "heading",
    mdastType: "heading",
    parentId: null,
    topLevelIndex: 0,
    ordinal: 0,
    depth,
    headingId: id,
    range: { from, to },
    prefixRange: { from, to },
    rawHash: "0",
    semanticKey: title,
  };
}

describe("buildMarkdownOutline", () => {
  it("returns an empty list when there are no headings and no frontmatter", () => {
    const out = buildMarkdownOutline([], null);
    expect(out).toEqual([]);
  });

  it("includes the frontmatter node at the top when present", () => {
    const out = buildMarkdownOutline([], { id: "fm", range: { from: 0, to: 4 } });
    expect(out).toHaveLength(1);
    expect(out[0]!.kind).toBe("frontmatter");
  });

  it("nests headings by depth", () => {
    const headings = [
      heading("h1", 1, 0, 5, "H1"),
      heading("h2", 2, 5, 10, "H2"),
      heading("h3", 3, 10, 15, "H3"),
      heading("h1b", 1, 15, 20, "H1b"),
    ];
    const out = buildMarkdownOutline(headings, null);
    expect(out).toHaveLength(2);
    // h1 has one child (h2) which has one child (h3). The second
    // top-level heading (h1b) is sibling of h1.
    expect(out[0]!.children).toHaveLength(1);
    expect(out[0]!.children[0]!.children).toHaveLength(1);
  });
});

describe("nearestOutlineNode", () => {
  it("finds the heading containing the offset", () => {
    const headings = [heading("h1", 1, 0, 10, "H1"), heading("h2", 2, 10, 20, "H2")];
    const nodes = buildMarkdownOutline(headings, null);
    const found = nearestOutlineNode(nodes, 15);
    expect(found?.id).toBe("h2");
  });

  it("finds the nearest heading when offset is outside any range", () => {
    const headings = [heading("h1", 1, 0, 5, "H1")];
    const nodes = buildMarkdownOutline(headings, null);
    const found = nearestOutlineNode(nodes, 100);
    expect(found?.id).toBe("h1");
  });
});
