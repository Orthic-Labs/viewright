// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { undo } from "prosemirror-history";
import { NodeSelection, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { MarkdownEditor } from "./MarkdownEditor";
import { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";
import {
  getMarkdownTableSourceRange,
  markdownTableAddRowAfter,
  setMarkdownTableAlignment,
  type MarkdownTableContext,
} from "./tables/markdownTableCommands";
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
    const onTableEditRequest = vi.fn();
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
        onTableEditRequest={onTableEditRequest}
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
    fireEvent.doubleClick(tableFrame);
    expect(onTableEditRequest).toHaveBeenCalledWith({ from: 7, to: source.length - 1 });
  });

  it("opens the whole-table editor when double-clicking cell content", async () => {
    const source = "Intro\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table-cell-double-click.md",
      initialLogicalSource: source,
    });
    const onTableEditRequest = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={source}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
        onTableEditRequest={onTableEditRequest}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    if (!view) throw new Error("editor view missing");
    view.dispatch(
      view.state.tr.setSelection(
        TextSelection.near(view.state.doc.resolve(tableTextStart(view))),
        1,
      ),
    );

    fireEvent.doubleClick(screen.getByText("Alpha"));

    expect(onTableEditRequest).toHaveBeenCalledWith({ from: 7, to: source.length - 1 });
  });

  it("visually occludes the selected rendered table with its contained grid editor", async () => {
    const source = "Intro\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table-overlay.md",
      initialLogicalSource: source,
    });
    render(
      <MarkdownEditor
        text={source}
        core={core}
        onChange={vi.fn()}
        tableEditRange={{ from: 7, to: source.length - 1 }}
      />,
    );
    expect(await screen.findByTestId("markdown-table-block-editor")).toBeInTheDocument();
    const overlay = screen.getByTestId("markdown-table-block-editor");
    await waitFor(() => {
      const editorRoot = screen.getByRole("textbox", { name: "Markdown Hybrid editor" });
      const renderedTable = document.querySelector<HTMLElement>("[data-vr-markdown-table='true']");
      expect(editorRoot).toHaveClass("vr-markdown-table-edit-open");
      expect(renderedTable).toBeInTheDocument();
    });
    expect(overlay).toHaveClass("fixed", "z-10");
    expect(overlay.style.left).toBe("16px");
    expect(overlay.style.width).toBe("240px");
    expect(overlay.style.minHeight).toBe("192px");
    expect(screen.getByTestId("markdown-table-editor-controls")).toHaveClass(
      "vr-markdown-table-editor-controls",
    );
  });

  it("uses available document width & keeps grid controls in a separate row", async () => {
    const source = "Intro\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table-overlay-width.md",
      initialLogicalSource: source,
    });
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function () {
        if (this.classList.contains("relative")) {
          return { left: 0, top: 0, width: 720, height: 480, right: 720, bottom: 480 } as DOMRect;
        }
        if (this.matches("[data-vr-markdown-table='true']")) {
          return { left: 32, top: 0, width: 640, height: 160, right: 672, bottom: 160 } as DOMRect;
        }
        if (this.classList.contains("vr-pm-table")) {
          return { left: 32, top: 0, width: 640, height: 160, right: 672, bottom: 160 } as DOMRect;
        }
        return originalRect.call(this);
      });
    render(
      <MarkdownEditor
        text={source}
        core={core}
        onChange={vi.fn()}
        tableEditRange={{ from: 7, to: source.length - 1 }}
      />,
    );
    const overlay = await screen.findByTestId("markdown-table-block-editor");
    await waitFor(() => expect(overlay.style.width).toBe("688px"));
    expect(screen.getByTestId("markdown-table-editor-controls")).toBeInTheDocument();
    rectSpy.mockRestore();
  });

  it("keeps a partially scrolled table editor inside the document viewport", async () => {
    const source = "Intro\n\n| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n";
    const core = MarkdownDocumentCore.create({
      documentId: "/notes/table-overlay-scroll.md",
      initialLogicalSource: source,
    });
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function () {
        if (this.matches("[data-document-scroll]")) {
          return { left: 0, top: 100, width: 720, height: 400, right: 720, bottom: 500 } as DOMRect;
        }
        if (this.classList.contains("relative")) {
          return {
            left: 0,
            top: -140,
            width: 720,
            height: 640,
            right: 720,
            bottom: 500,
          } as DOMRect;
        }
        if (this.matches("[data-vr-markdown-table='true']")) {
          return { left: 32, top: 64, width: 640, height: 160, right: 672, bottom: 224 } as DOMRect;
        }
        if (this.classList.contains("vr-pm-table")) {
          return { left: 32, top: 64, width: 640, height: 160, right: 672, bottom: 224 } as DOMRect;
        }
        return originalRect.call(this);
      });
    const setInitialScroll = (node: HTMLDivElement | null) => {
      if (node) node.scrollTop = 240;
    };
    render(
      <div ref={setInitialScroll} data-document-scroll>
        <MarkdownEditor
          text={source}
          core={core}
          onChange={vi.fn()}
          tableEditRange={{ from: 7, to: source.length - 1 }}
        />
      </div>,
    );

    const overlay = await screen.findByTestId("markdown-table-block-editor");
    const scroller = overlay.closest("[data-document-scroll]") as HTMLDivElement;
    expect(scroller.scrollTop).toBe(240);
    expect(overlay.style.top).toBe("116px");
    expect(overlay.style.left).toBe("16px");
    expect(overlay.style.maxHeight).toBe("368px");
    rectSpy.mockRestore();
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

  it("opens a protected block editor on double-click", async () => {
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

    expect(await screen.findByTestId("markdown-code-editor")).toBeInTheDocument();
    expect(onSourceJump).not.toHaveBeenCalled();
  });

  it("offers a keyboard-reachable Source action for protected blocks", async () => {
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

    fireEvent.click(await screen.findByRole("button", { name: "Source" }));
    expect(onSourceJump).toHaveBeenCalledWith({
      from: source.indexOf("```text"),
      to: source.length - 1,
    });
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
