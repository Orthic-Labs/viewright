import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { markdownToPmDoc, pmDocToMarkdown } from "../markdownHybridMarkdown";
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

  it("renders source-wrapped prose as one flowing paragraph without rewriting its source", () => {
    const source =
      "Status: partially wired. No positive audio has been tested. Do\nnot read this as a passing gate.\n\n`file`, 40 bytes\n`hash`:\n";
    const doc = markdownToPmDoc(source);

    expect(doc.child(0).textContent).toBe(
      "Status: partially wired. No positive audio has been tested. Do not read this as a passing gate.",
    );
    expect(doc.child(1).textContent).toBe("file, 40 bytes hash:");
    expect(pmDocToMarkdown(doc)).toBe(source);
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

  it("uses full-source fallback for a structural top-level edit", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "first\n\nsecond\n",
    });
    const before = applyCoreCommitToPm(core, schema);
    const inserted = schema.nodes.paragraph.create(before.child(0)!.attrs, schema.text("middle"));
    const after = schema.nodes.doc.create({}, [before.child(0)!, inserted, before.child(1)!]);

    commitPmTransactionToCore(core, before, after, {
      origin: "hybrid",
      label: "BlockEdit",
      fallbackSource: "first\n\nmiddle\n\nsecond\n",
    });

    expect(core.snapshot().logicalSource).toBe("first\n\nmiddle\n\nsecond\n");
  });

  it("uses full-source fallback for a structural top-level delete", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "first\n\nmiddle\n\nlast\n",
    });
    const before = applyCoreCommitToPm(core, schema);
    const after = schema.nodes.doc.create({}, [before.child(0)!, before.child(2)!]);

    commitPmTransactionToCore(core, before, after, {
      origin: "hybrid",
      label: "BlockEdit",
      fallbackSource: "first\n\nlast\n",
    });

    expect(core.snapshot().logicalSource).toBe("first\n\nlast\n");
  });

  it("returns to the exact saved source after typing then deleting in one block", () => {
    const saved = "Body";
    const core = MarkdownDocumentCore.create({ documentId: "t", initialLogicalSource: saved });
    const beforeAdd = markdownToPmDoc(saved);
    const paragraph = beforeAdd.child(0);
    const addedParagraph = paragraph.type.create(
      paragraph.attrs,
      paragraph.type.schema.text("Bodyx"),
    );
    const afterAdd = beforeAdd.type.create(beforeAdd.attrs, [addedParagraph]);

    commitPmTransactionToCore(core, beforeAdd, afterAdd, {
      origin: "hybrid",
      label: "Typing",
      fallbackSource: pmDocToMarkdown(afterAdd),
    });
    expect(core.snapshot().logicalSource).toBe("Bodyx");

    const revertedParagraph = addedParagraph.type.create(
      addedParagraph.attrs,
      addedParagraph.type.schema.text("Body"),
    );
    const afterDelete = afterAdd.type.create(afterAdd.attrs, [revertedParagraph]);
    commitPmTransactionToCore(core, afterAdd, afterDelete, {
      origin: "hybrid",
      label: "Typing",
      fallbackSource: pmDocToMarkdown(afterDelete),
    });

    expect(core.snapshot().logicalSource).toBe(saved);
  });

  it("commits ordinary typing in a large document within an input-frame budget", () => {
    const source = `${Array.from({ length: 2000 }, (_, index) => `paragraph ${index}`).join("\n\n")}\n\n1. alpha\n2. omega`;
    const core = MarkdownDocumentCore.create({ documentId: "large", initialLogicalSource: source });
    const before = markdownToPmDoc(source);
    const blocks: ProseMirrorNode[] = [];
    before.forEach((node) => blocks.push(node));
    const list = blocks.at(-1)!;
    const items: ProseMirrorNode[] = [];
    list.forEach((node) => items.push(node));
    const item = items.at(-1)!;
    const paragraph = item.child(0);
    const nextParagraph = paragraph.type.create(
      paragraph.attrs,
      paragraph.type.schema.text(`${paragraph.textContent}!`),
    );
    items[items.length - 1] = item.type.create(item.attrs, [nextParagraph]);
    blocks[blocks.length - 1] = list.type.create(list.attrs, items);
    const started = performance.now();
    commitPmTransactionToCore(core, before, before.type.create(before.attrs, blocks), {
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
    });
    expect(performance.now() - started).toBeLessThan(50);
    expect(core.snapshot().logicalSource.endsWith("2. omega!")).toBe(true);
  });
});

function _ignore(_n: ProseMirrorNode) {
  void _n;
}
