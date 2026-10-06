// @vitest-environment node
import { describe, expect, it } from "vitest";
import { commitHtmlMutation } from "./htmlMutationEngine";
import { sourceChecksum } from "./sourceMap";
import {
  HtmlOperationError,
  imageInsertPlan,
  insertSiblingPlan,
  listInsertItemPlan,
  locateElement,
  moveSiblingPlan,
  planInlineTextReplace,
  planStructuralOp,
  rawReplacePlan,
  renameBlockPlan,
  resolveInlineAnchor,
  tableDeleteColumnPlan,
  tableInsertColumnPlan,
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

describe("renameBlock", () => {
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

describe("moveSibling", () => {
  it("rejects moving up with no preceding sibling", () => {
    const source = SHELL(`<p>a</p><p>b</p>`);
    expect(() => moveSiblingPlan(source, at(source, "<p>a</p>"), "up", rev(source))).toThrow(
      HtmlOperationError,
    );
  });

  it("rejects moving down with no following sibling", () => {
    const source = SHELL(`<p>a</p><p>b</p>`);
    expect(() => moveSiblingPlan(source, at(source, "<p>b</p>"), "down", rev(source))).toThrow(
      HtmlOperationError,
    );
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

  it("inserts an item before the anchor", () => {
    const next = commitPlan(source, listInsertItemPlan(source, ul, second, "before", rev(source)));
    expect(next).toBe(SHELL(`<ul><li>one</li><li></li><li>two</li></ul>`));
  });
});

describe("table grid model (colspan/rowspan)", () => {
  const rowspanSource = SHELL(
    `<table><tbody><tr><td rowspan="2">R1</td><td>C1</td></tr><tr><td>C2</td></tr></tbody></table>`,
  );
  const rowspanTable = at(
    rowspanSource,
    `<table><tbody><tr><td rowspan="2">R1</td><td>C1</td></tr><tr><td>C2</td></tr></tbody></table>`,
  );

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

  it("rejects a list action on a table surface", () => {
    expect(() =>
      planStructuralOp(tableSource, "table", "insertItem", cellA, rev(tableSource)),
    ).toThrowError(HtmlOperationError);
  });
});

describe("imageReplace + locateElement", () => {
  it("locateElement returns tag, ranges and attr values", () => {
    const source = SHELL(`<a id="l" href="/x">t</a>`);
    const el = locateElement(source, at(source, '<a id="l" href="/x">t</a>'));
    expect(el?.tagName).toBe("a");
    expect(el?.attrValues.href).toEqual(at(source, "/x"));
    expect(el?.endTag).toEqual(at(source, "</a>"));
  });
});

describe("resolveInlineAnchor", () => {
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
