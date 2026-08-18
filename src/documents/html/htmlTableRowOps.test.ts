// @vitest-environment node
import { describe, expect, it } from "vitest";
import { commitHtmlMutation } from "./htmlMutationEngine";
import { sourceChecksum } from "./sourceMap";
import {
  HtmlOperationError,
  tableDeleteRowPlan,
  tableInsertRowPlan,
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

describe("tableInsertRowPlan (grid-aware column count)", () => {
  it("inserts a row with the full grid column count when the first row has a colspan cell", () => {
    // Grid has 3 columns: A1 spans columns 0-1 (colspan=2), A3 owns column 2.
    const source = SHELL(
      `<table><tbody><tr><td colspan="2">A1</td><td>A3</td></tr><tr><td>B1</td><td>B2</td><td>B3</td></tr></tbody></table>`,
    );
    const table = at(
      source,
      `<table><tbody><tr><td colspan="2">A1</td><td>A3</td></tr><tr><td>B1</td><td>B2</td><td>B3</td></tr></tbody></table>`,
    );
    const row1 = at(source, `<tr><td colspan="2">A1</td><td>A3</td></tr>`);
    const next = commitPlan(source, tableInsertRowPlan(source, table, row1, "after", rev(source)));

    const insertedRow = next.match(/<tr><td><\/td><td><\/td><td><\/td><\/tr>/);
    expect(insertedRow).not.toBeNull();
    expect(next).toContain(
      `<tr><td colspan="2">A1</td><td>A3</td></tr><tr><td></td><td></td><td></td></tr><tr><td>B1</td><td>B2</td><td>B3</td></tr>`,
    );
  });

  it("still inserts a plain row matching the column count on a non-spanned 3x3 table", () => {
    const source = SHELL(
      `<table><tbody><tr><td>A</td><td>B</td><td>C</td></tr><tr><td>D</td><td>E</td><td>F</td></tr><tr><td>G</td><td>H</td><td>I</td></tr></tbody></table>`,
    );
    const table = at(
      source,
      `<table><tbody><tr><td>A</td><td>B</td><td>C</td></tr><tr><td>D</td><td>E</td><td>F</td></tr><tr><td>G</td><td>H</td><td>I</td></tr></tbody></table>`,
    );
    const row1 = at(source, `<tr><td>A</td><td>B</td><td>C</td></tr>`);
    const next = commitPlan(source, tableInsertRowPlan(source, table, row1, "after", rev(source)));
    expect(next).toContain(
      `<tr><td>A</td><td>B</td><td>C</td></tr><tr><td></td><td></td><td></td></tr><tr><td>D</td><td>E</td><td>F</td></tr>`,
    );
  });
});

describe("tableDeleteRowPlan (rowspan-safe)", () => {
  it("rejects deleting a row whose own cell has rowspan > 1", () => {
    const source = SHELL(
      `<table><tbody><tr><td rowspan="2">R1</td><td>C1</td></tr><tr><td>C2</td></tr></tbody></table>`,
    );
    const table = at(
      source,
      `<table><tbody><tr><td rowspan="2">R1</td><td>C1</td></tr><tr><td>C2</td></tr></tbody></table>`,
    );
    const row1 = at(source, `<tr><td rowspan="2">R1</td><td>C1</td></tr>`);
    expect(() => tableDeleteRowPlan(source, table, row1, rev(source))).toThrowError(
      HtmlOperationError,
    );
  });

  it("rejects deleting a row that is covered by an earlier row's rowspan", () => {
    const source = SHELL(
      `<table><tbody><tr><td rowspan="2">R1</td><td>C1</td></tr><tr><td>C2</td></tr></tbody></table>`,
    );
    const table = at(
      source,
      `<table><tbody><tr><td rowspan="2">R1</td><td>C1</td></tr><tr><td>C2</td></tr></tbody></table>`,
    );
    const row2 = at(source, `<tr><td>C2</td></tr>`);
    expect(() => tableDeleteRowPlan(source, table, row2, rev(source))).toThrowError(
      HtmlOperationError,
    );
  });

  it("deletes an ordinary row from a plain table", () => {
    const source = SHELL(
      `<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table>`,
    );
    const table = at(
      source,
      `<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table>`,
    );
    const row1 = at(source, `<tr><td>A</td><td>B</td></tr>`);
    const next = commitPlan(source, tableDeleteRowPlan(source, table, row1, rev(source)));
    expect(next).toBe(SHELL(`<table><tbody><tr><td>C</td><td>D</td></tr></tbody></table>`));
  });
});
