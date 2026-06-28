import { type NodeSpec, Schema } from "prosemirror-model";

export const markdownHybridSchema = new Schema({
  nodes: {
    doc: { content: "block+", attrs: { trailing: { default: "" } } },
    paragraph: blockSpec("p"),
    heading: {
      ...blockSpec("h1"),
      attrs: {
        level: { default: 1 },
        prefix: { default: "" },
        rawSource: { default: "" },
        rawText: { default: "" },
      },
      toDOM(node) {
        return [`h${node.attrs.level}`, 0];
      },
    },
    blockquote: {
      ...containerBlockSpec("blockquote"),
      content: "block+",
      toDOM: () => ["blockquote", 0],
    },
    bullet_list: {
      ...containerBlockSpec("ul"),
      content: "list_item+",
      toDOM: () => ["ul", 0],
    },
    ordered_list: {
      ...containerBlockSpec("ol"),
      content: "list_item+",
      attrs: {
        ...containerAttrs(),
        start: { default: 1 },
      },
      toDOM(node) {
        return node.attrs.start > 1 ? ["ol", { start: node.attrs.start }, 0] : ["ol", 0];
      },
    },
    list_item: {
      content: "paragraph block*",
      attrs: {
        rawText: { default: "" },
      },
      toDOM: () => ["li", 0],
    },
    raw_block: {
      group: "block",
      atom: true,
      selectable: true,
      attrs: {
        prefix: { default: "" },
        rawSource: { default: "" },
        mdastType: { default: "unknown" },
        sourceLine: { default: 1 },
      },
      toDOM(node) {
        return [
          "pre",
          { "data-vr-raw-block": node.attrs.mdastType, contenteditable: "false" },
          ["code", node.attrs.rawSource],
        ];
      },
    },
    text: { group: "inline" },
  },
  marks: {
    strong: {
      toDOM: () => ["strong", 0],
    },
    em: {
      toDOM: () => ["em", 0],
    },
    code: {
      code: true,
      inclusive: false,
      toDOM: () => ["code", 0],
    },
    delete: {
      toDOM: () => ["s", 0],
    },
    link: {
      attrs: {
        href: { default: "" },
        title: { default: null },
      },
      inclusive: false,
      toDOM(node) {
        const attrs: Record<string, string> = { href: node.attrs.href, rel: "noreferrer" };
        if (node.attrs.title) attrs.title = node.attrs.title;
        return ["a", attrs, 0];
      },
    },
  },
});

function blockSpec(tag: "p" | "h1"): NodeSpec {
  return {
    content: "inline*",
    group: "block",
    attrs: {
      prefix: { default: "" },
      rawSource: { default: "" },
      rawText: { default: "" },
    },
    toDOM: () => [tag, 0],
  };
}

function containerAttrs() {
  return {
    prefix: { default: "" },
    rawSource: { default: "" },
    rawText: { default: "" },
  };
}

function containerBlockSpec(tag: "blockquote" | "ul" | "ol"): NodeSpec {
  return {
    group: "block",
    attrs: containerAttrs(),
    toDOM: () => [tag, 0],
  };
}
