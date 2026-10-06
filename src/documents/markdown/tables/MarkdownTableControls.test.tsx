// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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
});
