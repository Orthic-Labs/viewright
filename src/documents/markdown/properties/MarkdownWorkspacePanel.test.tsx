// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { BlockDraftProvider } from "../../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../../app/blockDrafts";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import * as markdownAnalysis from "../analysis/analyzeMarkdown";
import { markdownHybridSchema } from "../markdownHybridSchema";
import { createMarkdownTable, getMarkdownTableContext } from "../tables/markdownTableCommands";
import { MarkdownWorkspacePanel } from "./MarkdownWorkspacePanel";

afterEach(() => {
  cleanup();
});

describe("MarkdownWorkspacePanel", () => {
  it("keeps a bounded toolbar in a fixed hero above document scrolling", async () => {
    const analyze = vi.spyOn(markdownAnalysis, "analyzeMarkdown");
    const core = MarkdownDocumentCore.create({
      documentId: "workspace",
      initialLogicalSource: "---\ntitle: Test\n---\n\n# One\n\n###### Six\n",
    });
    const jump = vi.fn();
    const scrollContainerRef = createRef<HTMLDivElement>();
    const onScroll = vi.fn();
    render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={jump}
        getInsertAt={() => 0}
        scrollContainerRef={scrollContainerRef}
        onScroll={onScroll}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    expect(screen.getByRole("toolbar", { name: "Markdown tools" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Highlight" })).toBeInTheDocument();
    // H1–H6 now live in one paragraph-style menu; H4–H6 stay reachable inside it.
    fireEvent.mouseDown(screen.getByRole("button", { name: "Paragraph style" }));
    for (const name of ["Heading 4", "Heading 5", "Heading 6"]) {
      expect(await screen.findByRole("menuitem", { name })).toBeInTheDocument();
    }
    expect(screen.getByTestId("markdown-canvas")).toBeInTheDocument();
    expect(screen.getByTestId("markdown-canvas").parentElement).toHaveClass(
      "min-h-0",
      "flex-1",
      "overflow-y-auto",
    );
    expect(scrollContainerRef.current).toBe(screen.getByTestId("markdown-canvas").parentElement);
    fireEvent.scroll(scrollContainerRef.current!);
    expect(onScroll).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("complementary", { name: "Markdown inspector" }),
    ).not.toBeInTheDocument();
    expect(analyze).not.toHaveBeenCalled();

    const toolbar = screen.getByRole("toolbar", { name: "Markdown tools" });
    const toolbarShell = toolbar.parentElement!;
    const hero = toolbarShell.parentElement!;
    // The inspector pills are a capsule inside the docked full-width hero; the hero stays a
    // top-connected chrome frame with a bottom border. Format tools float separately in Edit.
    expect(toolbar).toHaveClass("vr-capsule");
    expect(toolbarShell).toHaveClass("w-full", "max-w-full");
    expect(toolbarShell).not.toHaveClass("rounded-xl", "shadow-lg");
    expect(hero).toHaveAttribute("data-vr-markdown-hero");
    expect(hero).toHaveClass("shrink-0", "w-full", "border-b", "border-line", "bg-panel-2");
    expect(hero).not.toHaveClass("bg-ink");
    expect(hero).not.toHaveClass("sticky", "top-0");
    expect(hero).not.toHaveClass("h-0");
    fireEvent.click(within(toolbar).getByRole("button", { name: "Issues" }));
    expect(analyze).toHaveBeenCalled();
    fireEvent.click(within(toolbar).getByRole("button", { name: "Outline" }));
    expect(screen.getByRole("complementary", { name: "Markdown inspector" })).toHaveClass(
      "right-3",
      "top-16",
    );
    expect(screen.getByRole("button", { name: "H1 One" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "H6 Six" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "H1 One" }));
    expect(jump).toHaveBeenCalledTimes(1);

    fireEvent.click(within(toolbar).getByRole("button", { name: "Properties" }));
    expect(screen.getByLabelText("title")).toHaveValue("Test");

    fireEvent.click(within(toolbar).getByRole("button", { name: "Insert" }));
    expect(screen.getAllByRole("group")).toHaveLength(4);

    fireEvent.click(screen.getByRole("button", { name: "Close Markdown inspector" }));
    expect(
      screen.queryByRole("complementary", { name: "Markdown inspector" }),
    ).not.toBeInTheDocument();
  });

  it("closes the open panel on Escape and restores focus to its trigger button", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "workspace-escape",
      initialLogicalSource: "# One\n",
    });
    render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={vi.fn()}
        getInsertAt={() => 0}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    const toolbar = screen.getByRole("toolbar", { name: "Markdown tools" });
    const outlineButton = within(toolbar).getByRole("button", { name: "Outline" });
    fireEvent.click(outlineButton);
    expect(screen.getByRole("complementary", { name: "Markdown inspector" })).toBeInTheDocument();

    const escapeEvent = fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("complementary", { name: "Markdown inspector" }),
    ).not.toBeInTheDocument();
    expect(escapeEvent).toBe(false); // preventDefault() was called
    expect(outlineButton).toHaveFocus();
  });

  it("does not intercept Escape when no panel is open", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "workspace-escape-noop",
      initialLogicalSource: "# One\n",
    });
    render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={vi.fn()}
        getInsertAt={() => 0}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    expect(
      screen.queryByRole("complementary", { name: "Markdown inspector" }),
    ).not.toBeInTheDocument();

    const escapeEvent = fireEvent.keyDown(document, { key: "Escape" });
    expect(escapeEvent).toBe(true); // not preventDefault()'d — free to reach other handlers
  });

  it("opens link inspector from closed toolbar with Ctrl+K", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "workspace-link-shortcut",
      initialLogicalSource: "Selected text",
    });
    const captureSelection = vi.fn();
    render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={vi.fn()}
        getInsertAt={() => 0}
        captureSelection={captureSelection}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    expect(screen.getByRole("dialog", { name: "Add link" })).toBeInTheDocument();
    expect(captureSelection).toHaveBeenCalledTimes(1);
  });

  // VR toolbar-convergence: the formatting controls now render through the shared
  // toolbarPrimitives TBtn. These lock the three behaviours the migration must not change.
  const renderPanel = (props: Record<string, unknown> = {}) => {
    const core = MarkdownDocumentCore.create({
      documentId: `workspace-toolbar-${Math.random()}`,
      initialLogicalSource: "Hello world\n",
    });
    const utils = render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={vi.fn()}
        getInsertAt={() => 0}
        {...props}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );
    return { core, ...utils };
  };

  it("formatting controls do not steal the editor selection on mousedown", async () => {
    const captureSelection = vi.fn();
    renderPanel({ captureSelection });

    for (const name of ["Bold (Ctrl+B)", "Italic (Ctrl+I)", "Bullet list"]) {
      const btn = screen.getByRole("button", { name });
      // focusSafe() calls preventDefault(), so focus/DOM selection never moves to the
      // button — fireEvent returns false when preventDefault() was called.
      expect(fireEvent.mouseDown(btn), `${name} must preventDefault on mousedown`).toBe(false);
    }
    // Block inserts moved into the "+" menu; its items must not steal selection either.
    fireEvent.mouseDown(screen.getByRole("button", { name: "Insert block" }));
    const codeBlock = await screen.findByRole("menuitem", { name: "Code block" });
    expect(fireEvent.mouseDown(codeBlock), "Code block must preventDefault on mousedown").toBe(
      false,
    );
    // Every apply* command captures the ProseMirror selection bookmark before mutating.
    expect(captureSelection).toHaveBeenCalled();
  });

  it("dispatches the same command payloads as before the primitive migration", async () => {
    const { core } = renderPanel();

    fireEvent.mouseDown(screen.getByRole("button", { name: "Bullet list" }));
    expect(core.snapshot().logicalSource).toContain("- ");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Quote" }));
    expect(core.snapshot().logicalSource).toContain("> ");

    // Block inserts moved into the "+" Insert block menu.
    fireEvent.mouseDown(screen.getByRole("button", { name: "Insert block" }));
    fireEvent.mouseDown(await screen.findByRole("menuitem", { name: "Code block" }));
    expect(core.snapshot().logicalSource).toContain("```");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Insert block" }));
    fireEvent.mouseDown(await screen.findByRole("menuitem", { name: "Math block" }));
    expect(core.snapshot().logicalSource).toContain("$$");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Highlight" }));
    expect(core.snapshot().logicalSource).toContain("==text==");
  });

  it("moves the caret's block up/down via the toolbar buttons, disabling at the document edges", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "workspace-move-block",
      initialLogicalSource: "Alpha\n\nBeta\n\nGamma\n",
    });
    const jump = vi.fn();
    const { rerender } = render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={0}
        safeHtml={false}
        onJumpToRange={jump}
        getInsertAt={() => 0}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    // Caret in the first block ("Alpha"): can't move up, can move down.
    expect(screen.getByRole("button", { name: "Move block up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move block down" })).not.toBeDisabled();

    // Caret in the middle block ("Beta", offset 7): both directions available. Moving it up
    // dispatches the same `moveMarkdownBlock` edit the ⌥↑ keymap uses — one core commit, one
    // undo step.
    rerender(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={7}
        safeHtml={false}
        onJumpToRange={jump}
        getInsertAt={() => 0}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );
    expect(screen.getByRole("button", { name: "Move block up" })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "Move block down" })).not.toBeDisabled();

    fireEvent.mouseDown(screen.getByRole("button", { name: "Move block up" }));
    expect(core.snapshot().logicalSource).toBe("Beta\n\nAlpha\n\nGamma\n");
    core.undo();
    expect(core.snapshot().logicalSource).toBe("Alpha\n\nBeta\n\nGamma\n");

    // Caret in the last block ("Gamma", offset 13): can move up, can't move down.
    rerender(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={13}
        safeHtml={false}
        onJumpToRange={jump}
        getInsertAt={() => 0}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );
    expect(screen.getByRole("button", { name: "Move block up" })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "Move block down" })).toBeDisabled();
  });

  it("formats selection captured on toolbar press instead of stale render-time selection", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "workspace-live-highlight-selection",
      initialLogicalSource: "code highlight\n",
    });
    render(
      <MarkdownWorkspacePanel
        core={core}
        caretOffset={4}
        safeHtml={false}
        onJumpToRange={vi.fn()}
        getInsertAt={() => 4}
        selection={{ anchor: 3, head: 4 }}
        captureSelection={() => ({ anchor: 5, head: 14 })}
      >
        <div data-testid="markdown-canvas" />
      </MarkdownWorkspacePanel>,
    );

    fireEvent.mouseDown(screen.getByRole("button", { name: "Highlight" }));

    expect(core.snapshot().logicalSource).toBe("code ==highlight==\n");
  });

  it("surfaces the disabled reason as the control's title while keeping its accessible name stable, and blocks its command", () => {
    const registry = createBlockDraftRegistry();
    const documentId = "workspace-disabled-image";
    const identity = { documentPath: documentId, pagePath: documentId };
    registry.begin({
      identity,
      blockKind: "paragraph",
      originalRevision: "r1",
      originalText: "Hello world",
      commit: vi.fn(async () => ({ ok: true as const })),
      discard: vi.fn(),
    });
    registry.markStale(identity, "Block changed outside this editor.");

    const core = MarkdownDocumentCore.create({
      documentId,
      initialLogicalSource: "Hello world\n",
    });
    const onInsertImage = vi.fn();
    render(
      <BlockDraftProvider registry={registry}>
        <MarkdownWorkspacePanel
          core={core}
          caretOffset={0}
          safeHtml={false}
          onJumpToRange={vi.fn()}
          getInsertAt={() => 0}
          onInsertImage={onInsertImage}
        >
          <div data-testid="markdown-canvas" />
        </MarkdownWorkspacePanel>
      </BlockDraftProvider>,
    );

    const before = core.snapshot().logicalSource;
    const img = screen.getByRole("button", { name: "Image" });
    expect(img).toBeDisabled();
    expect(img).toHaveAttribute("title", "Block changed outside this editor.");

    fireEvent.mouseDown(img);
    fireEvent.click(img);
    expect(fireEvent.keyDown(img, { key: "Enter" })).toBe(true);

    expect(onInsertImage).not.toHaveBeenCalled();
    expect(core.snapshot().logicalSource).toBe(before);
  });

  // VR-MD-3: table editing converges into this single top toolbar instead of a second
  // `role="toolbar"` bar. These lock the contextual show/hide, the reused command paths, and
  // that no secondary "Table controls" toolbar landmark exists anywhere in the tree.
  describe("table context toolbar", () => {
    function makeTableView(rows: number, columns: number) {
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

    it("has no table controls outside table context", () => {
      renderPanel();
      const toolbar = screen.getByRole("toolbar", { name: "Markdown format tools" });
      expect(within(toolbar).queryByRole("button", { name: "Row" })).not.toBeInTheDocument();
      expect(within(toolbar).queryByRole("button", { name: "Column" })).not.toBeInTheDocument();
      expect(within(toolbar).queryByRole("button", { name: "Align" })).not.toBeInTheDocument();
      expect(within(toolbar).queryByRole("button", { name: "Source" })).not.toBeInTheDocument();
      expect(within(toolbar).queryByRole("button", { name: "Table" })).not.toBeInTheDocument();
      expect(screen.queryByText(/^Table \d+×\d+$/)).not.toBeInTheDocument();
    });

    it("shows table controls inside the same top toolbar when tableContext is set", () => {
      const view = makeTableView(2, 2);
      renderPanel({
        tableContext: getMarkdownTableContext(view.state),
        getEditorView: () => view,
      });
      const toolbar = screen.getByRole("toolbar", { name: "Markdown format tools" });
      for (const name of ["Table", "Row", "Column", "Align"]) {
        expect(within(toolbar).getByRole("button", { name })).toBeInTheDocument();
      }
      expect(screen.getByRole("button", { name: "Table" })).toHaveTextContent("Table 2×2");
      view.destroy();
    });

    it("never renders a separate 'Table controls' toolbar landmark, with or without table context", () => {
      const view = makeTableView(2, 2);
      renderPanel({
        tableContext: getMarkdownTableContext(view.state),
        getEditorView: () => view,
      });
      expect(screen.queryByRole("toolbar", { name: "Table controls" })).not.toBeInTheDocument();
      expect(screen.queryByTestId("markdown-table-controls")).not.toBeInTheDocument();
      // Two toolbar landmarks: the inspector pills and the floating format bar. Table controls
      // live inside the format bar rather than a third landmark.
      expect(screen.getAllByRole("toolbar").map((t) => t.getAttribute("aria-label"))).toEqual([
        "Markdown tools",
        "Markdown format tools",
      ]);
      view.destroy();
    });

    it("dispatches Row/Column/Align commands from the top toolbar through the shared editor view", () => {
      const view = makeTableView(2, 2);
      const { rerender, core } = renderPanel({
        tableContext: getMarkdownTableContext(view.state),
        getEditorView: () => view,
      });
      const rerenderWithFreshContext = () =>
        rerender(
          <MarkdownWorkspacePanel
            core={core}
            caretOffset={0}
            safeHtml={false}
            onJumpToRange={vi.fn()}
            getInsertAt={() => 0}
            tableContext={getMarkdownTableContext(view.state)}
            getEditorView={() => view}
          >
            <div data-testid="markdown-canvas" />
          </MarkdownWorkspacePanel>,
        );

      fireEvent.mouseDown(screen.getByRole("button", { name: "Row" }));
      fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Insert below" }));
      expect(view.state.doc.firstChild?.childCount).toBe(3);

      rerenderWithFreshContext();
      fireEvent.mouseDown(screen.getByRole("button", { name: "Column" }));
      fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Insert after" }));
      expect(view.state.doc.firstChild?.firstChild?.childCount).toBe(3);

      rerenderWithFreshContext();
      fireEvent.mouseDown(screen.getByRole("button", { name: "Align" }));
      fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Right" }));
      expect(view.state.doc.firstChild?.attrs.align).toEqual(["right", null, null]);
      view.destroy();
    });

    it("keeps Delete table available under More, dispatched through the shared editor view", () => {
      const view = makeTableView(2, 2);
      renderPanel({
        tableContext: getMarkdownTableContext(view.state),
        getEditorView: () => view,
      });
      fireEvent.mouseDown(screen.getByRole("button", { name: "Table" }));
      fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Delete table" }));
      expect(view.state.doc.firstChild?.type.name).not.toBe("table");
      view.destroy();
    });

    it("reveals table source through the existing onJumpToRange path (same as outline/issues jumps)", () => {
      const view = makeTableView(2, 2);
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
      const onJumpToRange = vi.fn();
      renderPanel({
        tableContext: getMarkdownTableContext(view.state),
        getEditorView: () => view,
        onJumpToRange,
      });
      fireEvent.mouseDown(screen.getByRole("button", { name: "Table" }));
      const source = screen.getByRole("menuitem", { name: "Open exact table source" });
      expect(source).toBeEnabled();
      fireEvent.mouseDown(source);
      expect(onJumpToRange).toHaveBeenCalledWith({ from: 7, to: 43 });
      view.destroy();
    });

    it("reflects row/column limit disabled states with stable labels and contextual titles", () => {
      const view = makeTableView(2, 1); // MIN_ROWS=2, MIN_COLUMNS=1
      renderPanel({
        tableContext: getMarkdownTableContext(view.state),
        getEditorView: () => view,
      });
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

    it("moving outside the table (tableContext becomes null) removes the contextual controls", () => {
      const view = makeTableView(2, 2);
      const { rerender, core } = renderPanel({
        tableContext: getMarkdownTableContext(view.state),
        getEditorView: () => view,
      });
      expect(screen.getByRole("button", { name: "Row" })).toBeInTheDocument();

      rerender(
        <MarkdownWorkspacePanel
          core={core}
          caretOffset={0}
          safeHtml={false}
          onJumpToRange={vi.fn()}
          getInsertAt={() => 0}
          tableContext={null}
          getEditorView={() => view}
        >
          <div data-testid="markdown-canvas" />
        </MarkdownWorkspacePanel>,
      );
      expect(screen.queryByRole("button", { name: "Row" })).not.toBeInTheDocument();
      view.destroy();
    });

    it("does not steal the table cell's selection when opening the toolbar (mousedown preventDefault, same as every other TBtn)", () => {
      const view = makeTableView(2, 2);
      renderPanel({
        tableContext: getMarkdownTableContext(view.state),
        getEditorView: () => view,
      });
      const rowTrigger = screen.getByRole("button", { name: "Row" });
      expect(fireEvent.mouseDown(rowTrigger)).toBe(false); // preventDefault'd, same as heading/bold/etc.
      view.destroy();
    });
  });
});
