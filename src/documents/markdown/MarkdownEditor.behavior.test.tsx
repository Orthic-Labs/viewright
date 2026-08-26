// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { EditorView } from "prosemirror-view";
import { TextSelection } from "prosemirror-state";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchProvider } from "../types";
import { MarkdownEditor } from "./MarkdownEditor";
import * as parseMarkdown from "./parseMarkdown";
import { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";

afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  delete (document as Document & { caretRangeFromPoint?: unknown }).caretRangeFromPoint;
  vi.restoreAllMocks();
});

function textEnd(view: EditorView, text: string) {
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

describe("MarkdownEditor behavior", () => {
  it("selects only the clicked rendered visual line from the space beside it", async () => {
    render(
      <MarkdownEditor
        text={"# Alpha\n\nFirst visual line second visual line\n\nNext paragraph"}
        onChange={vi.fn()}
      />,
    );

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const shell = editor.parentElement as HTMLElement;
    Object.defineProperty(shell, "getBoundingClientRect", {
      value: () => ({
        left: 0,
        right: 800,
        top: 0,
        bottom: 600,
        width: 800,
        height: 600,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });
    const block = await screen.findByText("First visual line second visual line");
    Object.defineProperty(block, "getBoundingClientRect", {
      value: () => ({
        left: 40,
        right: 400,
        top: 0,
        bottom: 48,
        width: 360,
        height: 48,
        x: 40,
        y: 0,
        toJSON: () => ({}),
      }),
    });
    const text = block.firstChild as Text;
    Object.defineProperty(document, "caretRangeFromPoint", {
      configurable: true,
      value: (x: number) => {
        const range = document.createRange();
        range.setStart(text, x < 220 ? 0 : 17);
        return range;
      },
    });

    fireEvent.mouseDown(shell, { button: 0, clientX: 20, clientY: 8 });
    expect(window.getSelection()?.toString()).toBe("First visual line");
  });

  it("preserves trailing blank lines when editing plain prose", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={"Hello\n\n\n"}
        onChange={onChange}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    view?.dispatch(view.state.tr.insertText("!", textEnd(view, "Hello")));

    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("Hello!\n\n\n"));
  });

  it("preserves rendered-editor paragraph breaks when Markdown is pasted after Enter", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={"Before"}
        onChange={onChange}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    if (view) {
      view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
      view.focus();
    }
    fireEvent.keyDown(editor, { key: "Enter" });
    fireEvent.paste(editor, {
      clipboardData: {
        getData: (type: string) => (type === "text/plain" ? "Pasted paragraph" : ""),
      },
    });

    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("Before\n\nPasted paragraph"));
  });

  it("leaves Ctrl/Cmd+S to the shell instead of issuing a second editor save", async () => {
    const onSave = vi.fn();
    const shellSave = vi.fn();
    window.addEventListener("keydown", shellSave);
    render(<MarkdownEditor text={"Body"} onChange={vi.fn()} onSave={onSave} />);

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    fireEvent.keyDown(editor, { key: "s", ctrlKey: true });

    expect(shellSave).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    window.removeEventListener("keydown", shellSave);
  });

  it("registers find for the rendered Hybrid surface", async () => {
    let provider: SearchProvider | null = null;
    const onChange = vi.fn();
    render(
      <MarkdownEditor
        text={"Alpha **beta alpha**\n\nAlphabet soup\n"}
        onChange={onChange}
        registerSearchProvider={(next) => {
          provider = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });

    expect(provider?.find("alpha", { matchCase: false, wholeWord: false })).toEqual({
      count: 3,
      activeIndex: 0,
    });
    expect(provider?.find("alpha", { matchCase: false, wholeWord: true })).toEqual({
      count: 2,
      activeIndex: 0,
    });
    expect(provider?.canReplace).toBe(true);
    expect(provider?.next()).toEqual({ count: 2, activeIndex: 1 });
    expect(provider?.replace?.("omega")).toEqual({ count: 1, activeIndex: 0 });
    expect(onChange).toHaveBeenLastCalledWith("Alpha **beta omega**\n\nAlphabet soup\n");
    expect(provider?.replaceAll?.("Gamma")).toEqual({ count: 0, activeIndex: -1 });
    expect(onChange).toHaveBeenLastCalledWith("Gamma **beta omega**\n\nAlphabet soup\n");
    provider?.close();
  });

  it("keeps the same EditorView when a parent echoes edited text back", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    const onEditorReady = vi.fn((next: EditorView | null) => {
      view = next;
    });
    const { rerender } = render(
      <MarkdownEditor text={"Hello\n"} onChange={onChange} onEditorReady={onEditorReady} />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const firstView = view;
    view?.dispatch(view.state.tr.insertText("!", textEnd(view, "Hello")));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("Hello!\n"));

    rerender(
      <MarkdownEditor text={"Hello!\n"} onChange={onChange} onEditorReady={onEditorReady} />,
    );

    expect(view).toBe(firstView);
    expect(onEditorReady).toHaveBeenCalledTimes(1);
  });

  it("keeps the caret at the edited block after a Hybrid core commit", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\backspace.md",
      initialLogicalSource: "# Top\n\nFirst paragraph\n\nSecond paragraph\n\nBottom line\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const before = textEnd(view!, "Bottom line");
    view!.dispatch(view!.state.tr.setSelection(TextSelection.create(view!.state.doc, before)));
    view!.dispatch(view!.state.tr.delete(before - 1, before));

    expect(core.snapshot().logicalSource).toContain("Bottom lin");
    expect(view!.state.selection.head).toBe(before - 1);
  });

  it("undoes a Hybrid core edit with Ctrl+Z", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\undo.md",
      initialLogicalSource: "1. alpha\n2. Body\n\nNext\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );
    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    view!.dispatch(
      view!.state.tr.setSelection(TextSelection.create(view!.state.doc, textEnd(view!, "Body"))),
    );
    view!.dispatch(view!.state.tr.insertText("!"));
    expect(core.snapshot().logicalSource).toBe("1. alpha\n2. Body!\n\nNext\n");
    fireEvent.keyDown(editor, { key: "z", ctrlKey: true });
    expect(core.snapshot().logicalSource).toBe("1. alpha\n2. Body\n\nNext\n");
    expect(view!.state.doc.textContent).toBe("alphaBodyNext");
    expect(view!.state.selection.head).toBe(textEnd(view!, "Body"));
  });

  it("keeps ProseMirror content exact across coalesced Architecture QA undo/redo", async () => {
    const initialSource = "# Architecture\n\nParagraph with **content**.\n";
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\architecture-history.md",
      initialLogicalSource: initialSource,
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={initialSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const architectureEnd = "# Architecture".length;
    core.applyCommand({
      edits: [
        { from: architectureEnd, to: architectureEnd, insert: " QA", inheritMode: "preserve" },
      ],
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      isolateHistory: false,
      timestampMs: 100,
    });
    await waitFor(() =>
      expect(core.snapshot().logicalSource).toBe(
        "# Architecture QA\n\nParagraph with **content**.\n",
      ),
    );
    expect(view!.state.doc.textContent).toBe("Architecture QAParagraph with content.");
    core.applyCommand({
      edits: [
        {
          from: architectureEnd + 3,
          to: architectureEnd + 3,
          insert: "X",
          inheritMode: "preserve",
        },
      ],
      origin: "hybrid",
      label: "Typing",
      coalesceKey: "hybrid:typing",
      isolateHistory: false,
      timestampMs: 200,
    });
    expect(core.snapshot().logicalSource).toBe(
      "# Architecture QAX\n\nParagraph with **content**.\n",
    );

    fireEvent.keyDown(editor, { key: "z", ctrlKey: true });
    expect(core.snapshot().logicalSource).toBe(initialSource);
    expect(view!.state.doc.textContent).toBe("ArchitectureParagraph with content.");

    fireEvent.keyDown(editor, { key: "y", ctrlKey: true });
    expect(core.snapshot().logicalSource).toBe(
      "# Architecture QAX\n\nParagraph with **content**.\n",
    );
    expect(view!.state.doc.textContent).toBe("Architecture QAXParagraph with content.");
  });

  it("restores deep list & blockquote selections after earlier siblings lengthen", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\nested-selection.md",
      initialLogicalSource: "- First\n- Second item\n\n> First quote\n>\n> Second quote\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );
    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });

    view!.dispatch(
      view!.state.tr.setSelection(
        TextSelection.create(view!.state.doc, textEnd(view!, "Second item")),
      ),
    );
    core.replaceFromExternal(
      "- First sibling lengthened\n- Second item\n\n> First quote lengthened\n>\n> Second quote\n",
    );
    expect(view!.state.selection.head).toBe(textEnd(view!, "Second item"));

    view!.dispatch(
      view!.state.tr.setSelection(
        TextSelection.create(view!.state.doc, textEnd(view!, "Second quote")),
      ),
    );
    core.replaceFromExternal(
      "- First sibling lengthened again\n- Second item\n\n> First quote lengthened again\n>\n> Second quote\n",
    );
    expect(view!.state.selection.head).toBe(textEnd(view!, "Second quote"));
  });

  it("maps repeated rendered text to its positioned Markdown leaf", async () => {
    const offsets: number[] = [];
    let view: EditorView | null = null;
    const source = "**same** [same](same)\n\n- same\n\n> same\n";
    render(
      <MarkdownEditor
        text={source}
        onChange={vi.fn()}
        onCaretOffsetChange={(offset) => offsets.push(offset)}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );
    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const positions: number[] = [];
    view!.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === "same") positions.push(pos + node.text.length);
    });
    for (const position of positions)
      view!.dispatch(view!.state.tr.setSelection(TextSelection.create(view!.state.doc, position)));

    expect(offsets).toEqual([
      source.indexOf("**same**") + 8,
      source.indexOf("[same") + 5,
      source.indexOf("- same") + 6,
      source.lastIndexOf("> same") + 6,
    ]);
  });

  it("syncs smart HTML paste commits back into the ProseMirror view", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "smart-paste.md",
      initialLogicalSource: "Before\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );
    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    fireEvent.paste(editor, {
      clipboardData: {
        getData: (type: string) => (type === "text/html" ? "<p>Pasted</p>" : "Pasted"),
      },
    });
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("Pasted"));
    expect(view!.state.doc.textContent).toContain("Pasted");
    core.undo();
    expect(view!.state.doc.textContent).toBe("Before");
  });

  it("keeps the original source visible if Markdown parsing throws", async () => {
    vi.spyOn(parseMarkdown, "parseToTree").mockImplementation(() => {
      throw new Error("parser unavailable");
    });

    render(<MarkdownEditor text={"**raw**\n"} onChange={vi.fn()} />);

    expect((await screen.findByText("**raw**")).closest("[data-vr-raw-block]")).toHaveAttribute(
      "data-vr-raw-block",
      "parse-error",
    );
  });

  it("opens the insert menu at the caret when '/' is typed at the start of an empty paragraph", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\slash-menu.md",
      initialLogicalSource: "# Top\n\nFirst paragraph\n\nSecond paragraph\n\nBottom line\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    // Empty the second paragraph so it becomes an empty, plain paragraph to trigger from.
    let secondParagraphRange: { from: number; to: number } | null = null;
    view!.state.doc.forEach((node, offset) => {
      if (
        !secondParagraphRange &&
        node.type.name === "paragraph" &&
        node.textContent.trim() === "Second paragraph"
      ) {
        secondParagraphRange = { from: offset + 1, to: offset + 1 + node.content.size };
      }
    });
    if (!secondParagraphRange) {
      throw new Error(
        `No 'Second paragraph' node found in doc: ${JSON.stringify(view!.state.doc.toJSON())}`,
      );
    }
    view!.dispatch(view!.state.tr.delete(secondParagraphRange!.from, secondParagraphRange!.to));

    let emptyParagraphStart = -1;
    view!.state.doc.forEach((node, offset) => {
      if (emptyParagraphStart < 0 && node.type.name === "paragraph" && node.textContent === "") {
        emptyParagraphStart = offset + 1;
      }
    });
    expect(emptyParagraphStart).toBeGreaterThan(0);
    Object.defineProperty(view!, "coordsAtPos", {
      configurable: true,
      value: () => ({ left: 10, right: 10, top: 20, bottom: 30 }),
    });

    const handled = view!.someProp("handleTextInput", (fn) =>
      fn(view!, emptyParagraphStart, emptyParagraphStart, "/"),
    );
    expect(handled).toBe(true);
    expect(core.snapshot().logicalSource).not.toContain("/");

    const menu = await screen.findByTestId("markdown-insert-menu");
    expect(menu).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("md-insert-heading"));
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("## "));
    expect(screen.queryByTestId("markdown-insert-menu")).not.toBeInTheDocument();
  });

  it("does not trigger the insert menu for '/' typed mid-line", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\slash-mid-line.md",
      initialLogicalSource: "Hello world\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const pos = textEnd(view!, "Hello world");

    const handled = view!.someProp("handleTextInput", (fn) => fn(view!, pos, pos, "/"));
    expect(handled).toBeFalsy();
    expect(screen.queryByTestId("markdown-insert-menu")).not.toBeInTheDocument();
  });

  it("moves the caret's block down with Alt+ArrowDown and up with Alt+ArrowUp", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\move-block.md",
      initialLogicalSource: "Alpha\n\nBeta\n\nGamma\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    view!.dispatch(
      view!.state.tr.setSelection(TextSelection.create(view!.state.doc, textEnd(view!, "Beta"))),
    );

    // The block-controls panel is never hovered/opened in this test — ⌥↑/⌥↓ must still work
    // with it hidden, since the keymap reads the core/view directly and does not depend on
    // the panel's React visibility state.
    expect(screen.queryByTestId("markdown-block-controls")).not.toBeInTheDocument();

    fireEvent.keyDown(editor, { key: "ArrowDown", altKey: true });
    expect(core.snapshot().logicalSource).toBe("Alpha\n\nGamma\n\nBeta\n");
    expect(screen.queryByTestId("markdown-block-controls")).not.toBeInTheDocument();

    fireEvent.keyDown(editor, { key: "ArrowUp", altKey: true });
    expect(core.snapshot().logicalSource).toBe("Alpha\n\nBeta\n\nGamma\n");
  });

  it("does not move the first block up or the last block down", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\move-block-edges.md",
      initialLogicalSource: "Alpha\n\nBeta\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    view!.dispatch(
      view!.state.tr.setSelection(TextSelection.create(view!.state.doc, textEnd(view!, "Alpha"))),
    );
    fireEvent.keyDown(editor, { key: "ArrowUp", altKey: true });
    expect(core.snapshot().logicalSource).toBe("Alpha\n\nBeta\n");

    view!.dispatch(
      view!.state.tr.setSelection(TextSelection.create(view!.state.doc, textEnd(view!, "Beta"))),
    );
    fireEvent.keyDown(editor, { key: "ArrowDown", altKey: true });
    expect(core.snapshot().logicalSource).toBe("Alpha\n\nBeta\n");
  });

  it("shows block controls at the caret and moves/deletes the block via the toolbar buttons", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\block-controls.md",
      initialLogicalSource: "Alpha\n\nBeta\n\nGamma\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    Object.defineProperty(view!, "coordsAtPos", {
      configurable: true,
      value: () => ({ left: 100, right: 100, top: 40, bottom: 60 }),
    });
    view!.dispatch(
      view!.state.tr.setSelection(TextSelection.create(view!.state.doc, textEnd(view!, "Beta"))),
    );
    fireEvent.mouseEnter(screen.getByTestId("markdown-editor-pane"));

    const toolbar = await screen.findByTestId("markdown-block-controls");
    expect(toolbar).toBeInTheDocument();
    expect(screen.getByTestId("md-block-move-up")).not.toBeDisabled();
    expect(screen.getByTestId("md-block-move-down")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("md-block-move-up"));
    expect(core.snapshot().logicalSource).toBe("Beta\n\nAlpha\n\nGamma\n");

    view!.dispatch(
      view!.state.tr.setSelection(TextSelection.create(view!.state.doc, textEnd(view!, "Gamma"))),
    );
    await waitFor(() => expect(screen.getByTestId("md-block-move-down")).toBeDisabled());
    fireEvent.click(screen.getByTestId("md-block-delete"));
    await waitFor(() => expect(core.snapshot().logicalSource).toBe("Beta\n\nAlpha\n"));
  });

  it("turns a paragraph into a heading via the block controls' Turn into menu", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\turn-into.md",
      initialLogicalSource: "Some paragraph text.\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    Object.defineProperty(view!, "coordsAtPos", {
      configurable: true,
      value: () => ({ left: 100, right: 100, top: 40, bottom: 60 }),
    });
    view!.dispatch(
      view!.state.tr.setSelection(
        TextSelection.create(view!.state.doc, textEnd(view!, "Some paragraph text.")),
      ),
    );
    fireEvent.mouseEnter(screen.getByTestId("markdown-editor-pane"));

    await screen.findByTestId("markdown-block-controls");
    fireEvent.click(screen.getByTestId("md-block-turn-into"));
    fireEvent.click(await screen.findByTestId("md-turn-into-heading-2"));

    await waitFor(() =>
      expect(core.snapshot().logicalSource).toBe("## Some paragraph text.\n"),
    );
    expect(screen.queryByTestId("md-turn-into-menu")).not.toBeInTheDocument();

    // Undo is one step: back to the original paragraph in a single Ctrl+Z.
    const editor = screen.getByRole("textbox", { name: "Markdown Hybrid editor" });
    fireEvent.keyDown(editor, { key: "z", ctrlKey: true });
    expect(core.snapshot().logicalSource).toBe("Some paragraph text.\n");
  });

  it("does not offer Turn into for a multi-item list (unsafe, would discard items)", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\turn-into-unsafe.md",
      initialLogicalSource: "- First\n- Second\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    Object.defineProperty(view!, "coordsAtPos", {
      configurable: true,
      value: () => ({ left: 100, right: 100, top: 40, bottom: 60 }),
    });
    view!.dispatch(
      view!.state.tr.setSelection(TextSelection.create(view!.state.doc, textEnd(view!, "First"))),
    );
    fireEvent.mouseEnter(screen.getByTestId("markdown-editor-pane"));

    await screen.findByTestId("markdown-block-controls");
    // A multi-item list has no safe forward transform (paragraph would discard "Second"),
    // and it's already a bulleted list, so numbered-list is its only safe target — the
    // control must still exist but must never offer "Paragraph".
    fireEvent.click(screen.getByTestId("md-block-turn-into"));
    expect(screen.queryByTestId("md-turn-into-paragraph")).not.toBeInTheDocument();
    expect(await screen.findByTestId("md-turn-into-numbered-list")).toBeInTheDocument();
  });

  it("keeps the block controls panel hidden until the editor pane is hovered, and hides it again on mouseleave", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\block-controls-visibility.md",
      initialLogicalSource: "Alpha\n\nBeta\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    Object.defineProperty(view!, "coordsAtPos", {
      configurable: true,
      value: () => ({ left: 100, right: 100, top: 40, bottom: 60 }),
    });
    view!.dispatch(
      view!.state.tr.setSelection(TextSelection.create(view!.state.doc, textEnd(view!, "Beta"))),
    );

    // Caret is inside a block, but the pane has never been hovered: the panel must stay hidden
    // (it was previously a persistent "mystery object" floating over the sidebar).
    expect(screen.queryByTestId("markdown-block-controls")).not.toBeInTheDocument();

    const pane = screen.getByTestId("markdown-editor-pane");
    fireEvent.mouseEnter(pane);
    expect(await screen.findByTestId("markdown-block-controls")).toBeInTheDocument();

    fireEvent.mouseLeave(pane);
    await waitFor(() =>
      expect(screen.queryByTestId("markdown-block-controls")).not.toBeInTheDocument(),
    );
  });

  it("keeps the block controls panel visible while its Turn into menu is open, even after the pointer leaves the pane", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\block-controls-open.md",
      initialLogicalSource: "Some text.\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    Object.defineProperty(view!, "coordsAtPos", {
      configurable: true,
      value: () => ({ left: 100, right: 100, top: 40, bottom: 60 }),
    });
    view!.dispatch(
      view!.state.tr.setSelection(TextSelection.create(view!.state.doc, textEnd(view!, "Some text."))),
    );

    const pane = screen.getByTestId("markdown-editor-pane");
    fireEvent.mouseEnter(pane);
    await screen.findByTestId("markdown-block-controls");
    fireEvent.click(screen.getByTestId("md-block-turn-into"));
    await screen.findByTestId("md-turn-into-menu");

    // Simulate the mouse having moved off the pane while the "Turn into" submenu is open
    // (e.g. dragging toward the menu items) — the panel must stay up.
    fireEvent.mouseLeave(pane);
    expect(screen.getByTestId("markdown-block-controls")).toBeInTheDocument();
    expect(screen.getByTestId("md-turn-into-menu")).toBeInTheDocument();
  });

  it("clamps the block controls panel inside the editor pane instead of overlapping content to its left", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "D:\\ViewRight QA\\block-controls-clamp.md",
      initialLogicalSource: "Alpha\n\nBeta\n",
    });
    let view: EditorView | null = null;
    render(
      <MarkdownEditor
        text={core.snapshot().logicalSource}
        core={core}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const pane = screen.getByTestId("markdown-editor-pane");
    // Simulate the pane sitting right at the viewport's left edge (immediately beside a
    // sidebar) and the caret's block also near that edge — the historical bug pushed the
    // panel to `left - 36`, i.e. off the pane entirely and over whatever sits to its left.
    Object.defineProperty(pane, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        left: 0,
        right: 800,
        top: 0,
        bottom: 600,
        width: 800,
        height: 600,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });
    Object.defineProperty(view!, "coordsAtPos", {
      configurable: true,
      value: () => ({ left: 10, right: 10, top: 40, bottom: 60 }),
    });
    view!.dispatch(
      view!.state.tr.setSelection(TextSelection.create(view!.state.doc, textEnd(view!, "Beta"))),
    );
    fireEvent.mouseEnter(pane);

    const toolbar = await screen.findByTestId("markdown-block-controls");
    const left = Number.parseFloat(String((toolbar as HTMLElement).style.left));
    expect(left).toBeGreaterThanOrEqual(0);
    expect(toolbar.style.position).toBe("absolute");
  });
});
