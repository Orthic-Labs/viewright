import { describe, expect, it } from "vitest";
import {
  collectMarkdownHeadings,
  collectSourceMapHeadings,
  formatMarkdownTables,
  insertTableTemplate,
  mermaidBlock,
} from "./markdownTools";
import { createInitialMarkdownSourceMap } from "./core/buildMarkdownSourceMap";
import { MarkdownNodeIdFactory } from "./core/MarkdownNodeIdFactory";

describe("markdownTools", () => {
  it("collects headings with source line numbers", () => {
    expect(collectMarkdownHeadings("# Alpha\n\nBody\n\n## Beta")).toEqual([
      { depth: 1, text: "Alpha", line: 1 },
      { depth: 2, text: "Beta", line: 5 },
    ]);
  });

  it("collects mapped headings without reparsing source", () => {
    const source = "# Alpha\n\nBody\n\n## Beta";
    const map = createInitialMarkdownSourceMap(source, 0, new MarkdownNodeIdFactory("test"));
    expect(collectSourceMapHeadings(source, map)).toEqual([
      { depth: 1, text: "Alpha", line: 1, id: "alpha" },
      { depth: 2, text: "Beta", line: 5, id: "beta" },
    ]);
  });

  it("inserts and formats pipe tables", () => {
    expect(insertTableTemplate(2, 2)).toBe(
      "| Column 1 | Column 2 |\n| --- | --- |\n| Cell | Cell |\n",
    );
    expect(formatMarkdownTables("| A | Long header |\n|---|---:|\n| x | 10 |")).toBe(
      "| A   | Long header |\n| --- | ----------: |\n| x   | 10          |",
    );
  });

  it("wraps Mermaid templates in a mermaid fence", () => {
    expect(mermaidBlock("flowchart TD\n  A --> B")).toBe(
      "```mermaid\nflowchart TD\n  A --> B\n```\n",
    );
  });
});
