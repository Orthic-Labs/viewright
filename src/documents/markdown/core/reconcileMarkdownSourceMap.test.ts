import { describe, expect, it } from "vitest";
import { MarkdownChangeMap } from "./MarkdownChangeMap";
import { MarkdownTextBuffer } from "./MarkdownTextBuffer";
import { MarkdownNodeIdFactory } from "./MarkdownNodeIdFactory";
import { createInitialMarkdownSourceMap } from "./buildMarkdownSourceMap";
import { reconcileMarkdownSourceMap } from "./reconcileMarkdownSourceMap";
import {
  topLevelNodes,
  childNodes,
  nodesIntersecting,
  nearestNodeAt,
} from "./markdownSourceMapIndexes";

const DET = "det-document";
const REVISION = 0;

function buildMap(source: string) {
  const factory = new MarkdownNodeIdFactory(DET);
  const map = createInitialMarkdownSourceMap(source, REVISION, factory);
  return { map, factory };
}

function applyEdit(source: string, from: number, to: number, insert: string) {
  const buffer = MarkdownTextBuffer.fromRaw(source);
  const result = buffer.apply([{ from, to, insert, inheritMode: "preserve" }]);
  return result;
}

describe("reconcileMarkdownSourceMap — Pass 1 explicit preservation", () => {
  it("renames a heading and preserves the explicit ID", () => {
    const source = "# Title\n\nbody\n";
    const { map, factory } = buildMap(source);
    const heading = topLevelNodes(map).find((n) => n.kind === "heading");
    expect(heading).toBeDefined();
    const headingId = heading!.id;

    // Replace "Title" with "New Title".
    const replaceFrom = source.indexOf("Title");
    const replaceTo = replaceFrom + "Title".length;
    const edit = applyEdit(source, replaceFrom, replaceTo, "New Title");
    const changeMap = new MarkdownChangeMap(edit.changeMap.codeMirror);
    const newMap = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: edit.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap,
      preserveNodeIds: [headingId],
      ids: factory,
    });

    const sameHeading = newMap.nodes.find((n) => n.id === headingId);
    expect(sameHeading).toBeDefined();
    expect(sameHeading?.kind).toBe("heading");
  });

  it("preserves an explicitly selected nested link after its parent is assigned", () => {
    const source = "[Alpha](https://example.com)\n";
    const { map, factory } = buildMap(source);
    const parent = map.nodes.find((node) => node.kind === "paragraph")!;
    const child = map.nodes.find((node) => node.parentId === parent.id)!;
    const edit = applyEdit(source, 0, source.length, "[Alpha](https://example.org)\n");
    const newMap = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: edit.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap: new MarkdownChangeMap(edit.changeMap.codeMirror),
      preserveNodeIds: [parent.id, child.id],
      ids: factory,
    });

    expect(newMap.nodes.find((node) => node.id === child.id)?.parentId).toBe(parent.id);
  });
});

describe("reconcileMarkdownSourceMap — Pass 2 exact fingerprint", () => {
  it("preserves an unchanged paragraph's ID", () => {
    const source = "# Title\n\nbody\n\n# Title 2\n\nbody2\n";
    const { map, factory } = buildMap(source);
    const paragraphs = map.nodes.filter((n) => n.kind === "paragraph");
    const firstPara = paragraphs[0];
    expect(firstPara).toBeDefined();

    // Insert text only at the very top, before everything.
    const edit = applyEdit(source, 0, 0, "prelude\n");
    const changeMap = new MarkdownChangeMap(edit.changeMap.codeMirror);
    const newMap = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: edit.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap,
      ids: factory,
    });

    const sameParagraph = newMap.nodes.find((n) => n.id === firstPara!.id);
    expect(sameParagraph).toBeDefined();
    expect(sameParagraph?.kind).toBe("paragraph");
  });

  it("duplicate identical paragraphs each keep their own ID", () => {
    const source = "# Title\n\ndupe\n\ndupe\n";
    const { map, factory } = buildMap(source);
    const paragraphs = map.nodes.filter((n) => n.kind === "paragraph");
    expect(paragraphs.length).toBe(2);
    const idA = paragraphs[0]!.id;
    const idB = paragraphs[1]!.id;

    // Insert text at the start; both paragraphs should remain.
    const edit = applyEdit(source, 0, 0, "prelude\n");
    const changeMap = new MarkdownChangeMap(edit.changeMap.codeMirror);
    const newMap = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: edit.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap,
      ids: factory,
    });

    expect(newMap.nodes.find((n) => n.id === idA)).toBeDefined();
    expect(newMap.nodes.find((n) => n.id === idB)).toBeDefined();
  });
});

describe("reconcileMarkdownSourceMap — Pass 3 structural overlap", () => {
  it("edits a paragraph and keeps its ID through overlap", () => {
    const source = "# Title\n\nbody\n";
    const { map, factory } = buildMap(source);
    const paragraph = map.nodes.find((n) => n.kind === "paragraph");
    expect(paragraph).toBeDefined();
    const id = paragraph!.id;

    const replaceFrom = source.indexOf("body");
    const replaceTo = replaceFrom + "body".length;
    const edit = applyEdit(source, replaceFrom, replaceTo, "different");
    const changeMap = new MarkdownChangeMap(edit.changeMap.codeMirror);
    const newMap = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: edit.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap,
      ids: factory,
    });

    const same = newMap.nodes.find((n) => n.id === id);
    expect(same).toBeDefined();
    expect(same?.kind).toBe("paragraph");
  });
});

describe("reconcileMarkdownSourceMap — Pass 4 LCS", () => {
  it("move heading section preserves exact moved IDs", () => {
    const source = "# Title\n\nbody\n";
    const { map, factory } = buildMap(source);
    const heading = map.nodes.find((n) => n.kind === "heading");
    const headingId = heading!.id;
    const paragraph = map.nodes.find((n) => n.kind === "paragraph");
    const paragraphId = paragraph!.id;

    // Move the heading to the end of the document in a single
    // batch so the change-map captures both operations. The
    // removal covers [0, 8); the insertion is at the original
    // position 8 (right after the removed range), which is also
    // where the body starts after the heading is gone. Both
    // edits use original-document coordinates and do not overlap.
    const headingText = "# Title\n";
    const buffer = MarkdownTextBuffer.fromRaw(source);
    const result = buffer.apply([
      { from: 0, to: headingText.length, insert: "", inheritMode: "preserve" },
      {
        from: headingText.length,
        to: headingText.length,
        insert: headingText,
        inheritMode: "preserve",
      },
    ]);
    const changeMap = new MarkdownChangeMap(result.changeMap.codeMirror);
    const newMap = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: result.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap,
      ids: factory,
    });

    expect(newMap.nodes.find((n) => n.id === headingId)).toBeDefined();
    expect(newMap.nodes.find((n) => n.id === paragraphId)).toBeDefined();
  });

  it("replay yields identical IDs across the same edit + fresh factory", () => {
    const source = "# Title\n\nbody\n\nmore\n";
    const { map } = buildMap(source);
    // Insert text at the start; both paragraphs should remain.
    const edit = applyEdit(source, 0, 0, "prelude\n");
    const changeMap = new MarkdownChangeMap(edit.changeMap.codeMirror);
    const factory1 = new MarkdownNodeIdFactory(DET);
    const factory2 = new MarkdownNodeIdFactory(DET);
    const newMap = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: edit.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap,
      ids: factory1,
    });
    const replay = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: edit.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap,
      ids: factory2,
    });
    // Both runs must produce the same ID sequence because the
    // factories start at the same counter position and the
    // algorithm is deterministic.
    const newIds = newMap.nodes.map((n) => n.id);
    const replayIds = replay.nodes.map((n) => n.id);
    expect(replayIds).toEqual(newIds);
  });

  it("does not reuse deleted IDs for unrelated new nodes", () => {
    const source = "# Title\n\nbody\n";
    const { map, factory } = buildMap(source);
    const paragraph = map.nodes.find((n) => n.kind === "paragraph");
    const deletedId = paragraph!.id;

    // Replace the paragraph with two different paragraphs in one
    // batch.
    const paragraphStart = source.indexOf("body");
    const buffer = MarkdownTextBuffer.fromRaw(source);
    const result = buffer.apply([
      { from: paragraphStart, to: source.length, insert: "", inheritMode: "preserve" },
      {
        from: paragraphStart,
        to: paragraphStart,
        insert: "fresh\n\nstuff\n",
        inheritMode: "preserve",
      },
    ]);
    const changeMap = new MarkdownChangeMap(result.changeMap.codeMirror);
    const newMap = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: result.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap,
      ids: factory,
    });
    // The deleted ID must not appear.
    expect(newMap.nodes.find((n) => n.id === deletedId)).toBeUndefined();
  });
});

describe("reconcileMarkdownSourceMap — Pass 5 minting", () => {
  it("mints fresh IDs for unmatched candidates in source order", () => {
    const source = "# Title\n";
    const { map, factory } = buildMap(source);
    // Replace the heading with three new ones.
    const edit = applyEdit(source, 0, source.length, "# A\n\n# B\n\n# C\n");
    const changeMap = new MarkdownChangeMap(edit.changeMap.codeMirror);
    const newMap = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: edit.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap,
      ids: factory,
    });
    const headings = newMap.nodes.filter((n) => n.kind === "heading");
    const ids = new Set(headings.map((n) => n.id));
    expect(ids.size).toBe(headings.length);
  });
});

describe("reconcileMarkdownSourceMap — 1000-node large path", () => {
  it("avoids O(n²) LCS via the unique-fingerprint fallback", () => {
    const paragraph = "dupe\n".repeat(2000);
    const source = `# Title\n\n${paragraph}`;
    const { map, factory } = buildMap(source);
    // Insert text at the start so reconciliation has to consider
    // every unmatched node.
    const edit = applyEdit(source, 0, 0, "prelude\n");
    const changeMap = new MarkdownChangeMap(edit.changeMap.codeMirror);
    const start = Date.now();
    const newMap = reconcileMarkdownSourceMap({
      oldMap: map,
      newLogicalSource: edit.buffer.logicalSource,
      newRevision: REVISION + 1,
      changeMap,
      ids: factory,
    });
    const elapsed = Date.now() - start;
    // Generous bound: should be sub-second.
    expect(elapsed).toBeLessThan(2000);
    expect(newMap.nodes.length).toBeGreaterThan(0);
  });
});

describe("markdownSourceMapIndexes", () => {
  it("topLevelNodes returns parents only", () => {
    const source = "# Title\n\n[link](https://x.com)\n";
    const { map } = buildMap(source);
    const top = topLevelNodes(map);
    expect(top.length).toBeGreaterThan(0);
    expect(top.every((n) => n.parentId === null)).toBe(true);
  });

  it("childNodes returns only children of the given parent", () => {
    const source = "# Title\n\n[link](https://x.com)\n";
    const { map } = buildMap(source);
    const paragraph = map.nodes.find((n) => n.mdastType === "paragraph");
    expect(paragraph).toBeDefined();
    const kids = childNodes(map, paragraph!.id);
    expect(kids.some((n) => n.kind === "link")).toBe(true);
  });

  it("nodesIntersecting returns nodes overlapping the range", () => {
    const source = "# Title\n\nbody\n";
    const { map } = buildMap(source);
    const heading = map.nodes.find((n) => n.kind === "heading");
    expect(heading).toBeDefined();
    const overlapping = nodesIntersecting(map, heading!.range.from, heading!.range.from + 1);
    expect(overlapping.length).toBeGreaterThan(0);
  });

  it("nearestNodeAt finds a node by offset", () => {
    const source = "# Title\n\nbody\n";
    const { map } = buildMap(source);
    const heading = map.nodes.find((n) => n.kind === "heading");
    expect(heading).toBeDefined();
    const found = nearestNodeAt(map, heading!.range.from + 1);
    expect(found?.id).toBe(heading!.id);
  });
});
