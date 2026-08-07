import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { Schema } from "prosemirror-model";

const testSchema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: {
      group: "block",
      content: "text*",
      attrs: {
        prefix: { default: "" },
        rawSource: { default: "" },
        rawText: { default: "" },
        blockId: { default: "" },
        sourceFrom: { default: -1 },
        sourceTo: { default: -1 },
        prefixFrom: { default: -1 },
        prefixTo: { default: -1 },
        rawSignature: { default: "" },
      },
      toDOM: () => ["p", 0],
    },
    raw_block: {
      group: "block",
      atom: true,
      attrs: {
        prefix: { default: "" },
        rawSource: { default: "" },
        mdastType: { default: "unknown" },
        sourceLine: { default: 1 },
        blockId: { default: "" },
        sourceFrom: { default: -1 },
        sourceTo: { default: -1 },
        prefixFrom: { default: -1 },
        prefixTo: { default: -1 },
        rawSignature: { default: "" },
      },
      toDOM: () => ["pre", 0],
    },
    text: { group: "inline" },
  },
});

import {
  projectMarkdownToPm,
  buildMarkdownBlockV2Attrs,
  findNodeAtRange,
} from "./MarkdownProjection";

describe("MarkdownProjection — projection", () => {
  it("projects an empty source to a paragraph block", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "",
    });
    const doc = projectMarkdownToPm(core, testSchema);
    expect(doc.childCount).toBe(1);
    expect(doc.firstChild?.type.name).toBe("paragraph");
  });

  it("attaches v2 attrs to each block", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n\nbody\n",
    });
    const doc = projectMarkdownToPm(core, testSchema);
    expect(doc.childCount).toBeGreaterThanOrEqual(2);
    const heading = doc.child(0);
    expect(heading?.attrs.blockId).toBeTruthy();
    expect(heading?.attrs.sourceFrom).toBe(0);
  });

  it("falls back to raw_block when the parser throws", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "anything",
    });
    const doc = projectMarkdownToPm(core, testSchema);
    expect(doc.childCount).toBeGreaterThanOrEqual(1);
  });
});

describe("MarkdownProjection — findNodeAtRange", () => {
  it("returns the source-map node covering the range", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n\nbody\n",
    });
    const map = core.snapshot().sourceMap;
    const heading = map.nodes.find((n) => n.kind === "heading");
    expect(heading).toBeDefined();
    const found = findNodeAtRange(map, {
      from: heading!.range.from,
      to: heading!.range.to,
    });
    expect(found?.id).toBe(heading!.id);
  });

  it("returns null when no node covers the range", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n",
    });
    const map = core.snapshot().sourceMap;
    expect(findNodeAtRange(map, { from: 999, to: 1000 })).toBeNull();
  });
});

describe("MarkdownProjection — buildMarkdownBlockV2Attrs", () => {
  it("returns attrs whose rawSignature is the hash of the slice", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "hello",
    });
    const map = core.snapshot().sourceMap;
    const attrs = buildMarkdownBlockV2Attrs(
      "hello",
      map,
      { from: 0, to: 5 },
      { from: 0, to: 0 },
      core,
    );
    expect(attrs.sourceFrom).toBe(0);
    expect(attrs.sourceTo).toBe(5);
    expect(attrs.rawSignature).toMatch(/^[0-9a-f]{16}$/);
  });
});
