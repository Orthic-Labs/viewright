// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { markdownHybridSchema } from "../markdownHybridSchema";
import { MarkdownTableControls } from "./MarkdownTableControls";
import { createMarkdownTable, getMarkdownTableContext } from "./markdownTableCommands";

afterEach(() => cleanup());

function makeView(rows: number, columns: number) {
  const table = createMarkdownTable(markdownHybridSchema, rows, columns);
  if (!table) throw new Error("table fixture could not be created");
  const host = document.createElement("div");
  document.body.appendChild(host);
  return new EditorView(host, {
    state: EditorState.create({
      schema: markdownHybridSchema,
      doc: markdownHybridSchema.nodes.doc.create(null, [table]),
    }),
  });
}

describe("MarkdownTableControls", () => {
  it("shows disabled states for minimum table dimensions", () => {
    const view = makeView(2, 1);
    render(<MarkdownTableControls view={view} context={getMarkdownTableContext(view.state)} />);

    expect(screen.getByTestId("md-table-delete-row")).toBeDisabled();
    expect(screen.getByTestId("md-table-delete-column")).toBeDisabled();
    expect(screen.getByTestId("md-table-add-row-after")).toBeEnabled();
    expect(screen.getByRole("toolbar", { name: "Table controls" })).toHaveTextContent("2×1");
    view.destroy();
  });

  it("runs structural and alignment commands through EditorView", () => {
    const view = makeView(2, 2);
    const { rerender } = render(
      <MarkdownTableControls view={view} context={getMarkdownTableContext(view.state)} />,
    );

    fireEvent.click(screen.getByTestId("md-table-add-row-after"));
    expect(view.state.doc.firstChild?.childCount).toBe(3);
    rerender(<MarkdownTableControls view={view} context={getMarkdownTableContext(view.state)} />);
    fireEvent.click(screen.getByTestId("md-table-align-center"));
    expect(view.state.doc.firstChild?.attrs.align).toEqual(["center", null]);
    view.destroy();
  });
});
