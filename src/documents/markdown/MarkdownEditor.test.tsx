// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { undo } from "prosemirror-history";
import { NodeSelection, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { MarkdownEditor } from "./MarkdownEditor";
import { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";
import { MarkdownSurfaceId } from "./core/MarkdownDocumentTypes";
import { pmDocToMarkdown } from "./markdownHybridMarkdown";
import { markdownHybridSchema } from "./markdownHybridSchema";
import { projectMarkdownToPm } from "./projection/MarkdownProjection";
import { getPerfCounters, resetPerfCounters } from "../perfEventCounters";
import { setMarkdownTransactionIntent } from "./projection/markdownTransactionIntent";
import {
  markdownTableAddRowAfter,
  type MarkdownTableContext,
} from "./tables/markdownTableCommands";
import { pmFallbackCount, resetPmProjectionCounters } from "./projection/pmProjectionSync";
import {
  pmDirectStepPatchCount,
  resetPmSourcePatchCounters,
  pmWholeFenceFallbackCount,
} from "./projection/pmSourcePatch";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import {
  getMarkdownColdTabState,
  getMarkdownResourceCounters,
  resetMarkdownResourceLifecycleForTests,
} from "./markdownResourceLifecycle";

afterEach(() => cleanup());

function textEnd(view: EditorView, text: string) {
  let found = 1;
  view.state.doc.descendants((node, pos) => {
    if (node.textContent === text) {
      found = pos + 1 + text.length;
      return false;
    }
    return true;
  });
  return found;
}

function _textNodeEnd(view: EditorView, text: string) {
  let found = 1;
  view.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text) {
      found = pos + text.length;
      return false;
    }
    return true;
  });
  return found;
}

function tableTextStart(view: EditorView) {
  let found = -1;
  view.state.doc.descendants((node, pos) => {
    if (node.type.name === "table") {
      found = pos + 3;
      return false;
    }
    return true;
  });
  if (found < 0) throw new Error("table fixture missing from editor document");
  return found;
}

describe("MarkdownEditor Phase 1B proof", () => {
  it("tears down nested React node-view roots without synchronous parent-render unmounts", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <StrictMode>
        <MarkdownEditor text={"```ts\nconst strictMode = true;\n```\n"} onChange={vi.fn()} />
      </StrictMode>,
    );
    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    await Promise.resolve();
    expect(consoleError.mock.calls.flat().join(" ")).not.toContain(
      "Attempted to synchronously unmount a root",
    );
    consoleError.mockRestore();
  });

  it("releases a cold-tab EditorView & restores its Markdown selection state on remount", async () => {
    resetMarkdownResourceLifecycleForTests();
    const source = "# Title\n\nBody\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/cold.md",
      initialLogicalSource: source,
    });
    let view: EditorView | null = null;
    const ui = () => (
      <MarkdownEditor
        text={source}
        onChange={vi.fn()}
        core={core}
        documentPath="/notes/cold.md"
        onEditorReady={(next) => {
          view = next;
        }}
      />
    );
    const first = render(ui());
    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    view?.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(2))));
    first.unmount();
    expect(getMarkdownResourceCounters().mountedProseMirror).toBe(0);
    expect(getMarkdownColdTabState("/notes/cold.md")?.selection).toBeDefined();
    render(ui());
    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    expect(getMarkdownResourceCounters()).toMatchObject({ mountedProseMirror: 1, remounts: 1 });
  });

  it("suspends a core projection while inactive & restores caret plus core history", async () => {
    resetMarkdownResourceLifecycleForTests();
    const source = "# Title\n\nBody\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/suspend.md",
      initialLogicalSource: source,
    });
    let view: EditorView | null = null;
    const onEditorReady = (next: EditorView | null) => {
      view = next;
    };
    const renderEditor = (active: boolean) => (
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        active={active}
        documentPath="/notes/suspend.md"
        onChange={vi.fn()}
        onEditorReady={onEditorReady}
      />
    );
    const ui = render(renderEditor(true));
    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const firstView = view;
    expect(firstView).not.toBeNull();
    const insertion = textEnd(firstView!, "Body");
    firstView!.dispatch(firstView!.state.tr.insertText(" edited", insertion));
    const edited = "# Title\n\nBody edited\n";
    expect(core.snapshot().logicalSource).toBe(edited);
    const caret = firstView!.state.selection.head;

    ui.rerender(renderEditor(false));
    await waitFor(() => expect(view).toBeNull());
    expect(getMarkdownResourceCounters().mountedProseMirror).toBe(0);
    expect(core.snapshot().logicalSource).toBe(edited);
    expect(screen.getByRole("textbox", { name: "Markdown Hybrid editor" })).not.toHaveTextContent(
      "Body edited",
    );

    ui.rerender(renderEditor(true));
    await waitFor(() => expect(view).not.toBeNull());
    expect(getMarkdownResourceCounters().mountedProseMirror).toBe(1);
    expect(screen.getByText("Body edited")).toBeInTheDocument();
    expect(view!.state.selection.head).toBe(caret);

    core.undo();
    await waitFor(() => expect(core.snapshot().logicalSource).toBe(source));
    expect(screen.getByText("Body")).toBeInTheDocument();
    expect(screen.queryByText("Body edited")).not.toBeInTheDocument();
    core.redo();
    await waitFor(() => expect(core.snapshot().logicalSource).toBe(edited));
    expect(screen.getByText("Body edited")).toBeInTheDocument();

    ui.rerender(renderEditor(false));
    await waitFor(() => expect(view).toBeNull());
    const external = "# Title\n\nExternal refresh\n";
    core.applyCommand({
      edits: [
        {
          from: 0,
          to: core.snapshot().logicalSource.length,
          insert: external,
          inheritMode: "preserve",
        },
      ],
      expectedRevision: core.snapshot().revision,
      origin: "external",
      label: "External refresh",
    });
    expect(screen.getByRole("textbox", { name: "Markdown Hybrid editor" })).not.toHaveTextContent(
      "External refresh",
    );
    ui.rerender(renderEditor(true));
    await waitFor(() => expect(view).not.toBeNull());
    expect(screen.getByText("External refresh")).toBeInTheDocument();
  });

  it("waits until compositionend before committing IME text", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={"Hello\n"}
        onChange={onChange}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    fireEvent.compositionStart(editor);
    view?.dispatch(view.state.tr.insertText("東京", textEnd(view, "Hello")));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.compositionEnd(editor);

    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("Hello東京\n"));
  });

  it("uses direct PM steps for a core-backed IME composition commit", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/markdown-ime-direct.md",
      initialLogicalSource: "```ts\nHello\n```\n",
    });
    resetPmProjectionCounters();
    resetPmSourcePatchCounters();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={"```ts\nHello\n```\n"}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    fireEvent.compositionStart(editor);
    view?.dispatch(view.state.tr.insertText("東京", textEnd(view, "Hello")));
    fireEvent.compositionEnd(editor);

    await waitFor(() => expect(core.snapshot().logicalSource).toBe("```ts\nHello東京\n```\n"));
    expect(pmDirectStepPatchCount).toBe(1);
    expect(pmFallbackCount).toBe(0);
    expect(pmWholeFenceFallbackCount).toBe(0);
  });

  it("parses Markdown pasted into the rendered editor", async () => {
    const onChange = vi.fn();
    render(<MarkdownEditor text={""} onChange={onChange} />);

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const pastedMarkdown = [
      "Your read is right—both prompts are well-scoped.",
      "",
      "## L3: Prompt Polish",
      "",
      "**Your instinct is correct.** The current `guard` is too broad.",
      "",
      "> Do not invent requirements.",
      "",
      "1. **Role preamble injection.** Add the missing guard.",
      "",
    ].join("\n");

    fireEvent.paste(editor, {
      clipboardData: {
        getData: (type: string) => (type === "text/plain" ? pastedMarkdown : ""),
      },
    });

    expect(await screen.findByRole("heading", { name: "L3: Prompt Polish" })).toBeInTheDocument();
    expect(screen.getByText("Your instinct is correct.").closest("strong")).toBeInTheDocument();
    expect(screen.getByText("guard").closest("code")).toBeInTheDocument();
    expect(screen.queryByText("## L3: Prompt Polish")).not.toBeInTheDocument();
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(pastedMarkdown));
  });

  it("dedupes table context emissions across enter / unchanged / structural / leave transitions", async () => {
    // The lifted table context must not re-fire on ordinary transactions. Only genuine
    // semantic changes (entering/leaving a table, or a structural change that alters
    // rows/columns/applicability) may notify the owner. We count emissions explicitly.
    const source = "Intro\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table-dedupe.md",
      initialLogicalSource: source,
    });
    const emissions: (MarkdownTableContext | null)[] = [];
    const onTableContextChange = vi.fn((context: MarkdownTableContext | null) => {
      emissions.push(context);
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={source}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
        onTableContextChange={onTableContextChange}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    if (!view) throw new Error("editor view missing");

    // Starting (outside) context has been reported; record the emission baseline.
    expect(emissions.at(-1)).toBeNull();
    const afterMount = onTableContextChange.mock.calls.length;
    expect(afterMount).toBeGreaterThanOrEqual(1);

    // outside -> table: emit exactly once.
    view.dispatch(
      view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(tableTextStart(view)))),
    );
    expect(onTableContextChange).toHaveBeenCalledTimes(afterMount + 1);
    expect(emissions.at(-1)).toMatchObject({
      rows: 2,
      columns: 2,
      canAddRow: true,
      canDeleteRow: false,
      canAddColumn: true,
      canDeleteColumn: true,
    });

    // Typing inside the same unchanged table: no equivalent repeat notification.
    view.dispatch(view.state.tr.insertText("x"));
    expect(onTableContextChange).toHaveBeenCalledTimes(afterMount + 1);

    // Selection movement within the same unchanged table: no equivalent repeat notification.
    view.dispatch(
      view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(textEnd(view, "42")))),
    );
    expect(onTableContextChange).toHaveBeenCalledTimes(afterMount + 1);

    // Structural command changes rows + applicability: emit the updated context.
    expect(markdownTableAddRowAfter(view.state, view.dispatch)).toBe(true);
    expect(onTableContextChange).toHaveBeenCalledTimes(afterMount + 2);
    expect(emissions.at(-1)).toMatchObject({ rows: 3, columns: 2, canDeleteRow: true });

    // table -> outside: emit null exactly once.
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(1))));
    expect(onTableContextChange).toHaveBeenCalledTimes(afterMount + 3);
    expect(emissions.at(-1)).toBeNull();

    // Staying outside: no further notification.
    view.dispatch(view.state.tr.insertText("y"));
    expect(onTableContextChange).toHaveBeenCalledTimes(afterMount + 3);
  });

  it("selects the whole table as a NodeSelection when the frame wrapper is clicked", async () => {
    const source = "Intro\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table-frame.md",
      initialLogicalSource: source,
    });
    let view: EditorView | null = null;
    const tableContexts: (MarkdownTableContext | null)[] = [];
    const { container } = render(
      <MarkdownEditor
        text={source}
        core={core}
        onChange={vi.fn()}
        onSourceJump={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
        onTableContextChange={(context) => tableContexts.push(context)}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    if (!view) throw new Error("editor view missing");

    const tableFrame = container.querySelector("[data-vr-markdown-table='true']");
    if (!tableFrame) throw new Error("table frame missing");

    // jsdom has no layout engine, so `EditorView.posAtCoords` (which walks
    // real `getBoundingClientRect`/`elementFromPoint` geometry) cannot
    // resolve a document position from a synthetic click's clientX/clientY.
    // A real browser, hit-testing a click on the wrapper's own padding
    // (outside the inner <table>), resolves `inside` to the position
    // immediately before the table node itself -- this is what makes
    // ProseMirror's `handleClickOn` report `direct === true` for the table
    // node (see `runHandlerOnContext` in prosemirror-view: `direct` is only
    // true for the node found at `$pos.nodeAfter`, i.e. exactly at that
    // boundary). Stub only that geometry primitive so the rest of the real
    // click pipeline (event dispatch -> handleClickOn -> the table gesture
    // plugin -> the resolver -> the dispatched selection) runs unmodified.
    let tablePos = -1;
    view.state.doc.descendants((node, pos) => {
      if (node.type.spec.tableRole === "table") {
        tablePos = pos;
        return false;
      }
      return true;
    });
    if (tablePos < 0) throw new Error("table node missing from document");
    vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: tablePos, inside: tablePos });

    // ProseMirror derives clicks from its own mousedown/mouseup state
    // machine (not a DOM "click" listener), so dispatch the real pair of
    // events a browser click produces, targeting the wrapper element
    // itself -- outside any <td>/<th> cell content.
    fireEvent.mouseDown(tableFrame, { button: 0 });
    fireEvent.mouseUp(tableFrame, { button: 0 });

    expect(view.state.selection).toBeInstanceOf(NodeSelection);
    const selection = view.state.selection as NodeSelection;
    expect(selection.node.type.spec.tableRole).toBe("table");
    expect(tableContexts.at(-1)).toMatchObject({ rows: 2, columns: 2 });
    // Contract 14: double-click must no longer open a duplicate whole-table editor.
    fireEvent.doubleClick(tableFrame);
    expect(document.querySelector('[data-testid="markdown-table-block-editor"]')).toBeNull();
  });

  it("classifies stamped structural transactions through the intent contract", async () => {
    const source = "Intro\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table-history-stamped.md",
      initialLogicalSource: source,
    });
    const labels: string[] = [];
    core.subscribe(MarkdownSurfaceId.ProseMirror, (summary) => {
      labels.length = 0;
      for (const command of summary.historyGroup.commands) labels.push(command.label);
    });
    const onReady = vi.fn();
    render(<MarkdownEditor text={source} core={core} onChange={vi.fn()} onEditorReady={onReady} />);

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    const view = onReady.mock.calls[0][0] as EditorView;
    expect(view).toBeTruthy();

    // Same dispatch path as MarkdownTableToolbarGroup: place the caret in a
    // cell (as its NodeSelection promotion does), then run the stamped command.
    let cellPos = -1;
    view.state.doc.descendants((node, pos) => {
      if (cellPos < 0 && node.type.spec.tableRole === "cell") {
        cellPos = pos + 1;
        return false;
      }
      return true;
    });
    if (cellPos < 0) throw new Error("table cell missing from fixture");
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, cellPos)));

    const dispatched = markdownTableAddRowAfter(view.state, (tr) =>
      view.dispatch(setMarkdownTransactionIntent(tr, "table-structural")),
    );
    expect(dispatched).toBe(true);
    await waitFor(() => expect(labels).toEqual(["Table"]));
    expect(core.snapshot().logicalSource).toContain("|  |");
  });

  it("publishes selection-derived heading and mark state", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/toolbar-state.md",
      initialLogicalSource: "## **Bold**\n",
    });
    const states: Array<{
      headingLevel: 1 | 2 | 3 | null;
      bold: boolean;
      italic: boolean;
      strike: boolean;
      code: boolean;
    }> = [];
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
        onToolbarStateChange={(next) => states.push(next)}
      />,
    );
    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    if (!view) throw new Error("editor view missing");
    const boldStart = textEnd(view, "Bold") - 4;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, boldStart)));
    expect(states.at(-1)).toMatchObject({ headingLevel: 2, bold: true });
  });

  it("renders [toc] as a protected table of contents", async () => {
    render(
      <MarkdownEditor
        text={"[toc]\n\n# Alpha\n\n## Beta\n\nPlain paragraph\n"}
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByText("Table of contents")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Alpha" })[0]).toHaveAttribute("href", "#alpha");
    expect(screen.getAllByRole("link", { name: "Beta" })[0]).toHaveAttribute("href", "#beta");
    expect(screen.queryByText("[toc]")).not.toBeInTheDocument();
  });

  it("routes tilde Mermaid & unterminated fences through protected editors", async () => {
    const mermaid = "~~~mermaid\ngraph TD; A-->B;\n~~~\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/tilde-mermaid.md",
      initialLogicalSource: mermaid,
    });
    render(
      <BlockDraftProvider registry={createBlockDraftRegistry()}>
        <MarkdownEditor text={mermaid} core={core} onChange={vi.fn()} />
      </BlockDraftProvider>,
    );
    await waitFor(() =>
      expect(document.querySelector('[data-vr-protected-preview="mermaid"]')).not.toBeNull(),
    );
    const mermaidFrame = document.querySelector<HTMLElement>(
      '[data-vr-protected-preview="mermaid"]',
    );
    fireEvent.doubleClick(mermaidFrame!);
    expect(await screen.findByTestId("markdown-mermaid-editor")).toBeInTheDocument();
  });

  it("opens an unterminated fence in editable protected fallback", async () => {
    const source = "~~~ts\nconst x = 1;\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/unterminated-code.md",
      initialLogicalSource: source,
    });
    render(
      <BlockDraftProvider registry={createBlockDraftRegistry()}>
        <MarkdownEditor text={source} core={core} onChange={vi.fn()} />
      </BlockDraftProvider>,
    );
    await waitFor(() =>
      expect(
        document.querySelector('[data-vr-protected-preview="code-raw-fallback"]'),
      ).not.toBeNull(),
    );
    const frame = document.querySelector<HTMLElement>(
      '[data-vr-protected-preview="code-raw-fallback"]',
    );
    fireEvent.doubleClick(frame!);
    expect(await screen.findByTestId("markdown-code-editor")).toBeInTheDocument();
    expect(screen.getByTestId("md-code-content")).toHaveValue("const x = 1;");
  });

  it("toggles rendered task checkboxes into the Markdown source", async () => {
    const onChange = vi.fn();
    render(<MarkdownEditor text={"- [x] Done task\n- [ ] Open task\n"} onChange={onChange} />);

    const boxes = await screen.findAllByRole("checkbox");
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).not.toBeChecked();
    expect(boxes[1]).not.toBeDisabled();

    fireEvent.click(boxes[1]);

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith("- [x] Done task\n- [x] Open task\n"),
    );
  });

  it("keeps blank-document Markdown paste in the undo history", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={""}
        onChange={onChange}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    fireEvent.paste(editor, {
      clipboardData: {
        getData: (type: string) => (type === "text/plain" ? "# Pasted\n\nBody\n" : ""),
      },
    });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("# Pasted\n\nBody\n"));

    expect(view && undo(view.state, view.dispatch)).toBe(true);

    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(""));
  });

  it("focuses the editor when the document shell is clicked", async () => {
    render(<MarkdownEditor text={""} onChange={vi.fn()} />);

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const shell = editor.parentElement;
    expect(shell).toBeTruthy();

    fireEvent.mouseDown(shell as HTMLElement);

    expect(document.activeElement).toBe(editor);
  });
});

describe("MarkdownEditor hidden-surface projection", () => {
  const source = "# Title\n\nFirst paragraph\n\nSecond paragraph\n";

  function typeInSource(core: MarkdownDocumentCore, at: number, insert: string) {
    const caret = at + insert.length;
    core.postSelectionHint({
      surface: "source",
      nodeId: null,
      anchor: caret,
      head: caret,
      assoc: -1,
    });
    core.applyCommand({
      edits: [{ from: at, to: at, insert, inheritMode: "preserve" }],
      origin: "source",
      label: "Typing",
      coalesceKey: "source:typing",
    });
  }

  async function mountHidden(documentId: string) {
    const core = MarkdownDocumentCore.create({ documentId, initialLogicalSource: source });
    let view: EditorView | null = null;
    const ui = (hidden: boolean) => (
      <MarkdownEditor
        text={source}
        onChange={vi.fn()}
        core={core}
        surfaceHidden={hidden}
        onEditorReady={(next) => {
          view = next;
        }}
      />
    );
    const rendered = render(ui(false));
    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    rendered.rerender(ui(true));
    return {
      core,
      getView: () => {
        if (!view) throw new Error("editor view missing");
        return view;
      },
      setHidden: (hidden: boolean) => rendered.rerender(ui(hidden)),
    };
  }

  it("skips projection for every Source-drawer commit & re-projects exactly once on reveal", async () => {
    const { core, getView, setHidden } = await mountHidden("hidden-surface");
    const mountedDoc = getView().state.doc;
    resetPerfCounters();

    const typedAt = source.indexOf("First paragraph") + "First paragraph".length;
    for (let index = 0; index < 5; index++) typeInSource(core, typedAt + index, "!");
    expect(core.snapshot().logicalSource).toContain("First paragraph!!!!!");
    expect(getPerfCounters().projectionRebuilds).toBe(0);
    expect(getView().state.doc).toBe(mountedDoc);

    // Re-rendering while still hidden must not project either.
    setHidden(true);
    expect(getPerfCounters().projectionRebuilds).toBe(0);

    setHidden(false);
    expect(getPerfCounters().projectionRebuilds).toBe(1);
    const view = getView();
    expect(view.state.doc.eq(projectMarkdownToPm(core, markdownHybridSchema))).toBe(true);
    expect(pmDocToMarkdown(view.state.doc)).toBe(core.snapshot().logicalSource);
    expect(view.state.doc).not.toBe(mountedDoc);
    // The Source caret (last hint) carries over to the revealed surface.
    const { $head } = view.state.selection;
    expect($head.parent.textContent).toBe("First paragraph!!!!!");
    expect($head.parentOffset).toBe("First paragraph!!!!!".length);

    // Staying visible adds no further projection; visible commits project as before.
    setHidden(false);
    expect(getPerfCounters().projectionRebuilds).toBe(1);
    typeInSource(core, typedAt + 5, "?");
    expect(getPerfCounters().projectionRebuilds).toBe(2);
    expect(pmDocToMarkdown(getView().state.doc)).toBe(core.snapshot().logicalSource);
  });

  it("maps a pending caret through hint-less commits while hidden", async () => {
    const { core, getView, setHidden } = await mountHidden("hidden-surface-mapped");
    const secondAt = source.indexOf("Second paragraph");
    typeInSource(core, secondAt, "The ");
    // Hint-less commits before the caret (a toolbar edit, then its undo and redo) shift the
    // pending caret with them instead of dropping it.
    core.applyCommand({
      edits: [{ from: 2, to: 2, insert: "My ", inheritMode: "preserve" }],
      origin: "hybrid",
      label: "Edit",
      isolateHistory: true,
    });
    expect(core.undo()).not.toBeNull();
    expect(core.redo()).not.toBeNull();
    expect(core.snapshot().logicalSource).toBe(
      "# My Title\n\nFirst paragraph\n\nThe Second paragraph\n",
    );
    resetPerfCounters();

    setHidden(false);
    expect(getPerfCounters().projectionRebuilds).toBe(1);
    const view = getView();
    expect(pmDocToMarkdown(view.state.doc)).toBe(core.snapshot().logicalSource);
    const { $head } = view.state.selection;
    expect($head.parent.textContent).toBe("The Second paragraph");
    expect($head.parentOffset).toBe("The ".length);
  });
});
