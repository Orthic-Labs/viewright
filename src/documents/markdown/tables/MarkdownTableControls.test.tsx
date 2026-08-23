// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { markdownHybridSchema } from "../markdownHybridSchema";
import { MarkdownTableToolbarGroup } from "./MarkdownTableControls";
import {
  createMarkdownTable,
  getMarkdownTableContext,
  insertMarkdownTable,
  markdownTableAddColumnAfter,
  markdownTableAddRowAfter,
  markdownTableNextCell,
  markdownTablePlugins,
  setMarkdownTableAlignment,
  type MarkdownTableContext,
} from "./markdownTableCommands";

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

function makeCommandView() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  return new EditorView(host, {
    state: EditorState.create({
      schema: markdownHybridSchema,
      doc: markdownHybridSchema.nodes.doc.create(null, [
        markdownHybridSchema.nodes.paragraph.create(),
      ]),
      plugins: markdownTablePlugins(),
    }),
  });
}

describe("MarkdownTableToolbarGroup", () => {
  it("shows the table dimensions and exposes stable accessible names for each dropdown/button", () => {
    const view = makeView(2, 2);
    render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    for (const name of ["Table", "Row", "Column", "Align"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Table" })).toHaveTextContent("Table 2×2");
    view.destroy();
  });

  it("renders no separate 'Table controls' toolbar landmark — it is a fragment inside the top toolbar", () => {
    const view = makeView(2, 2);
    render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    expect(screen.queryByRole("toolbar", { name: "Table controls" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("markdown-table-controls")).not.toBeInTheDocument();
    view.destroy();
  });

  it("disables delete-row/delete-column at minimum dimensions, with a contextual title but a stable item label", () => {
    const view = makeView(2, 1); // MIN_ROWS=2, MIN_COLUMNS=1
    render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Row" }));
    const deleteRow = screen.getByRole("menuitem", { name: "Delete row" });
    expect(deleteRow).toBeDisabled();
    expect(deleteRow).toHaveAttribute("title", "Cannot delete row: table has minimum rows");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Column" }));
    const deleteColumn = screen.getByRole("menuitem", { name: "Delete column" });
    expect(deleteColumn).toBeDisabled();
    expect(deleteColumn).toHaveAttribute(
      "title",
      "Cannot delete column: table has minimum columns",
    );
    view.destroy();
  });

  it("disables insert-row/insert-column at maximum dimensions (via a synthetic context — no need to build a 200-row table)", () => {
    const view = makeView(2, 2);
    const maxedContext: MarkdownTableContext = {
      rows: 200,
      columns: 50,
      canAddRow: false,
      canDeleteRow: true,
      canAddColumn: false,
      canDeleteColumn: true,
    };
    render(<MarkdownTableToolbarGroup context={maxedContext} getEditorView={() => view} />);

    fireEvent.mouseDown(screen.getByRole("button", { name: "Row" }));
    const insertAbove = screen.getByRole("menuitem", { name: "Insert above" });
    expect(insertAbove).toBeDisabled();
    expect(insertAbove).toHaveAttribute("title", "Cannot add row: maximum rows reached");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Column" }));
    const insertBefore = screen.getByRole("menuitem", { name: "Insert before" });
    expect(insertBefore).toBeDisabled();
    expect(insertBefore).toHaveAttribute("title", "Cannot add column: maximum columns reached");
    view.destroy();
  });

  it("dispatches insert-below and delete-row through the Row dropdown, using the shared editor view", () => {
    const view = makeView(2, 2);
    const { rerender } = render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Row" }));
    fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Insert below" }));
    expect(view.state.doc.firstChild?.childCount).toBe(3);

    rerender(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Row" }));
    fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Delete row" }));
    expect(view.state.doc.firstChild?.childCount).toBe(2);
    view.destroy();
  });

  it("dispatches insert-after and delete-column through the Column dropdown, using the shared editor view", () => {
    const view = makeView(2, 2);
    const { rerender } = render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Column" }));
    fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Insert after" }));
    expect(view.state.doc.firstChild?.firstChild?.childCount).toBe(3);

    rerender(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Column" }));
    fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Delete column" }));
    expect(view.state.doc.firstChild?.firstChild?.childCount).toBe(2);
    view.destroy();
  });

  it("dispatches alignment through the Align dropdown, using the shared editor view", () => {
    const view = makeView(2, 2);
    render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Align" }));
    fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Center" }));
    expect(view.state.doc.firstChild?.attrs.align).toEqual(["center", null]);
    view.destroy();
  });

  it("keeps Delete table available under More, and dispatches it through the shared editor view", () => {
    const view = makeView(2, 2);
    render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Table" }));
    fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Delete table" }));
    expect(view.state.doc.firstChild?.type.name).not.toBe("table");
    view.destroy();
  });

  it("stamps structural commands with a table-structural intent (one action, one history entry)", () => {
    // Contract 14 CE-2A: toolbar structural commands must carry the explicit
    // intent meta so the core records them as isolated single entries.
    const view = makeView(2, 2);
    render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    const seen: unknown[] = [];
    // Wrap the view dispatch the way the toolbar does — via the command's own
    // dispatch callback — and capture what actually gets dispatched.
    const originalDispatch = view.dispatch.bind(view);
    view.dispatch = ((tr: Parameters<typeof originalDispatch>[0]) => {
      seen.push(tr.getMeta("viewright:markdown-intent"));
      return originalDispatch(tr);
    }) as typeof view.dispatch;
    fireEvent.mouseDown(screen.getByRole("button", { name: "Row" }));
    const insertBelow = screen.getByRole("menuitem", { name: "Insert below" });
    fireEvent.mouseDown(insertBelow);
    expect(seen).toContain("table-structural");
    view.destroy();
  });

  it("stamps insertion, row/column, alignment, and Tab-add-row through real EditorView dispatch", () => {
    const view = makeCommandView();
    const seen: string[] = [];
    const originalDispatch = view.dispatch.bind(view);
    view.dispatch = ((tr: Parameters<typeof originalDispatch>[0]) => {
      const intent = tr.getMeta("viewright:markdown-intent");
      if (intent) seen.push(String(intent));
      originalDispatch(tr);
    }) as typeof view.dispatch;

    expect(insertMarkdownTable(2, 2)(view.state, (tr) => view.dispatch(tr))).toBe(true);
    expect(markdownTableAddRowAfter(view.state, (tr) => view.dispatch(tr))).toBe(true);
    expect(markdownTableAddColumnAfter(view.state, (tr) => view.dispatch(tr))).toBe(true);
    expect(setMarkdownTableAlignment("center")(view.state, (tr) => view.dispatch(tr))).toBe(true);

    // Move caret to final cell, then Tab creates one new row through the PM keymap command.
    view.dispatch(
      view.state.tr.setSelection(
        TextSelection.near(view.state.doc.resolve(view.state.doc.content.size - 2), 1),
      ),
    );
    expect(markdownTableNextCell(view.state, (tr) => view.dispatch(tr))).toBe(true);
    expect(seen).toEqual([
      "table-structural",
      "table-structural",
      "table-structural",
      "table-structural",
      "table-structural",
    ]);
    expect(view.state.doc.firstChild?.childCount).toBe(4);
    view.destroy();
  });

  it("reveals the exact projected source range through onRevealSource", () => {
    const view = makeView(2, 2);
    const table = view.state.doc.firstChild;
    if (!table) throw new Error("missing table");
    view.updateState(
      EditorState.create({
        schema: markdownHybridSchema,
        doc: markdownHybridSchema.nodes.doc.create(null, [
          table.type.create({ ...table.attrs, sourceFrom: 7, sourceTo: 43 }, table.content),
        ]),
      }),
    );
    const onRevealSource = vi.fn();
    render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
        onRevealSource={onRevealSource}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Table" }));
    const source = screen.getByRole("menuitem", { name: "Open exact table source" });
    expect(source).toBeEnabled();
    fireEvent.mouseDown(source);
    expect(onRevealSource).toHaveBeenCalledWith({ from: 7, to: 43 });
    view.destroy();
  });

  it("disables Source when no projected source range is available", () => {
    const view = makeView(2, 2); // fixture has no sourceFrom/sourceTo attrs
    render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    fireEvent.mouseDown(screen.getByRole("button", { name: "Table" }));
    expect(screen.getByRole("menuitem", { name: "Open exact table source" })).toBeDisabled();
    view.destroy();
  });

  it("opens the Row dropdown through detail-0 keyboard/programmatic/native activation", () => {
    const view = makeView(2, 2);
    render(
      <MarkdownTableToolbarGroup
        context={getMarkdownTableContext(view.state)!}
        getEditorView={() => view}
      />,
    );
    // A keyboard/programmatic activation dispatches a click with detail 0 and no preceding
    // mousedown (jsdom's fireEvent.click default). The Row menu must open through that path.
    fireEvent.click(screen.getByRole("button", { name: "Row" }));
    expect(screen.getByRole("menuitem", { name: "Insert below" })).toBeInTheDocument();
    view.destroy();
  });
});
