import { describe, expect, it } from "vitest";
import { Schema, type Node as ProseMirrorNode } from "prosemirror-model";
import {
  computePmSourcePatch,
  readPmBlockRangeAttrs,
  serializeBlockToMarkdown,
} from "./pmSourcePatch";
import { markdownToPmDoc } from "../markdownHybridMarkdown";
import { markdownHybridSchema } from "../markdownHybridSchema";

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
        sourceFrom: { default: -1 },
        sourceTo: { default: -1 },
        prefixFrom: { default: -1 },
        prefixTo: { default: -1 },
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
        sourceFrom: { default: -1 },
        sourceTo: { default: -1 },
        prefixFrom: { default: -1 },
        prefixTo: { default: -1 },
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
        sourceFrom: { default: -1 },
        sourceTo: { default: -1 },
        prefixFrom: { default: -1 },
        prefixTo: { default: -1 },
      },
      toDOM: () => ["pre", 0],
    },
    text: { group: "inline" },
  },
});

function makeParagraph(
  text: string,
  sourceFrom: number,
  sourceTo: number,
  prefixFrom: number,
  prefixTo: number,
  rawSource = text,
): ProseMirrorNode {
  return schema.nodes.paragraph.create(
    {
      prefix: "",
      rawSource,
      rawText: rawSource,
      sourceFrom,
      sourceTo,
      prefixFrom,
      prefixTo,
    },
    text ? schema.text(text) : null,
  );
}

describe("pmSourcePatch — readPmBlockRangeAttrs", () => {
  it("returns attrs when present", () => {
    const node = makeParagraph("hi", 0, 5, 0, 0);
    const range = readPmBlockRangeAttrs(node);
    expect(range).toEqual({
      sourceFrom: 0,
      sourceTo: 5,
      prefixFrom: 0,
      prefixTo: 0,
    });
  });

  it("returns null when attrs are missing or negative", () => {
    const node = schema.nodes.paragraph.create({}, schema.text("x"));
    expect(readPmBlockRangeAttrs(node)).toBeNull();
  });
});

describe("pmSourcePatch — computePmSourcePatch", () => {
  it("replaces block source without touching its unchanged prefix", () => {
    const node = makeParagraph("hello", 5, 10, 2, 5, "world");
    const edit = computePmSourcePatch(node, "## ", serializeBlockToMarkdown);
    expect(edit).toEqual({
      from: 5,
      to: 10,
      insert: "hello",
      inheritMode: "preserve",
    });
  });

  it("emits only the changed suffix for ordinary typing", () => {
    const node = makeParagraph("hello!", 5, 10, 2, 5, "hello");
    expect(computePmSourcePatch(node, "\n\n", serializeBlockToMarkdown)).toMatchObject({
      from: 10,
      to: 10,
      insert: "!",
    });
  });

  it("returns null when the block has no v2 attrs", () => {
    const node = schema.nodes.paragraph.create({}, schema.text("x"));
    expect(computePmSourcePatch(node, "", serializeBlockToMarkdown)).toBeNull();
  });
});

describe("pmSourcePatch — serializeBlockToMarkdown", () => {
  it("serializes headings with depth markers", () => {
    const node = schema.nodes.heading.create(
      {
        level: 2,
        rawSource: "## Hi",
        rawText: "Hi",
        sourceFrom: 0,
        sourceTo: 5,
        prefixFrom: 0,
        prefixTo: 0,
      },
      schema.text("Hi"),
    );
    expect(serializeBlockToMarkdown(node)).toBe("## Hi");
  });

  it("falls back to textContent when rawSource doesn't match", () => {
    const node = schema.nodes.paragraph.create(
      {
        rawSource: "old",
        rawText: "old",
        sourceFrom: 0,
        sourceTo: 3,
        prefixFrom: 0,
        prefixTo: 0,
      },
      schema.text("new"),
    );
    expect(serializeBlockToMarkdown(node)).toBe("new");
  });

  it("emits rawSource unchanged when textContent matches rawText", () => {
    const node = schema.nodes.paragraph.create(
      {
        rawSource: "stable",
        rawText: "stable",
        sourceFrom: 0,
        sourceTo: 6,
        prefixFrom: 0,
        prefixTo: 0,
      },
      schema.text("stable"),
    );
    expect(serializeBlockToMarkdown(node)).toBe("stable");
  });

  it("requires marks to match before preserving rawSource", () => {
    const attrs = {
      rawSource: "**stable**",
      rawText: "stable",
      sourceFrom: 0,
      sourceTo: 10,
      prefixFrom: 0,
      prefixTo: 0,
    };
    const marked = markdownHybridSchema.nodes.paragraph.create(
      attrs,
      markdownHybridSchema.text("stable", [markdownHybridSchema.marks.strong.create()]),
    );
    const unmarked = markdownHybridSchema.nodes.paragraph.create(
      attrs,
      markdownHybridSchema.text("stable"),
    );

    expect(serializeBlockToMarkdown(marked)).toBe("**stable**");
    expect(serializeBlockToMarkdown(unmarked)).toBe("stable");
  });

  it("preserves all list-item paragraphs during serialization", () => {
    const doc = markdownToPmDoc("- first\n\n  second paragraph\n");
    const list = doc.child(0)!;
    const item = list.child(0)!;
    const first = item.child(0)!;
    const changed = first.type.create(first.attrs, first.type.schema.text("updated"));
    const nextItem = item.type.create(item.attrs, [changed, item.child(1)!]);
    const nextList = list.type.create(list.attrs, [nextItem]);

    expect(serializeBlockToMarkdown(nextList)).toBe("- updated\n  second paragraph");
  });
});
