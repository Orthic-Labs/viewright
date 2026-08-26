// @vitest-environment node
import { describe, expect, it } from "vitest";
import { commitHtmlMutation } from "./htmlMutationEngine";
import { sourceChecksum } from "./sourceMap";
import {
  HtmlOperationError,
  deleteNodePlan,
  imageInsertPlan,
  imageReplacePlan,
  insertSiblingPlan,
  listDeleteItemPlan,
  listInsertItemPlan,
  locateElement,
  moveSiblingPlan,
  planInlineTextReplace,
  planStructuralOp,
  rawReplacePlan,
  removeLinkPlan,
  removeAttributePlan,
  renameBlockPlan,
  resolveInlineAnchor,
  resolveListItemContext,
  resolveTableCellContext,
  setAttributePlan,
  setLinkPlan,
  tableDeleteColumnPlan,
  tableDeleteRowPlan,
  tableInsertColumnPlan,
  tableInsertRowPlan,
  unwrapPlan,
  wrapPlan,
} from "./htmlOperationPlanner";

const SHELL = (body: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body>${body}</body></html>`;

const at = (source: string, needle: string) => {
  const start = source.indexOf(needle);
  if (start < 0) throw new Error(`"${needle}" not found`);
  return { start, end: start + needle.length };
};

const rev = (s: string) => sourceChecksum(s);

function commitPlan(source: string, plan: Parameters<typeof commitHtmlMutation>[1]): string {
  return commitHtmlMutation(source, plan).source;
}

function commitMutation(source: string, plan: Parameters<typeof commitHtmlMutation>[1]): string {
  return commitHtmlMutation(source, plan).source;
}

describe("renameBlock", () => {
  it("renames p to h2 preserving attributes, quote style and inner bytes", () => {
    const source = SHELL(`<p class='hero' data-id="7">Hello <em>world</em></p>`);
    const target = at(source, `<p class='hero' data-id="7">Hello <em>world</em></p>`);
    const next = commitPlan(source, renameBlockPlan(source, target, "h2", rev(source)));
    expect(next).toBe(SHELL(`<h2 class='hero' data-id="7">Hello <em>world</em></h2>`));
  });

  it("renames an uppercase-authored tag using the actual source bytes", () => {
    // parse5 lowercases the tag name, so the planner must expect the real source slice or the
    // exact-slice guard fails with a misleading stale error instead of a clean rename.
    const source = SHELL(`<P class='hero'>Hello</P>`);
    const next = commitPlan(
      source,
      renameBlockPlan(source, at(source, `<P class='hero'>Hello</P>`), "h2", rev(source)),
    );
    expect(next).toBe(SHELL(`<h2 class='hero'>Hello</h2>`));
  });

  it("refuses an unsupported tag", () => {
    const source = SHELL(`<p>x</p>`);
    expect(() =>
      renameBlockPlan(source, at(source, "<p>x</p>"), "script", rev(source)),
    ).toThrowError(HtmlOperationError);
  });

  it("rejects when the range does not resolve to an authored element", () => {
    const source = SHELL(`<p>x</p>`);
    expect(() => renameBlockPlan(source, { start: 0, end: 5 }, "h2", rev(source))).toThrowError(
      HtmlOperationError,
    );
  });
});

describe("attribute surgery", () => {
  it("replaces an existing value preserving quote style", () => {
    const source = SHELL(`<a href='old' class="k">Link</a>`);
    const target = at(source, `<a href='old' class="k">Link</a>`);
    const next = commitPlan(
      source,
      setLinkPlan(source, target, "https://new.example", rev(source)),
    );
    expect(next).toContain(`<a href='https://new.example' class="k">Link</a>`);
  });

  it("inserts a missing attribute into the start tag", () => {
    const source = SHELL(`<p title="t">x</p>`);
    const next = commitPlan(
      source,
      setAttributePlan(source, at(source, '<p title="t">x</p>'), "data-k", "v", rev(source)),
    );
    expect(next).toContain(`<p title="t" data-k="v">x</p>`);
  });

  it("escapes a value quote against the chosen attribute quote", () => {
    const source = SHELL(`<p>x</p>`);
    const next = commitPlan(
      source,
      setAttributePlan(source, at(source, "<p>x</p>"), "data-q", 'a"b', rev(source)),
    );
    expect(next).toContain(`data-q="a&quot;b"`);
  });

  it("removes one authored attribute without changing sibling bytes", () => {
    const source = SHELL(`<p data-one='1' title="keep" disabled>Text</p>`);
    const target = at(source, `<p data-one='1' title="keep" disabled>Text</p>`);
    const next = commitPlan(source, removeAttributePlan(source, target, "title", rev(source)));
    expect(next).toContain(`<p data-one='1' disabled>Text</p>`);
    expect(next).not.toContain(`<p data-one='1' title`);
    expect(next).toContain("data-one='1'");
  });

  it("targets a resolved image for alt, title, and arbitrary properties without touching its container", () => {
    const source = SHELL(`<p data-container='keep'><img src="hero.png" alt='old' title="old"></p>`);
    const target = (current: string) => {
      const start = current.indexOf("<p");
      const end = current.indexOf("</p>") + "</p>".length;
      const image = resolveInlineAnchor(current, { start, end }, { src: "hero.png" });
      expect(image?.kind).toBe("image");
      return image!.element.range;
    };
    let next = commitPlan(
      source,
      setAttributePlan(source, target(source), "alt", "new", rev(source)),
    );
    next = commitPlan(next, setAttributePlan(next, target(next), "title", "new title", rev(next)));
    next = commitPlan(next, setAttributePlan(next, target(next), "data-origin", "x", rev(next)));
    expect(next).toContain(
      `<p data-container='keep'><img src="hero.png" alt='new' title="new title" data-origin="x"></p>`,
    );
  });
});

describe("link plans", () => {
  it("removeLink unwraps the anchor preserving inner markup", () => {
    const source = SHELL(`<p>See <a href="x"><strong>bold</strong></a> here</p>`);
    const anchor = at(source, `<a href="x"><strong>bold</strong></a>`);
    const next = commitPlan(source, removeLinkPlan(source, anchor, rev(source)));
    expect(next).toBe(SHELL(`<p>See <strong>bold</strong> here</p>`));
  });
});

describe("wrap / unwrap / delete", () => {
  it("wrap inserts two zero-width tags and leaves interior untouched", () => {
    const source = SHELL(`<p>a</p><p>b</p>`);
    const first = at(source, "<p>a</p>");
    const next = commitPlan(source, wrapPlan(source, first, "section", rev(source)));
    expect(next).toBe(SHELL(`<section><p>a</p></section><p>b</p>`));
  });

  it("unwrap removes container tags preserving interior", () => {
    const source = SHELL(`<section><p>a</p></section>`);
    const section = at(source, "<section><p>a</p></section>");
    const next = commitPlan(source, unwrapPlan(source, section, rev(source)));
    expect(next).toBe(SHELL(`<p>a</p>`));
  });

  it("deleteNode removes exactly the element", () => {
    const source = SHELL(`<p>a</p><p>b</p>`);
    const next = commitPlan(source, deleteNodePlan(source, at(source, "<p>a</p>"), rev(source)));
    expect(next).toBe(SHELL(`<p>b</p>`));
  });

  it("deleteNode succeeds when the element has whitespace siblings", () => {
    // Real hand-formatted HTML surrounds blocks with whitespace. Deleting the middle block merges
    // the two surrounding whitespace text nodes into one, changing the parsed node multiset just
    // outside the element — the impact boundary must widen to the parent so structural containment
    // does not fail closed. Regression for the delete path found unusable in live QA.
    const source = SHELL(`\n  <p>a</p>\n  <p>b</p>\n  <p>c</p>\n`);
    const next = commitPlan(source, deleteNodePlan(source, at(source, "<p>b</p>"), rev(source)));
    expect(next).toBe(SHELL(`\n  <p>a</p>\n  \n  <p>c</p>\n`));
  });
});

describe("moveSibling", () => {
  it("moves a block up before its previous sibling", () => {
    const source = SHELL(`<p>a</p><p>b</p><p>c</p>`);
    const next = commitPlan(
      source,
      moveSiblingPlan(source, at(source, "<p>b</p>"), "up", rev(source)),
    );
    expect(next).toBe(SHELL(`<p>b</p><p>a</p><p>c</p>`));
  });

  it("moves a block down after its next sibling", () => {
    const source = SHELL(`<p>a</p><p>b</p><p>c</p>`);
    const next = commitPlan(
      source,
      moveSiblingPlan(source, at(source, "<p>b</p>"), "down", rev(source)),
    );
    expect(next).toBe(SHELL(`<p>a</p><p>c</p><p>b</p>`));
  });

  it("moves the first block up over whitespace, past the second", () => {
    const source = SHELL(`\n  <p>a</p>\n  <p>b</p>\n  <p>c</p>\n`);
    const next = commitPlan(
      source,
      moveSiblingPlan(source, at(source, "<p>b</p>"), "up", rev(source)),
    );
    expect(next).toBe(SHELL(`\n  <p>b</p>\n  <p>a</p>\n  <p>c</p>\n`));
  });

  it("rejects moving up with no preceding sibling", () => {
    const source = SHELL(`<p>a</p><p>b</p>`);
    expect(() =>
      moveSiblingPlan(source, at(source, "<p>a</p>"), "up", rev(source)),
    ).toThrow(HtmlOperationError);
  });

  it("rejects moving down with no following sibling", () => {
    const source = SHELL(`<p>a</p><p>b</p>`);
    expect(() =>
      moveSiblingPlan(source, at(source, "<p>b</p>"), "down", rev(source)),
    ).toThrow(HtmlOperationError);
  });

  it("rejects a stale revision", () => {
    const source = SHELL(`<p>a</p><p>b</p>`);
    const plan = moveSiblingPlan(source, at(source, "<p>a</p>"), "down", rev(source));
    expect(() => commitHtmlMutation(source + " ", plan)).toThrow();
  });
});

describe("list operations", () => {
  const source = SHELL(`<ul><li>one</li><li>two</li></ul>`);
  const ul = at(source, "<ul><li>one</li><li>two</li></ul>");
  const second = at(source, "<li>two</li>");

  it("inserts an item after the anchor", () => {
    const next = commitPlan(source, listInsertItemPlan(source, ul, second, "after", rev(source)));
    expect(next).toBe(SHELL(`<ul><li>one</li><li>two</li><li></li></ul>`));
  });

  it("inserts an item before the anchor", () => {
    const next = commitPlan(source, listInsertItemPlan(source, ul, second, "before", rev(source)));
    expect(next).toBe(SHELL(`<ul><li>one</li><li></li><li>two</li></ul>`));
  });

  it("deletes the anchor item only", () => {
    const next = commitPlan(source, listDeleteItemPlan(source, ul, second, rev(source)));
    expect(next).toBe(SHELL(`<ul><li>one</li></ul>`));
  });
});

describe("table operations", () => {
  const source = SHELL(
    `<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table>`,
  );
  const table = at(
    source,
    "<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table>",
  );
  const row1 = at(source, "<tr><td>A</td><td>B</td></tr>");
  const cellA = at(source, "<td>A</td>");

  it("insertRow after the anchor matches the column count", () => {
    const next = commitPlan(source, tableInsertRowPlan(source, table, row1, "after", rev(source)));
    expect(next).toBe(
      SHELL(
        `<table><tbody><tr><td>A</td><td>B</td></tr><tr><td></td><td></td></tr><tr><td>C</td><td>D</td></tr></tbody></table>`,
      ),
    );
  });

  it("insertColumn adds one cell to every row (multi-patch)", () => {
    const next = commitPlan(
      source,
      tableInsertColumnPlan(source, table, cellA, "after", rev(source)),
    );
    expect(next).toBe(
      SHELL(
        `<table><tbody><tr><td>A</td><td></td><td>B</td></tr><tr><td>C</td><td></td><td>D</td></tr></tbody></table>`,
      ),
    );
  });

  it("deleteColumn removes one cell from every row", () => {
    const next = commitPlan(source, tableDeleteColumnPlan(source, table, cellA, rev(source)));
    expect(next).toBe(
      SHELL(`<table><tbody><tr><td>B</td></tr><tr><td>D</td></tr></tbody></table>`),
    );
  });

  it("insertColumn leaves a nested table's rows untouched", () => {
    // Column surgery must target rows whose NEAREST table is the outer one; the nested table is
    // content of a sibling cell and must never gain a phantom cell.
    const inner = "<table><tbody><tr><td>N</td></tr></tbody></table>";
    const outer = `<table><tbody><tr><td>A</td><td>B${inner}</td></tr></tbody></table>`;
    const source = SHELL(outer);
    const cellA = at(source, "<td>A</td>");
    const next = commitPlan(
      source,
      tableInsertColumnPlan(source, at(source, outer), cellA, "after", rev(source)),
    );
    expect(next).toContain(`<td>A</td><td></td><td>B${inner}</td>`);
    expect(next).toContain(inner); // nested table byte-identical
  });

  it("deleteColumn leaves a nested table's rows untouched", () => {
    const inner = "<table><tbody><tr><td>N</td></tr></tbody></table>";
    const outer = `<table><tbody><tr><td>A</td><td>B${inner}</td></tr></tbody></table>`;
    const source = SHELL(outer);
    const cellA = at(source, "<td>A</td>");
    const next = commitPlan(
      source,
      tableDeleteColumnPlan(source, at(source, outer), cellA, rev(source)),
    );
    expect(next).toContain(`<td>B${inner}</td>`);
    expect(next).not.toContain("<td>A");
    expect(next).toContain(inner); // nested table byte-identical
  });

  it("deleteRow removes the anchor row only", () => {
    const next = commitPlan(source, tableDeleteRowPlan(source, table, row1, rev(source)));
    expect(next).toBe(SHELL(`<table><tbody><tr><td>C</td><td>D</td></tr></tbody></table>`));
  });
});

describe("table grid model (colspan/rowspan)", () => {
  const spannedSource = SHELL(
    `<table><tbody><tr><td colspan="2">A1</td><td>A3</td></tr><tr><td>B1</td><td>B2</td><td>B3</td></tr></tbody></table>`,
  );
  const spannedTable = at(
    spannedSource,
    `<table><tbody><tr><td colspan="2">A1</td><td>A3</td></tr><tr><td>B1</td><td>B2</td><td>B3</td></tr></tbody></table>`,
  );
  const cellA3 = at(spannedSource, "<td>A3</td>");

  it("inserts a column at the correct grid column when the first row has a colspan cell", () => {
    const next = commitPlan(
      spannedSource,
      tableInsertColumnPlan(spannedSource, spannedTable, cellA3, "after", rev(spannedSource)),
    );
    // A3 sits at grid column 2 (A1 spans columns 0-1), so the new column lands after B3 too.
    expect(next).toContain(`<td colspan="2">A1</td><td>A3</td><td></td>`);
    expect(next).toContain(`<td>B1</td><td>B2</td><td>B3</td><td></td>`);
  });

  it("deletes a column at the correct grid column when the first row has a colspan cell", () => {
    const next = commitPlan(
      spannedSource,
      tableDeleteColumnPlan(spannedSource, spannedTable, cellA3, rev(spannedSource)),
    );
    expect(next).toContain(`<td colspan="2">A1</td>`);
    expect(next).toContain(`<td>B1</td><td>B2</td>`);
    expect(next).not.toContain("A3");
    expect(next).not.toContain("B3");
  });

  const rowspanSource = SHELL(
    `<table><tbody><tr><td rowspan="2">R1</td><td>C1</td></tr><tr><td>C2</td></tr></tbody></table>`,
  );
  const rowspanTable = at(
    rowspanSource,
    `<table><tbody><tr><td rowspan="2">R1</td><td>C1</td></tr><tr><td>C2</td></tr></tbody></table>`,
  );
  const cellC1 = at(rowspanSource, "<td>C1</td>");

  it("carries rowspan occupancy so later rows' column mapping is not shifted", () => {
    const next = commitPlan(
      rowspanSource,
      tableInsertColumnPlan(rowspanSource, rowspanTable, cellC1, "after", rev(rowspanSource)),
    );
    // C2 occupies grid column 1 (R1's rowspan owns column 0 in row 2), so the new
    // column lands after C2, not clamped against a shifted positional index.
    expect(next).toContain(`<td rowspan="2">R1</td><td>C1</td><td></td>`);
    expect(next).toContain(`<td>C2</td><td></td>`);
  });

  it("rejects deleting a column that is rowspan-covered in a later row", () => {
    const cellR1 = at(rowspanSource, '<td rowspan="2">R1</td>');
    expect(() =>
      tableDeleteColumnPlan(rowspanSource, rowspanTable, cellR1, rev(rowspanSource)),
    ).toThrowError(HtmlOperationError);
  });

  const raggedSource = SHELL(
    `<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td></tr></tbody></table>`,
  );
  const raggedTable = at(
    raggedSource,
    `<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td></tr></tbody></table>`,
  );
  const cellB = at(raggedSource, "<td>B</td>");

  it("rejects deleting a column from a short row instead of committing a partial delete", () => {
    expect(() =>
      tableDeleteColumnPlan(raggedSource, raggedTable, cellB, rev(raggedSource)),
    ).toThrowError(HtmlOperationError);
  });

  it("rejects inserting a column on a ragged table instead of clamping", () => {
    expect(() =>
      tableInsertColumnPlan(raggedSource, raggedTable, cellB, "after", rev(raggedSource)),
    ).toThrowError(HtmlOperationError);
  });
});

describe("wrap boundary validation", () => {
  const source = SHELL(`<p>a</p><p>b</p>`);
  const first = at(source, "<p>a</p>");
  const second = at(source, "<p>b</p>");

  it("accepts a range spanning whole sibling blocks", () => {
    const next = commitPlan(
      source,
      wrapPlan(source, { start: first.start, end: second.end }, "section", rev(source)),
    );
    expect(next).toBe(SHELL(`<section><p>a</p><p>b</p></section>`));
  });

  it("rejects a range that starts inside a tag", () => {
    expect(() =>
      wrapPlan(source, { start: first.start + 1, end: first.end }, "section", rev(source)),
    ).toThrowError(HtmlOperationError);
  });

  it("rejects a range that splits an element", () => {
    expect(() =>
      wrapPlan(source, { start: first.start + 3, end: second.end }, "section", rev(source)),
    ).toThrowError(HtmlOperationError);
  });
});

describe("structural contexts (Stage 6 properties surface)", () => {
  const tableSource = SHELL(
    `<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table>`,
  );
  const cellA = at(tableSource, "<td>A</td>");
  const itemSource = SHELL(`<ul><li>one</li><li>two</li></ul>`);
  const second = at(itemSource, "<li>two</li>");

  it("resolves the table + row that own a cell", () => {
    const ctx = resolveTableCellContext(tableSource, cellA);
    expect(ctx).not.toBeNull();
    expect(ctx?.table.tagName).toBe("table");
    expect(ctx?.row.tagName).toBe("tr");
    expect(ctx?.cell.tagName).toBe("td");
    expect(tableSource.slice(ctx!.table.range.start, ctx!.table.range.end)).toContain("<td>D</td>");
    expect(ctx?.cell.range).toEqual(cellA);
  });

  it("resolves the list that owns an item", () => {
    const ctx = resolveListItemContext(itemSource, second);
    expect(ctx?.list.tagName).toBe("ul");
    expect(ctx?.item.range).toEqual(second);
  });

  it("plans a column insertion from a cell anchor through the context", () => {
    const plan = planStructuralOp(tableSource, "table", "insertColumn", cellA, rev(tableSource));
    expect(plan.operation).toBe("tableInsertColumn");
    expect(plan.patches.length).toBe(2); // one cell per row
    expect(commitMutation(tableSource, plan)).toContain("<tr><td>A</td><td></td><td>B</td></tr>");
  });

  it("rejects a list action on a table surface", () => {
    expect(() =>
      planStructuralOp(tableSource, "table", "insertItem", cellA, rev(tableSource)),
    ).toThrowError(HtmlOperationError);
  });

  it("plans an item insertion from a list surface", () => {
    const plan = planStructuralOp(itemSource, "list", "insertItem", second, rev(itemSource));
    expect(commitMutation(itemSource, plan)).toBe(
      SHELL(`<ul><li>one</li><li>two</li><li></li></ul>`),
    );
  });
});

describe("imageReplace + locateElement", () => {
  it("replaces the src value of an img", () => {
    const source = SHELL(`<img src="old.png" alt="x">`);
    const img = at(source, '<img src="old.png" alt="x">');
    const next = commitPlan(source, imageReplacePlan(source, img, "new.png", rev(source)));
    expect(next).toContain('<img src="new.png" alt="x">');
  });

  it("locateElement returns tag, ranges and attr values", () => {
    const source = SHELL(`<a id="l" href="/x">t</a>`);
    const el = locateElement(source, at(source, '<a id="l" href="/x">t</a>'));
    expect(el?.tagName).toBe("a");
    expect(el?.attrValues.href).toEqual(at(source, "/x"));
    expect(el?.endTag).toEqual(at(source, "</a>"));
  });
});

describe("resolveInlineAnchor", () => {
  it("resolves a unique inline link by its reported href", () => {
    const source = SHELL(`<p>See <a href="https://x.example">link</a> here</p>`);
    const p = at(source, `<p>See <a href="https://x.example">link</a> here</p>`);
    const result = resolveInlineAnchor(source, p, { href: "https://x.example" });
    expect(result?.kind).toBe("link");
    expect(source.slice(result!.element.range.start, result!.element.range.end)).toBe(
      `<a href="https://x.example">link</a>`,
    );
  });

  it("resolves a unique inline image by its reported src", () => {
    const source = SHELL(`<p><img src="a.png" alt="x"></p>`);
    const p = at(source, `<p><img src="a.png" alt="x"></p>`);
    const result = resolveInlineAnchor(source, p, { src: "a.png" });
    expect(result?.kind).toBe("image");
    expect(source.slice(result!.element.range.start, result!.element.range.end)).toBe(
      `<img src="a.png" alt="x">`,
    );
  });

  it("fails closed when the reported value matches multiple authored anchors", () => {
    const source = SHELL(`<p><a href="/same">a</a> <a href="/same">b</a></p>`);
    const p = at(source, `<p><a href="/same">a</a> <a href="/same">b</a></p>`);
    expect(resolveInlineAnchor(source, p, { href: "/same" })).toBeNull();
  });

  it("fails closed when no anchor matches the reported value", () => {
    const source = SHELL(`<p><a href="/x">a</a></p>`);
    const p = at(source, `<p><a href="/x">a</a></p>`);
    expect(resolveInlineAnchor(source, p, { href: "/other" })).toBeNull();
  });

  it("matches a decoded reported value against the raw authored slice", () => {
    const source = SHELL(`<p><a href="https://x.example?a=1&amp;b=2">link</a></p>`);
    const p = at(source, `<p><a href="https://x.example?a=1&amp;b=2">link</a></p>`);
    const result = resolveInlineAnchor(source, p, { href: "https://x.example?a=1&b=2" });
    expect(result?.kind).toBe("link");
  });
});

describe("insertSibling / imageInsert / rawReplace", () => {
  it("insertSibling adds a sibling after the anchor block", () => {
    const source = SHELL(`<p>a</p><p>b</p>`);
    const first = at(source, "<p>a</p>");
    const next = commitPlan(
      source,
      insertSiblingPlan(source, first, "section", "after", rev(source)),
    );
    expect(next).toBe(SHELL(`<p>a</p><section></section><p>b</p>`));
  });

  it("insertSibling adds a sibling before the anchor block", () => {
    const source = SHELL(`<p>a</p><p>b</p>`);
    const second = at(source, "<p>b</p>");
    const next = commitPlan(
      source,
      insertSiblingPlan(source, second, "blockquote", "before", rev(source)),
    );
    expect(next).toBe(SHELL(`<p>a</p><blockquote></blockquote><p>b</p>`));
  });

  it("insertSibling adds an empty table (block inserter)", () => {
    const source = SHELL(`<p>a</p>`);
    const p = at(source, "<p>a</p>");
    const next = commitPlan(source, insertSiblingPlan(source, p, "table", "after", rev(source)));
    expect(next).toBe(SHELL(`<p>a</p><table></table>`));
  });

  it("insertSibling adds a divider as a self-closing hr, not a paired tag", () => {
    const source = SHELL(`<p>a</p>`);
    const p = at(source, "<p>a</p>");
    const next = commitPlan(source, insertSiblingPlan(source, p, "hr", "after", rev(source)));
    expect(next).toBe(SHELL(`<p>a</p><hr>`));
  });

  it("imageInsert places an img at the start or end of the block inner content", () => {
    const source = SHELL(`<p>text</p>`);
    const p = at(source, "<p>text</p>");
    const atStart = commitPlan(source, imageInsertPlan(source, p, "a.png", "start", rev(source)));
    expect(atStart).toBe(SHELL(`<p><img src="a.png">text</p>`));
    const atEnd = commitPlan(source, imageInsertPlan(source, p, "b.png", "end", rev(source)));
    expect(atEnd).toBe(SHELL(`<p>text<img src="b.png"></p>`));
  });

  it("imageInsert escapes the src quote", () => {
    const source = SHELL(`<p>text</p>`);
    const p = at(source, "<p>text</p>");
    const next = commitPlan(source, imageInsertPlan(source, p, 'a"b.png', "start", rev(source)));
    expect(next).toContain('<img src="a&quot;b.png">');
  });

  it("rawReplace swaps an exact source slice", () => {
    const source = SHELL(`<div data-keep="1">locked</div>`);
    const inner = at(source, "locked");
    const next = commitPlan(source, rawReplacePlan(source, inner, "replaced", rev(source)));
    expect(next).toContain('<div data-keep="1">replaced</div>');
  });

  it("rawReplace fails closed on a stale revision", () => {
    const source = SHELL(`<div>locked</div>`);
    const inner = at(source, "locked");
    expect(() => commitPlan(source, rawReplacePlan(source, inner, "x", "stale-rev"))).toThrowError(
      expect.objectContaining({ code: "stale-revision" }),
    );
  });
});

describe("planInlineTextReplace — VR-P0-7 narrow intra-block surgery", () => {
  // The Visual editor's round trip is LOSSY: it does not model every authored attribute, so
  // reserializing a whole block rewrites untouched inline content. Narrow surgery must patch
  // ONLY the top-level children whose plain-text identity actually changed.
  const source = SHELL(`<p>Hello <span class="brand" data-origin="legacy">world</span></p>`);
  const inner = `Hello <span class="brand" data-origin="legacy">world</span>`;
  const innerRange = at(source, inner);
  const block = at(source, `<p>${inner}</p>`);

  const commitInner = (patches: NonNullable<ReturnType<typeof planInlineTextReplace>>) =>
    commitPlan(source, {
      operation: "replaceText",
      expectedRevision: rev(source),
      mutationBoundary: { ...innerRange },
      impactBoundary: { ...block },
      patches,
    });

  it("keeps an untouched span's exact bytes when only neighbouring text changed", () => {
    // What the lossy editor round trip produces — note the dropped attributes.
    const patches = planInlineTextReplace(source, innerRange, `Hi <span>world</span>`);
    expect(patches).not.toBeNull();
    // Narrow: the ONLY patch is the changed text node; the span is never touched.
    expect(patches).toEqual([{ range: at(source, "Hello "), expectedText: "Hello ", text: "Hi " }]);
    expect(commitInner(patches!)).toContain(
      `<p>Hi <span class="brand" data-origin="legacy">world</span></p>`,
    );
  });

  it("preserves authored data attributes, entities, quote style, whitespace, and nested inline bytes", () => {
    const authored = `<p data-block='root'>  Hello&nbsp;<span data-origin='legacy' title="A &amp; B"><em data-depth='1'>world</em></span>  tail  </p>`;
    const fixture = SHELL(authored);
    const fixtureInner = `  Hello&nbsp;<span data-origin='legacy' title="A &amp; B"><em data-depth='1'>world</em></span>  tail  `;
    const fixtureBlock = at(fixture, authored);
    const patches = planInlineTextReplace(
      fixture,
      at(fixture, fixtureInner),
      `  Hi&nbsp;<span><em>world</em></span>  tail  `,
    );
    expect(patches).not.toBeNull();
    const next = commitPlan(fixture, {
      operation: "replaceText",
      expectedRevision: rev(fixture),
      mutationBoundary: at(fixture, fixtureInner),
      impactBoundary: fixtureBlock,
      patches: patches!,
    });
    expect(next).toContain(
      `<p data-block='root'>  Hi&nbsp;<span data-origin='legacy' title="A &amp; B"><em data-depth='1'>world</em></span>  tail  </p>`,
    );
  });

  it("patches only the changed child when the inline element's own text changes", () => {
    const patches = planInlineTextReplace(source, innerRange, `Hello <span>WORLD</span>`);
    expect(patches).not.toBeNull();
    expect(patches).toHaveLength(1);
    // The leading text node & authored span bytes survive; only nested text changes.
    expect(commitInner(patches!)).toContain(
      `<p>Hello <span class="brand" data-origin="legacy">WORLD</span></p>`,
    );
  });

  it("preserves an authored link's unknown attributes while its nested text changes", () => {
    const authored = `<p>Before <a data-origin="x" href='https://example.test/?q=a&amp;b'>old</a> after</p>`;
    const fixture = SHELL(authored);
    const fixtureInner = `Before <a data-origin="x" href='https://example.test/?q=a&amp;b'>old</a> after`;
    const patches = planInlineTextReplace(
      fixture,
      at(fixture, fixtureInner),
      `Before <a href="https://example.test/?q=a&b">new</a> after`,
    );
    expect(patches).not.toBeNull();
    const next = commitPlan(fixture, {
      operation: "replaceText",
      expectedRevision: rev(fixture),
      mutationBoundary: at(fixture, fixtureInner),
      impactBoundary: at(fixture, authored),
      patches: patches!,
    });
    expect(next).toContain(`<a data-origin="x" href='https://example.test/?q=a&amp;b'>new</a>`);
  });

  it("keeps an authored span wrapper when visual output adds bold below it", () => {
    const authored = `<p><span class="brand">world</span></p>`;
    const fixture = SHELL(authored);
    const fixtureInner = `<span class="brand">world</span>`;
    const patches = planInlineTextReplace(
      fixture,
      at(fixture, fixtureInner),
      `<span><strong>world</strong></span>`,
    );
    expect(patches).not.toBeNull();
    const next = commitPlan(fixture, {
      operation: "replaceText",
      expectedRevision: rev(fixture),
      mutationBoundary: at(fixture, fixtureInner),
      impactBoundary: at(fixture, authored),
      patches: patches!,
    });
    expect(next).toContain(`<span class="brand"><strong>world</strong></span>`);
  });

  it("patches supported style values while preserving unrelated declarations and quoting", () => {
    const authored = `<p><span class='brand' style='color:blue; --custom:x'>world</span></p>`;
    const fixture = SHELL(authored);
    const fixtureInner = `<span class='brand' style='color:blue; --custom:x'>world</span>`;
    const patches = planInlineTextReplace(
      fixture,
      at(fixture, fixtureInner),
      `<span><span style="font-size:18pt;color:#E5484D">world</span></span>`,
    );
    expect(patches).not.toBeNull();
    const next = commitPlan(fixture, {
      operation: "replaceText",
      expectedRevision: rev(fixture),
      mutationBoundary: at(fixture, fixtureInner),
      impactBoundary: at(fixture, authored),
      patches: patches!,
    });
    expect(next).toContain(
      `<span class='brand' style='color:blue; --custom:x'><span style="font-size:18pt;color:#E5484D">world</span></span>`,
    );
  });

  it("updates a style-only authored span without rewriting its quote style", () => {
    const authored = `<p><span style='color:blue; --custom:x'>world</span></p>`;
    const fixture = SHELL(authored);
    const fixtureInner = `<span style='color:blue; --custom:x'>world</span>`;
    const patches = planInlineTextReplace(
      fixture,
      at(fixture, fixtureInner),
      `<span style="font-size:18pt;color:#E5484D">world</span>`,
    );
    expect(patches).not.toBeNull();
    const next = commitPlan(fixture, {
      operation: "replaceText",
      expectedRevision: rev(fixture),
      mutationBoundary: at(fixture, fixtureInner),
      impactBoundary: at(fixture, authored),
      patches: patches!,
    });
    expect(next).toContain(`<span style='color:#E5484D; --custom:x;font-size:18pt'>world</span>`);
  });

  it("keeps an authored link opening tag when visual output adds nested strong", () => {
    const authored = `<p><a data-origin="x" href='https://example.test/?q=a&amp;b'>world</a></p>`;
    const fixture = SHELL(authored);
    const fixtureInner = `<a data-origin="x" href='https://example.test/?q=a&amp;b'>world</a>`;
    const patches = planInlineTextReplace(
      fixture,
      at(fixture, fixtureInner),
      `<a href="https://example.test/?q=a&b"><strong>world</strong></a>`,
    );
    expect(patches).not.toBeNull();
    const next = commitPlan(fixture, {
      operation: "replaceText",
      expectedRevision: rev(fixture),
      mutationBoundary: at(fixture, fixtureInner),
      impactBoundary: at(fixture, authored),
      patches: patches!,
    });
    expect(next).toContain(
      `<a data-origin="x" href='https://example.test/?q=a&amp;b'><strong>world</strong></a>`,
    );
  });

  it("keeps an attr-bearing sibling when formatting splits a neighbouring text segment", () => {
    const authored = `<p>plain <span class='brand' data-origin="x">world</span></p>`;
    const fixture = SHELL(authored);
    const fixtureInner = `plain <span class='brand' data-origin="x">world</span>`;
    const patches = planInlineTextReplace(
      fixture,
      at(fixture, fixtureInner),
      `<strong>plain</strong> <span>world</span>`,
    );
    expect(patches).not.toBeNull();
    const plan = {
      operation: "replaceText" as const,
      expectedRevision: rev(fixture),
      mutationBoundary: at(fixture, fixtureInner),
      impactBoundary: at(fixture, authored),
      patches: patches!,
    };
    const committed = commitHtmlMutation(fixture, plan);
    expect(committed.source).toContain(
      `<p><strong>plain</strong> <span class='brand' data-origin="x">world</span></p>`,
    );
    expect(commitHtmlMutation(committed.source, committed.inversePlan).source).toBe(fixture);
  });

  it("keeps multiple authored siblings when formatting a neighbour and changing one wrapper text", () => {
    const authored = `<p>plain <span data-origin='x'>world</span><a data-keep="y" href='/x'>link</a></p>`;
    const fixture = SHELL(authored);
    const fixtureInner = `plain <span data-origin='x'>world</span><a data-keep="y" href='/x'>link</a>`;
    const patches = planInlineTextReplace(
      fixture,
      at(fixture, fixtureInner),
      `<strong>plain</strong> <span>WORLD</span><a href="/x">link</a>`,
    );
    expect(patches).not.toBeNull();
    const next = commitPlan(fixture, {
      operation: "replaceText",
      expectedRevision: rev(fixture),
      mutationBoundary: at(fixture, fixtureInner),
      impactBoundary: at(fixture, authored),
      patches: patches!,
    });
    expect(next).toContain(
      `<p><strong>plain</strong> <span data-origin='x'>WORLD</span><a data-keep="y" href='/x'>link</a></p>`,
    );
  });

  it("fails closed when repeated stable anchors make correspondence ambiguous", () => {
    const authored = `<p>plain <span data-a='1'>one</span><span data-b="2">one</span></p>`;
    const fixture = SHELL(authored);
    const fixtureInner = `plain <span data-a='1'>one</span><span data-b="2">one</span>`;
    expect(
      planInlineTextReplace(
        fixture,
        at(fixture, fixtureInner),
        `<strong>plain</strong> <span>one</span>`,
      ),
    ).toBeNull();
  });

  it("returns no patches when nothing semantically changed", () => {
    expect(planInlineTextReplace(source, innerRange, `Hello <span>world</span>`)).toEqual([]);
  });

  it("fails closed to whole-range regeneration on a structural edit", () => {
    // A new top-level child means the 1:1 shape match is gone — narrow mapping is unsound.
    expect(
      planInlineTextReplace(source, innerRange, `Hello <span>world</span><em>new</em>`),
    ).toBeNull();
  });
});
