import { describe, expect, it } from "vitest";
import {
  parseMarkdownTable,
  stringifyMarkdownTable,
  insertRow,
  deleteRow,
  insertColumn,
  deleteColumn,
} from "./tableModel";

const SAMPLE = "| A | B | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n";

describe("parseMarkdownTable", () => {
  it("parses a simple table", () => {
    const model = parseMarkdownTable(SAMPLE, 0, SAMPLE.length);
    expect(model).not.toBeNull();
    expect(model?.header.cells.map((c) => c.text)).toEqual(["A", "B", "C"]);
    expect(model?.rows).toHaveLength(2);
    expect(model?.rows[0]?.cells.map((c) => c.text)).toEqual(["1", "2", "3"]);
  });

  it("returns null when the source is not a table", () => {
    expect(parseMarkdownTable("not a table", 0, 11)).toBeNull();
  });

  it("recognizes alignments", () => {
    const source = "| A | B | C |\n| :--- | ---: | :---: |\n";
    const model = parseMarkdownTable(source, 0, source.length);
    expect(model?.alignments).toEqual(["left", "right", "center"]);
  });
});

describe("stringifyMarkdownTable", () => {
  it("round-trips a parsed table", () => {
    const model = parseMarkdownTable(SAMPLE, 0, SAMPLE.length)!;
    expect(stringifyMarkdownTable(model)).toBe(SAMPLE);
  });
});

describe("row operations", () => {
  it("inserts a row at the requested index", () => {
    const model = parseMarkdownTable(SAMPLE, 0, SAMPLE.length)!;
    const updated = insertRow(model, 0, { cells: [{ text: "x" }, { text: "y" }, { text: "z" }] });
    expect(updated.rows[0]!.cells[0]!.text).toBe("x");
    expect(updated.rows).toHaveLength(3);
  });

  it("deletes a row at the requested index", () => {
    const model = parseMarkdownTable(SAMPLE, 0, SAMPLE.length)!;
    const updated = deleteRow(model, 0);
    expect(updated.rows).toHaveLength(1);
    expect(updated.rows[0]!.cells[0]!.text).toBe("4");
  });
});

describe("column operations", () => {
  it("inserts a column with the requested alignment", () => {
    const model = parseMarkdownTable(SAMPLE, 0, SAMPLE.length)!;
    const updated = insertColumn(model, 1, "right");
    expect(updated.header.cells).toHaveLength(4);
    expect(updated.alignments[1]).toBe("right");
    expect(updated.rows[0]!.cells).toHaveLength(4);
  });

  it("deletes a column at the requested index", () => {
    const model = parseMarkdownTable(SAMPLE, 0, SAMPLE.length)!;
    const updated = deleteColumn(model, 1);
    expect(updated.header.cells).toHaveLength(2);
    expect(updated.rows[0]!.cells).toHaveLength(2);
  });
});
