import { describe, expect, it } from "vitest";
import { EditorState, NodeSelection, TextSelection } from "prosemirror-state";
import { Schema } from "prosemirror-model";
import type { PhrasingContent, Table } from "mdast";
import { parseToTree } from "../parseMarkdown";
import { markdownTableNodeSpecs } from "./markdownTableSchema";
import { parseGfmTable } from "./markdownTableParser";
import {
  escapeGfmPipes,
  serializeGfmTable,
  serializeGfmTableCell,
} from "./markdownTableSerializer";
import {
  createMarkdownTable,
  findMarkdownTableInsertionTarget,
  insertMarkdownTable,
  markdownTableNextCell,
  markdownTablePreviousCell,
  escapeMarkdownTable,
  setMarkdownTableAlignment,
  getMarkdownTableContext,
  markdownTableAddRowBefore,
  markdownTableDeleteRow,
  markdownTableAddColumnAfter,
  markdownTableDeleteColumn,
  resolveMarkdownTableGestureIntent,
} from "./markdownTableCommands";
import { computeMarkdownTableSourcePatch } from "./markdownTableSourcePatch";
import {
  createMarkdownTableFallbackAdapter,
  protectedMarkdownTableFallback,
} from "./markdownTableFallback";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*" },
    heading: { group: "block", content: "inline*" },
    blockquote: { group: "block", content: "block+" },
    bullet_list: { group: "block", content: "list_item+" },
    list_item: { content: "paragraph block*" },
    raw_block: { group: "block", atom: true, selectable: true },
    text: { group: "inline" },
    ...markdownTableNodeSpecs,
  },
  marks: {
    strong: { toDOM: () => ["strong", 0] },
    em: { toDOM: () => ["em", 0] },
    code: { code: true, toDOM: () => ["code", 0] },
    link: { attrs: { href: {} }, toDOM: (node) => ["a", { href: node.attrs.href }, 0] },
  },
});

function parseInline(children: readonly PhrasingContent[]) {
  const output = [];
  for (const child of children) {
    if (child.type === "text") {
      output.push(schema.text(child.value));
      continue;
    }
    if (
      child.type === "strong" &&
      child.children.length === 1 &&
      child.children[0]?.type === "text"
    ) {
      output.push(schema.text(child.children[0].value, [schema.marks.strong.create()]));
      continue;
    }
    if (
      child.type === "emphasis" &&
      child.children.length === 1 &&
      child.children[0]?.type === "text"
    ) {
      output.push(schema.text(child.children[0].value, [schema.marks.em.create()]));
      continue;
    }
    if (child.type === "inlineCode") {
      output.push(schema.text(child.value, [schema.marks.code.create()]));
      continue;
    }
    if (
      child.type === "link" &&
      child.children.length === 1 &&
      child.children[0]?.type === "text"
    ) {
      output.push(
        schema.text(child.children[0].value, [
          schema.marks.link.create({ href: child.url, title: child.title ?? null }),
        ]),
      );
      continue;
    }
    if (child.type === "html") return null;
    return null;
  }
  return output;
}

function tableFrom(source: string): Table {
  const tree = parseToTree(source);
  const table = tree.children.find((child) => child.type === "table");
  if (!table || table.type !== "table") throw new Error("fixture did not parse as table");
  return table;
}

describe("Markdown GFM table foundation", () => {
  it("parses ordinary GFM tables with source ranges and alignment", () => {
    const source = "| Name | Value |\n| :--- | ---: |\n| A\\|B | **bold** |";
    const result = parseGfmTable(tableFrom(source), {
      schema,
      source: {
        rawSource: source,
        sourceFrom: 0,
        sourceTo: source.length,
        prefixFrom: 0,
        prefixTo: 0,
      },
      parseInline,
    });
    expect(result.kind).toBe("editable");
    if (result.kind !== "editable") return;
    expect(result.node.attrs.align).toEqual(["left", "right"]);
    expect(result.node.firstChild?.child(0)?.attrs.align).toBe("left");
    expect(result.node.firstChild?.child(1)?.attrs.align).toBe("right");
    expect(serializeGfmTable(result.node)).toContain("A\\|B");
    expect(serializeGfmTable(result.node)).toContain("**bold**");
    expect(serializeGfmTable(result.node)).toContain("| :--- | ---: |");
  });

  it("serializes inline marks, line breaks, code pipes, and already escaped pipes", () => {
    const cell = schema.nodes.table_cell.create(null, [
      schema.text("strong", [schema.marks.strong.create()]),
      schema.text(" "),
      schema.text("em", [schema.marks.em.create()]),
      schema.text(" "),
      schema.text("link", [schema.marks.link.create({ href: "https://example.test/a b" })]),
      schema.text(" "),
      schema.text("code|pipe", [schema.marks.code.create()]),
      schema.text("\nnext"),
    ]);
    expect(serializeGfmTableCell(cell)).toBe(
      "**strong** *em* [link](https://example.test/a%20b) `code\\|pipe`<br>next",
    );
    expect(escapeGfmPipes("a|b")).toBe("a\\|b");
    expect(escapeGfmPipes("a\\|b")).toBe("a\\|b");
  });

  it("pads uneven mdast rows without losing table shape", () => {
    const result = parseGfmTable(tableFrom("| A | B |\n| --- | --- |\n| 1 |"), {
      schema,
      parseInline,
    });
    expect(result.kind).toBe("editable");
    if (result.kind !== "editable") return;
    expect(result.node.lastChild?.childCount).toBe(2);
    expect(serializeGfmTable(result.node)).toContain("| 1 |  |");
  });

  it("round-trips escaped code pipes and alignment markers", () => {
    const source = "| A | B |\n| :--- | ---: |\n| `a\\|b` | **x** |";
    const parsed = parseGfmTable(tableFrom(source), { schema, parseInline });
    expect(parsed.kind).toBe("editable");
    if (parsed.kind !== "editable") return;
    const serialized = serializeGfmTable(parsed.node);
    expect(serialized).toContain("`a\\|b`");
    expect(serialized).toContain("| :--- | ---: |");
    const reparsed = parseGfmTable(tableFrom(serialized), { schema, parseInline });
    expect(reparsed.kind).toBe("editable");
  });

  it("protects unsupported parser content explicitly", () => {
    const result = parseGfmTable(tableFrom("| A |\n| --- |\n| <span>x</span> |"), {
      schema,
      parseInline,
    });
    expect(result).toEqual({
      kind: "protected",
      reason: "Unsupported inline content in row 2, column 1",
    });
  });

  it("routes unsupported cell content to protected fallback", () => {
    const adapter = createMarkdownTableFallbackAdapter();
    const table = tableFrom("| A | B |\n| --- | --- |\n| <span>x</span> | y |");
    const fallback = adapter.classify(table, "raw", 3, 6);
    expect(fallback?.kind).toBe("protected-table");
    expect(fallback?.editor).toBe("source-grid");
  });

  it("creates a structural table with a header row", () => {
    const table = createMarkdownTable(schema, 2, 2);
    expect(table?.childCount).toBe(2);
    expect(table?.firstChild?.firstChild?.type.name).toBe("table_header");
    expect(table?.lastChild?.firstChild?.type.name).toBe("table_cell");
  });

  it("replaces an empty paragraph but inserts after non-empty content", () => {
    const emptyDoc = schema.nodes.doc.create(null, [schema.nodes.paragraph.create()]);
    const emptyState = EditorState.create({ schema, doc: emptyDoc });
    expect(findMarkdownTableInsertionTarget(emptyState)?.replacesEmptyBlock).toBe(true);
    let emptyTr = emptyState.tr;
    expect(insertMarkdownTable(2, 1)(emptyState, (tr) => (emptyTr = tr))).toBe(true);
    expect(emptyTr.doc.firstChild?.type.name).toBe("table");

    const contentDoc = schema.nodes.doc.create(null, [
      schema.nodes.paragraph.create(null, schema.text("keep")),
    ]);
    const contentState = EditorState.create({ schema, doc: contentDoc });
    expect(findMarkdownTableInsertionTarget(contentState)?.replacesEmptyBlock).toBe(false);
    let contentTr = contentState.tr;
    expect(insertMarkdownTable(2, 1)(contentState, (tr) => (contentTr = tr))).toBe(true);
    expect(contentTr.doc.childCount).toBe(2);
    expect(contentTr.doc.firstChild?.textContent).toBe("keep");
  });

  it.each([
    ["heading", () => schema.nodes.heading.create(null, schema.text("title"))],
    [
      "quote",
      () =>
        schema.nodes.blockquote.create(
          null,
          schema.nodes.paragraph.create(null, schema.text("quote")),
        ),
    ],
    [
      "list",
      () =>
        schema.nodes.bullet_list.create(
          null,
          schema.nodes.list_item.create(
            null,
            schema.nodes.paragraph.create(null, schema.text("item")),
          ),
        ),
    ],
  ] as const)("inserts after non-empty %s block at its legal boundary", (_name, makeNode) => {
    const doc = schema.nodes.doc.create(null, [makeNode()]);
    const state = EditorState.create({ schema, doc });
    let tr = state.tr;
    expect(insertMarkdownTable(2, 1)(state, (next) => (tr = next))).toBe(true);
    expect(tr.doc.textContent).toContain(
      _name === "heading" ? "title" : _name === "quote" ? "quote" : "item",
    );
    let tableCount = 0;
    tr.doc.descendants((node) => {
      if (node.type.name === "table") tableCount++;
    });
    expect(tableCount).toBe(1);
  });

  it("inserts after selected protected atom", () => {
    const raw = schema.nodes.raw_block.create();
    const doc = schema.nodes.doc.create(null, [raw]);
    const state = EditorState.create({ schema, doc, selection: NodeSelection.create(doc, 0) });
    let tr = state.tr;
    expect(insertMarkdownTable(2, 1)(state, (next) => (tr = next))).toBe(true);
    expect(tr.doc.childCount).toBe(2);
    expect(tr.doc.lastChild?.type.name).toBe("table");
  });

  it("changes alignment on selected table columns", () => {
    const table = createMarkdownTable(schema, 2, 2)!;
    const doc = schema.nodes.doc.create(null, [table]);
    const state = EditorState.create({ schema, doc, selection: undefined });
    let tr = state.tr;
    expect(setMarkdownTableAlignment("center")(state, (next) => (tr = next))).toBe(true);
    expect(tr.doc.firstChild?.attrs.align).toEqual(["center", null]);
    expect(tr.doc.firstChild?.firstChild?.firstChild?.attrs.align).toBe("center");
    expect(tr.doc.firstChild?.firstChild?.child(1)?.attrs.align).toBeNull();
  });

  it("keeps alignment vectors correct across column insertion, deletion & round-trip", () => {
    const table = createMarkdownTable(schema, 2, 2, ["left", "right"])!;
    const state = EditorState.create({ schema, doc: schema.nodes.doc.create(null, [table]) });
    let insertTr = state.tr;
    expect(markdownTableAddColumnAfter(state, (tr) => (insertTr = tr))).toBe(true);
    const expanded = insertTr.doc.firstChild;
    if (!expanded) throw new Error("expanded table missing");
    expect(expanded?.attrs.align).toEqual(["left", null, "right"]);
    expect(expanded?.firstChild?.child(1)?.attrs.align).toBeNull();
    const expandedMarkdown = serializeGfmTable(expanded);
    expect(expandedMarkdown).toContain("| :--- | --- | ---: |");
    const expandedRoundTrip = parseGfmTable(tableFrom(expandedMarkdown), { schema, parseInline });
    expect(expandedRoundTrip.kind).toBe("editable");
    if (expandedRoundTrip.kind !== "editable") return;
    expect(expandedRoundTrip.node.attrs.align).toEqual(["left", null, "right"]);

    const deleteState = EditorState.create({
      schema,
      doc: insertTr.doc,
      selection: TextSelection.near(insertTr.doc.resolve(3)),
    });
    let deleteTr = deleteState.tr;
    expect(markdownTableDeleteColumn(deleteState, (tr) => (deleteTr = tr))).toBe(true);
    const reduced = deleteTr.doc.firstChild;
    if (!reduced) throw new Error("reduced table missing");
    expect(reduced?.attrs.align).toEqual([null, "right"]);
    const reducedMarkdown = serializeGfmTable(reduced);
    expect(reducedMarkdown).toContain("| --- | ---: |");
    const reducedRoundTrip = parseGfmTable(tableFrom(reducedMarkdown), { schema, parseInline });
    expect(reducedRoundTrip.kind).toBe("editable");
    if (reducedRoundTrip.kind !== "editable") return;
    expect(reducedRoundTrip.node.attrs.align).toEqual([null, "right"]);
  });

  it("exposes legal table controls and enforces table bounds", () => {
    const minimum = createMarkdownTable(schema, 2, 1)!;
    const minimumState = EditorState.create({
      schema,
      doc: schema.nodes.doc.create(null, [minimum]),
    });
    expect(getMarkdownTableContext(minimumState)).toEqual({
      rows: 2,
      columns: 1,
      canAddRow: true,
      canDeleteRow: false,
      canAddColumn: true,
      canDeleteColumn: false,
    });
    expect(markdownTableDeleteRow(minimumState)).toBe(false);
    expect(markdownTableDeleteColumn(minimumState)).toBe(false);

    const maximum = createMarkdownTable(schema, 200, 50)!;
    const maximumState = EditorState.create({
      schema,
      doc: schema.nodes.doc.create(null, [maximum]),
    });
    expect(markdownTableAddRowBefore(maximumState)).toBe(false);
    expect(markdownTableAddColumnAfter(maximumState)).toBe(false);
  });

  it("moves between cells, adds a row at final Tab, and stops at Shift-Tab boundary", () => {
    const table = createMarkdownTable(schema, 2, 1)!;
    const doc = schema.nodes.doc.create(null, [table]);
    const firstState = EditorState.create({ schema, doc });
    let nextTr = firstState.tr;
    expect(markdownTableNextCell(firstState, (tr) => (nextTr = tr))).toBe(true);
    expect(nextTr.selection.from).not.toBe(firstState.selection.from);
    expect(markdownTablePreviousCell(firstState)).toBe(false);

    const lastSelection = TextSelection.near(doc.resolve(doc.content.size - 1), -1);
    const lastState = EditorState.create({ schema, doc, selection: lastSelection });
    let addRowTr = lastState.tr;
    expect(markdownTableNextCell(lastState, (tr) => (addRowTr = tr))).toBe(true);
    expect(addRowTr.doc.firstChild?.childCount).toBe(3);
  });

  it("Escape exits table selection without changing document", () => {
    const table = createMarkdownTable(schema, 2, 1)!;
    const doc = schema.nodes.doc.create(null, [table]);
    const state = EditorState.create({ schema, doc });
    let escapeTr = state.tr;
    expect(escapeMarkdownTable(state, (tr) => (escapeTr = tr))).toBe(true);
    expect(escapeTr.doc.eq(doc)).toBe(true);
    expect(escapeTr.selection.$from.node(-1)?.type.spec.tableRole).not.toBe("table");
  });

  it("patches only the changed table slice", () => {
    const oldSource = "| A |\n| --- |\n| B |";
    const table = schema.nodes.table.create(
      {
        rawSource: oldSource,
        sourceFrom: 5,
        sourceTo: 5 + oldSource.length,
        prefixFrom: 0,
        prefixTo: 5,
      },
      [
        schema.nodes.table_row.create(null, [
          schema.nodes.table_header.create(null, schema.text("A")),
        ]),
      ],
    );
    const patch = computeMarkdownTableSourcePatch(table, "| Z |\n| --- |\n| B |");
    expect(patch).toEqual({ from: 7, to: 8, insert: "Z" });
    expect(computeMarkdownTableSourcePatch(table, oldSource)).toEqual({
      from: 5 + oldSource.length,
      to: 5 + oldSource.length,
      insert: "",
    });
  });

  describe("gesture -> intent resolver", () => {
    function fakeCellEvent(offsetX: number, offsetY: number): MouseEvent {
      const rect = { left: 100, top: 100 } as DOMRect;
      const cellEl = {
        getBoundingClientRect: () => rect,
      } as unknown as HTMLElement;
      const target = {
        closest: (selector: string) => (selector === "td,th" ? cellEl : null),
      } as unknown as HTMLElement;
      return {
        target,
        clientX: rect.left + offsetX,
        clientY: rect.top + offsetY,
      } as unknown as MouseEvent;
    }

    it("treats a direct click on the table node as a whole-table gesture", () => {
      const table = createMarkdownTable(schema, 2, 2)!;
      const intent = resolveMarkdownTableGestureIntent(table, 0, true, fakeCellEvent(0, 0));
      expect(intent).toEqual({ kind: "table", tablePos: 0 });
    });

    it("ignores a bubbled (non-direct) hit on the table node", () => {
      const table = createMarkdownTable(schema, 2, 2)!;
      const intent = resolveMarkdownTableGestureIntent(table, 0, false, fakeCellEvent(0, 0));
      expect(intent).toBeNull();
    });

    it("treats a click on cell padding/text as an ordinary cell click", () => {
      const table = createMarkdownTable(schema, 2, 2)!;
      const cell = table.child(0).child(0);
      const intent = resolveMarkdownTableGestureIntent(cell, 2, true, fakeCellEvent(1, 1));
      expect(intent).toEqual({ kind: "cell" });
    });
  });

  it("exposes an explicit protected fallback shape", () => {
    expect(protectedMarkdownTableFallback("abc", 0, 3, "rich table")).toEqual({
      kind: "protected-table",
      editor: "source-grid",
      source: "abc",
      from: 0,
      to: 3,
      reason: "rich table",
    });
  });
});
