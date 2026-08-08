import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { Schema, type Node as ProseMirrorNode } from "prosemirror-model";
import { applyCoreCommitToPm, commitPmTransactionToCore } from "./pmProjectionSync";

const schema = new Schema({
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
    heading: {
      group: "block",
      content: "text*",
      attrs: {
        prefix: { default: "" },
        rawSource: { default: "" },
        rawText: { default: "" },
        level: { default: 1 },
        blockId: { default: "" },
        sourceFrom: { default: -1 },
        sourceTo: { default: -1 },
        prefixFrom: { default: -1 },
        prefixTo: { default: -1 },
        rawSignature: { default: "" },
      },
      toDOM: () => ["h1", 0],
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

describe("pmProjectionSync — applyCoreCommitToPm", () => {
  it("rebuilds the PM doc from a fresh core", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n\nbody\n",
    });
    const doc = applyCoreCommitToPm(core, schema);
    expect(doc.childCount).toBeGreaterThanOrEqual(2);
  });
});

describe("pmProjectionSync — commitPmTransactionToCore", () => {
  it("commits a single-block edit", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n\nbody\n",
    });
    const before = applyCoreCommitToPm(core, schema);
    const heading = before.child(0)!;
    const edited = schema.nodes.heading.create(
      { ...heading.attrs, rawText: "New Title" },
      schema.text("New Title"),
    );
    const after = schema.nodes.doc.create({}, [edited, before.child(1)!]);
    const summary = commitPmTransactionToCore(core, before, after, {
      origin: "hybrid",
      label: "BlockEdit",
    });
    expect(summary.forwardEdits.length).toBeGreaterThan(0);
  });

  it("no-ops when nothing changed", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "hello",
    });
    const before = applyCoreCommitToPm(core, schema);
    const summary = commitPmTransactionToCore(core, before, before, {
      origin: "source",
      label: "Typing",
    });
    expect(summary.forwardEdits).toEqual([]);
    expect(summary.revision).toBe(0);
    expect(core.canUndo).toBe(false);
  });

  it("commits ordinary typing in a large document within an input-frame budget", () => {
    const source = Array.from({ length: 2000 }, (_, index) => `paragraph ${index}`).join("\n\n");
    const core = MarkdownDocumentCore.create({ documentId: "large", initialLogicalSource: source });
    const before = applyCoreCommitToPm(core, schema);
    const blocks: ProseMirrorNode[] = [];
    before.forEach((node) => blocks.push(node));
    const last = blocks.at(-1)!;
    blocks[blocks.length - 1] = last.type.create(last.attrs, schema.text(`${last.textContent}!`));
    const started = performance.now();
    commitPmTransactionToCore(core, before, schema.nodes.doc.create({}, blocks), {
      origin: "hybrid", label: "Typing", coalesceKey: "hybrid:typing",
    });
    expect(performance.now() - started).toBeLessThan(50);
  });
});

function _ignore(_n: ProseMirrorNode) {
  void _n;
}
