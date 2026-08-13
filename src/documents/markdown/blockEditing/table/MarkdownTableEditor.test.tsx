// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { MarkdownTableEditor } from "./MarkdownTableEditor";

afterEach(() => cleanup());

const SOURCE = "| A | B |\n| --- | --- |\n| 1 | 2 |\n";

function setup(): {
  core: MarkdownDocumentCore;
  range: { from: number; to: number };
} {
  const core = MarkdownDocumentCore.create({
    documentId: "t",
    initialLogicalSource: SOURCE,
  });
  return { core, range: { from: 0, to: SOURCE.length } };
}

describe("MarkdownTableEditor", () => {
  it("renders the table grid", () => {
    const { core, range } = setup();
    const { container } = render(<MarkdownTableEditor core={core} range={range} />);
    expect(container.querySelector('[data-testid="markdown-table-editor"]')).toBeTruthy();
  });

  it("adds a row", () => {
    const { core, range } = setup();
    const { getByTestId } = render(<MarkdownTableEditor core={core} range={range} />);
    fireEvent.click(getByTestId("md-table-add-row"));
    const after = core.snapshot().logicalSource;
    const lines = after.split("\n").filter((l) => l.startsWith("|"));
    expect(lines.length).toBe(4); // header + sep + 2 body rows
  });

  it("adds a column", () => {
    const { core, range } = setup();
    const { getByTestId } = render(<MarkdownTableEditor core={core} range={range} />);
    fireEvent.click(getByTestId("md-table-add-col"));
    const after = core.snapshot().logicalSource;
    // Header now has 3 columns.
    expect(after.split("\n")[0]!.split("|").length).toBe(5); // | + A + | + B + | + "" + |
  });

  it("edits header cells in source-grid fallback", () => {
    const { core, range } = setup();
    const { container } = render(<MarkdownTableEditor core={core} range={range} />);
    const header = container.querySelector("thead input");
    expect(header).toBeTruthy();
    fireEvent.change(header!, { target: { value: "Updated" } });
    expect(core.snapshot().logicalSource).toContain("| Updated | B |");
  });

  it("keeps minimum one body row and one column", () => {
    const source = "| A |\n| --- |\n| 1 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "minimum",
      initialLogicalSource: source,
    });
    const { getByTestId } = render(
      <MarkdownTableEditor core={core} range={{ from: 0, to: source.length }} />,
    );
    fireEvent.click(getByTestId("md-table-del-row-0"));
    fireEvent.click(getByTestId("md-table-del-col-0"));
    expect(core.snapshot().logicalSource).toBe(source);
  });

  it("returns an error message for invalid input", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "not a table",
    });
    const { container } = render(
      <MarkdownTableEditor core={core} range={{ from: 0, to: "not a table".length }} />,
    );
    expect(container.querySelector('[data-testid="markdown-table-editor-invalid"]')).toBeTruthy();
  });
});
