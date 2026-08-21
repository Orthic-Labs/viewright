// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { MarkdownTableEditor } from "./MarkdownTableEditor";
import { BlockDraftProvider } from "../../../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../../../app/blockDrafts";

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

function renderEditor(core: MarkdownDocumentCore, range: { from: number; to: number }) {
  return render(
    <BlockDraftProvider registry={createBlockDraftRegistry()}>
      <MarkdownTableEditor core={core} range={range} />
    </BlockDraftProvider>,
  );
}

describe("MarkdownTableEditor", () => {
  it("renders the table grid", () => {
    const { core, range } = setup();
    const { container } = renderEditor(core, range);
    expect(container.querySelector('[data-testid="markdown-table-editor"]')).toBeTruthy();
  });

  it("adds a row", async () => {
    const { core, range } = setup();
    const { getByTestId } = renderEditor(core, range);
    fireEvent.click(getByTestId("md-table-add-row"));
    expect(core.snapshot().logicalSource).toBe(SOURCE);
    fireEvent.click(getByTestId("md-table-done"));
    await waitFor(() => {
      const lines = core
        .snapshot()
        .logicalSource.split("\n")
        .filter((l) => l.startsWith("|"));
      expect(lines.length).toBe(4);
    });
  });

  it("adds a column", async () => {
    const { core, range } = setup();
    const { getByTestId } = renderEditor(core, range);
    fireEvent.click(getByTestId("md-table-add-col"));
    expect(core.snapshot().logicalSource).toBe(SOURCE);
    fireEvent.click(getByTestId("md-table-done"));
    await waitFor(() =>
      expect(core.snapshot().logicalSource.split("\n")[0]!.split("|").length).toBe(5),
    );
  });

  it("edits header cells in source-grid fallback", async () => {
    const { core, range } = setup();
    const { container, getByTestId } = renderEditor(core, range);
    const header = container.querySelector("thead input");
    expect(header).toBeTruthy();
    fireEvent.change(header!, { target: { value: "Updated" } });
    expect(core.snapshot().logicalSource).toBe(SOURCE);
    fireEvent.click(getByTestId("md-table-done"));
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("| Updated | B |"));
  });

  it("keeps every aligned body cell addressable when one value changes", async () => {
    const source = "| Name | Value |\n|---|---:|\n| Alpha | 42 |\n| Beta | 84 |\n";
    const prefix = "Intro\n\n";
    const core = MarkdownDocumentCore.create({
      documentId: "aligned-body",
      initialLogicalSource: prefix + source,
    });
    const { container, getByTestId } = renderEditor(core, {
      from: prefix.length,
      to: prefix.length + source.length,
    });
    const bodyInputs = Array.from(container.querySelectorAll("tbody input"));
    expect(bodyInputs.map((input) => (input as HTMLInputElement).value)).toEqual([
      "Alpha",
      "42",
      "Beta",
      "84",
    ]);
    expect((container.querySelector('[aria-label="Row 2, Value"]') as HTMLInputElement).value).toBe(
      "84",
    );
    fireEvent.change(bodyInputs[0]!, { target: { value: "555" } });
    fireEvent.click(getByTestId("md-table-done"));
    await waitFor(() => {
      expect(core.snapshot().logicalSource).toBe(
        prefix + "| Name | Value |\n| --- | ---: |\n| 555 | 42 |\n| Beta | 84 |\n",
      );
    });
  });

  it("keeps minimum one body row and one column", () => {
    const source = "| A |\n| --- |\n| 1 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "minimum",
      initialLogicalSource: source,
    });
    const { getByTestId } = renderEditor(core, { from: 0, to: source.length });
    fireEvent.click(getByTestId("md-table-del-row-0"));
    fireEvent.click(getByTestId("md-table-del-col-0"));
    expect(core.snapshot().logicalSource).toBe(source);
  });

  it("returns an error message for invalid input", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "not a table",
    });
    const { container } = renderEditor(core, { from: 0, to: "not a table".length });
    expect(container.querySelector('[data-testid="markdown-table-editor-invalid"]')).toBeTruthy();
  });
});
