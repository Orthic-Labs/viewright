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
import { markdownToPmDoc, pmDocToMarkdown } from "./markdownHybridMarkdown";
import { markdownHybridSchema } from "./markdownHybridSchema";
import { projectMarkdownToPm } from "./projection/MarkdownProjection";
import { getPerfCounters, resetPerfCounters } from "../perfEventCounters";
import { setMarkdownTransactionIntent } from "./projection/markdownTransactionIntent";
import {
  getMarkdownTableSourceRange,
  insertMarkdownTable,
  markdownTableAddRowAfter,
  markdownTableAddColumnAfter,
  markdownTableNextCell,
  setMarkdownTableAlignment,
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

function textNodeEnd(view: EditorView, text: string) {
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
  it("mounts a real ProseMirror editor and emits edited Markdown text", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={"# Title\n\nHello world\n\n```text\nprotected block\n```\n"}
        onChange={onChange}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    expect(await screen.findByRole("textbox", { name: "Markdown Hybrid editor" })).toHaveClass(
      "ProseMirror",
    );
    expect(screen.getByRole("heading", { name: "Title" })).toBeInTheDocument();
    expect(screen.getByText("Hello world")).toBeInTheDocument();

    view?.dispatch(view.state.tr.insertText(" edited", textEnd(view, "Hello world")));

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        "# Title\n\nHello world edited\n\n```text\nprotected block\n```\n",
      ),
    );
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

  it("keeps inline Markdown prose editable while preserving marks", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={"Plain paragraph\n\nThis has **bold** markup and `inline code`\n"}
        onChange={onChange}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    expect(screen.getByText("bold").closest("strong")).toBeInTheDocument();
    expect(screen.getByText("inline code").closest("code")).toBeInTheDocument();
    expect(
      screen.queryByText("This has **bold** markup and `inline code`"),
    ).not.toBeInTheDocument();

    view?.dispatch(
      view.state.tr.insertText(" edited", textEnd(view, "This has bold markup and inline code")),
    );

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        "Plain paragraph\n\nThis has **bold** markup and `inline code` edited\n",
      ),
    );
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

  it("renders protected tables as preview tables instead of raw pipe text", async () => {
    render(
      <MarkdownEditor
        text={"# File Map\n\n| File | Responsibility |\n| --- | --- |\n| `src/App.tsx` | shell |\n"}
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByText("src/App.tsx").closest("code")).toBeInTheDocument();
    expect(screen.queryByText("| File | Responsibility |")).not.toBeInTheDocument();
  });

  it("renders a bounded live table, reports table context to its owner, applies alignment & exposes exact source", async () => {
    // MarkdownEditor no longer owns a table toolbar itself — VR-MD-3 moved those commands into
    // the single top toolbar owned by MarkdownWorkspacePanel (see MarkdownWorkspacePanel.test.tsx
    // and MarkdownTableControls.test.tsx). This only proves the contract MarkdownEditor still
    // owns: live table rendering, and bubbling table context up via onTableContextChange so that
    // owning toolbar can react.
    const source = "Intro\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table.md",
      initialLogicalSource: source,
    });
    const tableContexts: (MarkdownTableContext | null)[] = [];
    let view: EditorView | null = null;
    const { container } = render(
      <MarkdownEditor
        text={source}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
        onTableContextChange={(context) => tableContexts.push(context)}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    if (!view) throw new Error("editor view missing");
    expect(tableContexts.at(-1)).toBeNull(); // caret starts outside the table

    view.dispatch(
      view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(tableTextStart(view)))),
    );
    expect(tableContexts.at(-1)).toMatchObject({ rows: 2, columns: 2 });
    expect(screen.queryByTestId("markdown-table-controls")).not.toBeInTheDocument();

    const tableFrame = container.querySelector("[data-vr-markdown-table='true']");
    expect(tableFrame).toHaveClass("vr-pm-table-scroll");
    expect(tableFrame?.querySelector("table")).toHaveClass("vr-pm-table");
    expect(tableFrame?.querySelector("th")).toHaveClass("vr-pm-table-header");

    // The top toolbar's Align dropdown runs exactly this command through the same EditorView —
    // exercised directly here since the toolbar itself now lives outside this component.
    expect(setMarkdownTableAlignment("right")(view.state, view.dispatch)).toBe(true);
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("| ---: | --- |"));
    const alignedFrame = container.querySelector("[data-vr-markdown-table='true']");
    expect(alignedFrame?.querySelectorAll("[data-vr-table-align='right']")).toHaveLength(2);
    expect(alignedFrame?.querySelector("[data-vr-table-align='right']")).toHaveStyle({
      textAlign: "right",
    });

    expect(getMarkdownTableSourceRange(view.state)).toEqual({ from: 7, to: source.length - 1 });
    expect(core.snapshot().logicalSource).toBe(source.replace("| --- | --- |", "| ---: | --- |"));

    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(1))));
    expect(tableContexts.at(-1)).toBeNull(); // leaving the table clears the context
  });

  it("gives real table commands isolated core history groups", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table-history.md",
      initialLogicalSource: "Intro\n",
    });
    const commits: ReturnType<typeof core.applyCommand>[] = [];
    const unsubscribe = core.subscribe(MarkdownSurfaceId.ProseMirror, (summary) => {
      commits.push(summary);
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={"Intro\n"}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );
    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    if (!view) throw new Error("editor view missing");

    expect(insertMarkdownTable(2, 2)(view.state, view.dispatch)).toBe(true);
    expect(markdownTableAddRowAfter(view.state, view.dispatch)).toBe(true);
    expect(markdownTableAddColumnAfter(view.state, view.dispatch)).toBe(true);
    expect(setMarkdownTableAlignment("center")(view.state, view.dispatch)).toBe(true);
    view.dispatch(
      view.state.tr.setSelection(
        TextSelection.near(view.state.doc.resolve(view.state.doc.content.size - 2), 1),
      ),
    );
    expect(markdownTableNextCell(view.state, view.dispatch)).toBe(true);

    expect(commits).toHaveLength(5);
    expect(commits.map((summary) => summary.historyGroup.commands.at(-1)?.label)).toEqual([
      "Table",
      "Table",
      "Table",
      "Table",
      "Table",
    ]);
    expect(
      commits.every(
        (summary) =>
          summary.historyGroup.commands.length === 1 &&
          summary.historyGroup.commands[0]?.isolateHistory === true,
      ),
    ).toBe(true);
    expect(core.snapshot().logicalSource).toContain("| :---: | --- | --- |");
    unsubscribe();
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

  it("keeps a supported table as the only editing surface when double-clicking cell content", async () => {
    // Contract 14 CE-1/CE-2: one block, one visible editing surface. Double-click
    // on a supported table falls through to native cell selection — no duplicate
    // grid editor mounts and the rendered table is never occluded.
    const source = "Intro\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table-cell-double-click.md",
      initialLogicalSource: source,
    });
    render(<MarkdownEditor text={source} core={core} onChange={vi.fn()} />);

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    fireEvent.doubleClick(screen.getByText("Alpha"));

    expect(document.querySelector('[data-testid="markdown-table-block-editor"]')).toBeNull();
    const renderedTable = document.querySelector<HTMLElement>("[data-vr-markdown-table='true']");
    expect(renderedTable).not.toBeNull();
    expect(renderedTable).not.toHaveAttribute("aria-hidden");
    expect(renderedTable).not.toHaveClass("vr-markdown-table-occluded");
    const editorRoot = screen.getByRole("textbox", { name: "Markdown Hybrid editor" });
    expect(editorRoot).not.toHaveClass("vr-markdown-table-edit-open");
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

  it("keeps repeated table row/column/alignment edits valid across source return & undo", async () => {
    const source = "Intro\n\n| A | B |\n| --- | --- |\n| one | two |\n\nAfter\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table-roundtrip.md",
      initialLogicalSource: source,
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
      />,
    );
    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    if (!view) throw new Error("editor view missing");

    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, tableTextStart(view))),
    );
    expect(markdownTableAddRowAfter(view.state, view.dispatch)).toBe(true);
    for (let index = 0; index < 12; index++) {
      expect(markdownTableAddColumnAfter(view.state, view.dispatch)).toBe(true);
    }
    expect(setMarkdownTableAlignment("right")(view.state, view.dispatch)).toBe(true);

    const liveSource = core.snapshot().logicalSource;
    const liveDoc = markdownToPmDoc(liveSource);
    const liveTable = liveDoc.child(1);
    expect(liveTable?.type.name).toBe("table");
    expect(liveTable?.childCount).toBe(3);
    expect(liveTable?.firstChild?.childCount).toBe(14);
    expect(liveSource.split("\n").filter((line) => line.startsWith("|")).length).toBe(4);
    expect(liveSource).not.toContain("| --- | --- |\n| ---");

    expect(core.undo()).not.toBeNull();
    const undoSource = core.snapshot().logicalSource;
    const undoDoc = markdownToPmDoc(undoSource);
    const undoTable = undoDoc.child(1);
    expect(undoTable?.type.name).toBe("table");
    expect(undoTable?.childCount).toBe(3);
    expect(undoTable?.firstChild?.childCount).toBe(14);
    expect(undoSource.split("\n").filter((line) => line.startsWith("|")).length).toBe(4);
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

  it("keeps ordinary fenced code on the native surface when double-clicked", async () => {
    const onSourceJump = vi.fn();
    const source = "Intro\n\n```text\nprotected block\n```\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/example.md",
      initialLogicalSource: source,
    });
    render(
      <BlockDraftProvider registry={createBlockDraftRegistry()}>
        <MarkdownEditor text={source} onChange={vi.fn()} onSourceJump={onSourceJump} core={core} />
      </BlockDraftProvider>,
    );

    fireEvent.doubleClick(await screen.findByText("protected block"));

    // Contract 14 CE-3: ordinary fenced code is one native editable PM node.
    // No separate protected code form opens and no Source-mode jump fires.
    expect(document.querySelector('[data-testid="markdown-code-editor"]')).toBeNull();
    expect(screen.queryByTestId("markdown-code-editor")).not.toBeInTheDocument();
    expect(onSourceJump).not.toHaveBeenCalled();
    const textbox = screen.getByRole("textbox", { name: "Markdown Hybrid editor" });
    expect(textbox).toBeInTheDocument();
  });

  it("does not offer a protected Source action for ordinary fenced code", async () => {
    const source = "Intro\n\n```text\nprotected block\n```\n";
    const onSourceJump = vi.fn();
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/example.md",
      initialLogicalSource: source,
    });
    render(
      <BlockDraftProvider registry={createBlockDraftRegistry()}>
        <MarkdownEditor text={source} onChange={vi.fn()} onSourceJump={onSourceJump} core={core} />
      </BlockDraftProvider>,
    );

    // Ordinary code is a native node now — the protected Source action is gone.
    await screen.findByText("protected block");
    expect(screen.queryByRole("button", { name: "Source" })).not.toBeInTheDocument();
  });

  it("keeps indented code editable through protected fallback without losing indentation", async () => {
    const source = "    first\n      second\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/indented-code.md",
      initialLogicalSource: source,
    });
    render(
      <BlockDraftProvider registry={createBlockDraftRegistry()}>
        <MarkdownEditor text={source} core={core} onChange={vi.fn()} />
      </BlockDraftProvider>,
    );

    const protectedFrame = document.querySelector<HTMLElement>(
      '[data-vr-protected-preview="code-raw-fallback"]',
    );
    expect(protectedFrame).not.toBeNull();
    fireEvent.doubleClick(protectedFrame!);
    const editor = await screen.findByTestId("markdown-code-editor");
    expect(editor).toBeInTheDocument();
    expect(screen.getByTestId("md-code-content")).toHaveValue("first\n  second");
    fireEvent.change(screen.getByTestId("md-code-content"), {
      target: { value: "Xfirst\n  second" },
    });
    fireEvent.click(screen.getByTestId("md-code-done"));
    await waitFor(() => expect(core.snapshot().logicalSource).toBe("    Xfirst\n      second\n"));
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

  it("keeps raw HTML visible as source-owned text", async () => {
    render(
      <MarkdownEditor
        text={
          'Intro\n\n<section data-vr-dogfood="html">\n  <strong>Raw HTML</strong>\n</section>\n'
        }
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByText(/<section data-vr-dogfood="html">/)).toBeInTheDocument();
    expect(screen.getByText(/<strong>Raw HTML<\/strong>/)).toBeInTheDocument();
  });

  it("renders protected lists as preview lists instead of raw numbered text", async () => {
    render(
      <MarkdownEditor
        text={
          "## Tasks\n\n1. Red: add tests\n2. Green: implement\n\n- normalize project_slug\n- write drafts\n"
        }
        onChange={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getAllByRole("list")).toHaveLength(2));
    expect(screen.getByText("Red: add tests")).toBeInTheDocument();
    expect(screen.getByText("normalize project_slug")).toBeInTheDocument();
    expect(screen.queryByText("1. Red: add tests")).not.toBeInTheDocument();
  });

  it("keeps ordinary bullet and ordered list text editable", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={"- Bullet one\n- Bullet two\n\n1. Ordered one\n2. Ordered two\n"}
        onChange={onChange}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await waitFor(() => expect(screen.getAllByRole("list")).toHaveLength(2));
    expect(screen.getByText("Bullet two").closest("[data-vr-protected-block]")).toBeNull();

    view?.dispatch(view.state.tr.insertText(" edited", textNodeEnd(view, "Bullet two")));

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        "- Bullet one\n- Bullet two edited\n\n1. Ordered one\n2. Ordered two\n",
      ),
    );
  });

  it("keeps blockquote text editable", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={"> Quote body\n"}
        onChange={onChange}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByText("Quote body");
    expect(screen.getByText("Quote body").closest("[data-vr-protected-block]")).toBeNull();

    view?.dispatch(view.state.tr.insertText(" edited", textNodeEnd(view, "Quote body")));

    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("> Quote body edited\n"));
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

  it("renders protected fenced code through the preview code block", async () => {
    render(
      <MarkdownEditor
        text={
          "Command:\n\n```powershell\npnpm test -- src/tests/studio-hyperframes.test.mjs\n```\n"
        }
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByText("powershell")).toBeInTheDocument();
    expect(
      screen.getByText("pnpm test -- src/tests/studio-hyperframes.test.mjs"),
    ).toBeInTheDocument();
    expect(screen.queryByText("```powershell")).not.toBeInTheDocument();
  });

  it("keeps ordinary fenced code natively editable in place (CE-3)", async () => {
    let view: EditorView | null = null;
    const onChange = vi.fn();
    render(
      <MarkdownEditor
        text={"Intro\n\n```ts\nconst x = 1;\n```\n"}
        onChange={onChange}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    expect(await screen.findByText("const x = 1;")).toBeInTheDocument();
    expect(view).not.toBeNull();
    expect(view?.state.doc.child(1).type.name).toBe("code_fence");
    // The fence content is plain text in the ProseMirror doc — clickable/editable directly.
    const textbox = screen.getByRole("textbox", { name: "Markdown Hybrid editor" });
    expect(textbox).toBeInTheDocument();
    expect(document.querySelector(".vr-pm-code-fence")).not.toBeNull();
    expect(document.querySelector("[data-testid='markdown-code-editor']")).toBeNull();
  });

  it("commits native code-fence typing through the core (CE-3)", async () => {
    let view: EditorView | null = null;
    const core = MarkdownDocumentCore.create({
      documentId: "/tmp/code-fence-native.md",
      initialLogicalSource: "Intro\n\n```ts\nconst x = 1;\n```\n",
    });
    render(
      <MarkdownEditor
        text={"Intro\n\n```ts\nconst x = 1;\n```\n"}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await waitFor(() => expect(view).not.toBeNull());
    const viewNow = view!;
    const fence = viewNow.state.doc.child(1);
    const text = fence.textContent;
    // The code_fence is a block node; its text content starts at (block pos + 1).
    let fencePos = -1;
    viewNow.state.doc.descendants((node, pos) => {
      if (node.type.name === "code_fence") {
        fencePos = pos;
        return false;
      }
      return true;
    });
    expect(fencePos).toBeGreaterThan(0);
    const contentStart = fencePos + 1;
    viewNow.dispatch(viewNow.state.tr.insertText("!", contentStart + text.length));
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("const x = 1;!"));
    expect(core.snapshot().logicalSource).toContain("```ts\n");
    void text;
  });

  it("keeps strikethrough inline-formatting prose editable", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={
          'Plain prose should be clickable and editable. Inline formatting should render normally: **bold**, *italic*, ~~deleted text~~, `inline code`, and [a link](https://example.com "Example").\n'
        }
        onChange={onChange}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    const deletedText = await screen.findByText("deleted text");
    expect(deletedText.closest("[data-vr-protected-block]")).toBeNull();
    expect(deletedText.closest("s,del")).toBeInTheDocument();

    view?.dispatch(
      view.state.tr.insertText(
        " edited",
        textEnd(
          view,
          "Plain prose should be clickable and editable. Inline formatting should render normally: bold, italic, deleted text, inline code, and a link.",
        ),
      ),
    );

    await waitFor(() =>
      expect(onChange.mock.calls.at(-1)?.[0]).toContain(
        'Plain prose should be clickable and editable. Inline formatting should render normally: **bold**, *italic*, ~~deleted text~~, `inline code`, and [a link](https://example.com "Example"). edited',
      ),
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
