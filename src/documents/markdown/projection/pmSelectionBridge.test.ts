import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { Schema } from "prosemirror-model";
import { TextSelection } from "prosemirror-state";
import {
  pmPositionToLogicalSource,
  logicalSourceToPmPosition,
  postPmSelectionToCore,
} from "./pmSelectionBridge";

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
    text: { group: "inline" },
  },
});

function buildDoc(core: MarkdownDocumentCore) {
  const snapshot = core.snapshot();
  const _source = snapshot.logicalSource;
  const map = snapshot.sourceMap;
  const headingNode = map.nodes.find((n) => n.kind === "heading");
  const para = schema.nodes.paragraph.create(
    {
      prefix: "",
      rawSource: "",
      rawText: "body",
      blockId: headingNode?.id ?? "",
      sourceFrom: headingNode?.range.from ?? 0,
      sourceTo: headingNode?.range.to ?? 7,
      prefixFrom: 0,
      prefixTo: 0,
      rawSignature: "",
    },
    schema.text("body"),
  );
  return schema.nodes.doc.create({}, [para]);
}

describe("pmSelectionBridge — pmPositionToLogicalSource", () => {
  it("maps a PM position inside the only block to its source range", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n\nbody\n",
    });
    const doc = buildDoc(core);
    const result = pmPositionToLogicalSource(doc, 2);
    expect(result.offset).toBeGreaterThan(0);
  });

  it("maps to blockId from the v2 attrs", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n\nbody\n",
    });
    const doc = buildDoc(core);
    const result = pmPositionToLogicalSource(doc, 2);
    expect(result.blockId).toBeTruthy();
  });
});

describe("pmSelectionBridge — logicalSourceToPmPosition", () => {
  it("returns a position inside the matched block", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n\nbody\n",
    });
    const doc = buildDoc(core);
    const pos = logicalSourceToPmPosition(doc, 4);
    expect(pos).toBeGreaterThan(0);
  });
});

describe("pmSelectionBridge — postPmSelectionToCore", () => {
  it("posts a hint and consumes it on the core", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n\nbody\n",
    });
    const doc = buildDoc(core);
    const sel = TextSelection.create(doc, 2);
    const hint = postPmSelectionToCore(core, doc, sel);
    expect(hint).not.toBeNull();
    expect(hint?.surface).toBe("prosemirror");
    const consumed = core.consumeSelectionHint();
    expect(consumed?.head).toBeGreaterThanOrEqual(0);
  });
});
