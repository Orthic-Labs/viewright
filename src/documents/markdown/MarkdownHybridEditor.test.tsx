// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { undo } from "prosemirror-history";
import type { EditorView } from "prosemirror-view";
import * as parseMarkdown from "./parseMarkdown";
import { MarkdownHybridEditor } from "./MarkdownHybridEditor";
import type { SearchProvider } from "../types";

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

describe("MarkdownHybridEditor Phase 1B proof", () => {
  it("mounts a real ProseMirror editor and emits edited Markdown text", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownHybridEditor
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
      <MarkdownHybridEditor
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
      <MarkdownHybridEditor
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
    expect(screen.queryByText("This has **bold** markup and `inline code`")).not.toBeInTheDocument();

    view?.dispatch(view.state.tr.insertText(" edited", textEnd(view, "This has bold markup and inline code")));

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        "Plain paragraph\n\nThis has **bold** markup and `inline code` edited\n",
      ),
    );
  });

  it("parses Markdown pasted into the rendered editor", async () => {
    const onChange = vi.fn();
    render(<MarkdownHybridEditor text={""} onChange={onChange} />);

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
      <MarkdownHybridEditor
        text={"# File Map\n\n| File | Responsibility |\n| --- | --- |\n| `src/App.tsx` | shell |\n"}
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByText("src/App.tsx").closest("code")).toBeInTheDocument();
    expect(screen.queryByText("| File | Responsibility |")).not.toBeInTheDocument();
  });

  it("renders [toc] as a protected table of contents", async () => {
    render(
      <MarkdownHybridEditor
        text={"[toc]\n\n# Alpha\n\n## Beta\n\nPlain paragraph\n"}
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByText("Table of contents")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Alpha" })[0]).toHaveAttribute("href", "#alpha");
    expect(screen.getAllByRole("link", { name: "Beta" })[0]).toHaveAttribute("href", "#beta");
    expect(screen.queryByText("[toc]")).not.toBeInTheDocument();
  });

  it("reports a protected block's source line on double-click", async () => {
    const onSourceJump = vi.fn();
    render(
      <MarkdownHybridEditor
        text={"Intro\n\n```text\nprotected block\n```\n"}
        onChange={vi.fn()}
        onSourceJump={onSourceJump}
      />,
    );

    fireEvent.doubleClick(await screen.findByText("protected block"));

    expect(onSourceJump).toHaveBeenCalledWith(3);
  });

  it("keeps raw HTML visible as source-owned text", async () => {
    render(
      <MarkdownHybridEditor
        text={"Intro\n\n<section data-vr-dogfood=\"html\">\n  <strong>Raw HTML</strong>\n</section>\n"}
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByText(/<section data-vr-dogfood="html">/)).toBeInTheDocument();
    expect(screen.getByText(/<strong>Raw HTML<\/strong>/)).toBeInTheDocument();
  });

  it("renders protected lists as preview lists instead of raw numbered text", async () => {
    render(
      <MarkdownHybridEditor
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
      <MarkdownHybridEditor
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
      <MarkdownHybridEditor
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
    render(<MarkdownHybridEditor text={"- [x] Done task\n- [ ] Open task\n"} onChange={onChange} />);

    const boxes = await screen.findAllByRole("checkbox");
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).not.toBeChecked();
    expect(boxes[1]).not.toBeDisabled();

    fireEvent.click(boxes[1]);

    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("- [x] Done task\n- [x] Open task\n"));
  });

  it("renders protected fenced code through the preview code block", async () => {
    render(
      <MarkdownHybridEditor
        text={"Command:\n\n```powershell\npnpm test -- src/tests/studio-hyperframes.test.mjs\n```\n"}
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByText("powershell")).toBeInTheDocument();
    expect(screen.getByText("pnpm test -- src/tests/studio-hyperframes.test.mjs")).toBeInTheDocument();
    expect(screen.queryByText("```powershell")).not.toBeInTheDocument();
  });

  it("keeps strikethrough inline-formatting prose editable", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownHybridEditor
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
      <MarkdownHybridEditor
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
    render(<MarkdownHybridEditor text={""} onChange={vi.fn()} />);

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const shell = editor.parentElement;
    expect(shell).toBeTruthy();

    fireEvent.mouseDown(shell as HTMLElement);

    expect(document.activeElement).toBe(editor);
  });

  it("selects a rendered block from the space beside it, not the first letters", async () => {
    render(<MarkdownHybridEditor text={"# Alpha\n\nParagraph body\n\nNext line"} onChange={vi.fn()} />);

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
    const block = await screen.findByText("Paragraph body");
    Object.defineProperty(block, "getBoundingClientRect", {
      value: () => ({
        left: 40,
        right: 400,
        top: 0,
        bottom: 24,
        width: 360,
        height: 24,
        x: 40,
        y: 0,
        toJSON: () => ({}),
      }),
    });
    const originalElementFromPoint = document.elementFromPoint;
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => block,
    });

    fireEvent.mouseDown(block, { button: 0, clientX: 45, clientY: 8 });
    expect(window.getSelection()?.toString()).toBe("");

    fireEvent.mouseDown(shell, { button: 0, clientX: 20, clientY: 8 });
    expect(window.getSelection()?.toString()).toContain("Paragraph body");
    expect(window.getSelection()?.toString()).not.toContain("Next line");
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: originalElementFromPoint,
    });
  });

  it("preserves trailing blank lines when editing plain prose", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    render(
      <MarkdownHybridEditor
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

  it("registers find for the rendered Hybrid surface", async () => {
    let provider: SearchProvider | null = null;
    render(
      <MarkdownHybridEditor
        text={"Alpha beta alpha\n\nAlphabet soup\n"}
        onChange={vi.fn()}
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
    expect(provider?.next()).toEqual({ count: 2, activeIndex: 1 });
    provider?.close();
  });

  it("keeps the same EditorView when a parent echoes edited text back", async () => {
    const onChange = vi.fn();
    let view: EditorView | null = null;
    const onEditorReady = vi.fn((next: EditorView | null) => {
      view = next;
    });
    const { rerender } = render(
      <MarkdownHybridEditor text={"Hello\n"} onChange={onChange} onEditorReady={onEditorReady} />,
    );

    await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    const firstView = view;
    view?.dispatch(view.state.tr.insertText("!", textEnd(view, "Hello")));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("Hello!\n"));

    rerender(
      <MarkdownHybridEditor text={"Hello!\n"} onChange={onChange} onEditorReady={onEditorReady} />,
    );

    expect(view).toBe(firstView);
    expect(onEditorReady).toHaveBeenCalledTimes(1);
  });

  it("keeps the original source visible if Markdown parsing throws", async () => {
    vi.spyOn(parseMarkdown, "parseToTree").mockImplementation(() => {
      throw new Error("parser unavailable");
    });

    render(<MarkdownHybridEditor text={"**raw**\n"} onChange={vi.fn()} />);

    expect((await screen.findByText("**raw**")).closest("[data-vr-raw-block]")).toHaveAttribute(
      "data-vr-raw-block",
      "parse-error",
    );
  });
});
