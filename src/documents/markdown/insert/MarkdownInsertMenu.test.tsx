// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { markdownHybridSchema } from "../markdownHybridSchema";
import { MarkdownInsertMenu } from "./MarkdownInsertMenu";

afterEach(() => cleanup());

describe("MarkdownInsertMenu", () => {
  it("renders a button per template", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "",
    });
    const { container } = render(<MarkdownInsertMenu core={core} insertAt={0} />);
    const buttons = container.querySelectorAll('[data-testid^="md-insert-"]');
    expect(buttons.length).toBeGreaterThan(0);
  });

  it("opens an accessible picker, then inserts the fallback snippet in source-only hosts", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "",
    });
    let caret = -1;
    let closed = false;
    const { getByTestId } = render(
      <MarkdownInsertMenu
        core={core}
        insertAt={0}
        onAfterInsert={(c) => (caret = c)}
        onClose={() => (closed = true)}
      />,
    );
    fireEvent.click(getByTestId("md-insert-table"));
    expect(getByTestId("md-table-picker")).toBeInTheDocument();
    expect(getByTestId("md-table-cell-2-2")).toHaveAttribute("aria-label", "2 rows by 2 columns");
    fireEvent.click(getByTestId("md-table-cell-3-2"));
    expect(core.snapshot().logicalSource).toContain("Column A");
    expect(caret).toBeGreaterThan(0);
    expect(closed).toBe(true);
  });

  it("moves picker dimensions with arrow keys", () => {
    const core = MarkdownDocumentCore.create({ documentId: "t", initialLogicalSource: "" });
    const { getByTestId, getByText } = render(<MarkdownInsertMenu core={core} insertAt={0} />);

    fireEvent.click(getByTestId("md-insert-table"));
    const grid = getByTestId("md-table-picker").querySelector('[role="grid"]');
    expect(grid).not.toBeNull();
    fireEvent.keyDown(grid!, { key: "ArrowRight" });
    fireEvent.keyDown(grid!, { key: "ArrowDown" });
    expect(getByText("3 columns × 3 rows")).toBeInTheDocument();
  });

  it("inserts selected dimensions through the existing table command", () => {
    const core = MarkdownDocumentCore.create({ documentId: "t", initialLogicalSource: "" });
    const host = document.createElement("div");
    const view = new EditorView(host, {
      state: EditorState.create({
        schema: markdownHybridSchema,
        doc: markdownHybridSchema.nodes.doc.create(null, [
          markdownHybridSchema.nodes.paragraph.create(),
        ]),
      }),
    });
    const { getByTestId } = render(
      <MarkdownInsertMenu core={core} insertAt={0} getEditorView={() => view} />,
    );

    fireEvent.click(getByTestId("md-insert-table"));
    fireEvent.click(getByTestId("md-table-cell-4-3"));
    expect(view.state.doc.firstChild?.type.name).toBe("table");
    expect(view.state.doc.firstChild?.childCount).toBe(4);
    expect(view.state.doc.firstChild?.firstChild?.childCount).toBe(3);
    view.destroy();
  });

  it("offers an image template with editable alt text", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "",
    });
    let caret = -1;
    const { getByTestId } = render(
      <MarkdownInsertMenu core={core} insertAt={0} onAfterInsert={(next) => (caret = next)} />,
    );

    fireEvent.click(getByTestId("md-insert-image"));

    expect(core.snapshot().logicalSource).toBe("![alt text](image-path-or-url)");
    expect(caret).toBe(2);
  });
});
