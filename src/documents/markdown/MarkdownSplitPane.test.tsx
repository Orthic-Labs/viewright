// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchProvider } from "../types";
import { scrollPosIntoView } from "../txt/cmScroll";
import { SettingsProvider } from "../../settings/settings";
import {
  MarkdownSplitPane,
  selectAndScrollSourceLine,
  useMarkdownSourceDrawer,
} from "./MarkdownSplitPane";
import * as parseMarkdown from "./parseMarkdown";

const printDocumentContent = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../../app/documentPrinting", () => ({ printDocumentContent }));

vi.mock("../txt/cmScroll", () => ({
  scrollPosIntoView: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  printDocumentContent.mockClear();
});

describe("MarkdownSplitPane", () => {
  it("prints rendered Markdown through a document-only snapshot", async () => {
    render(
      <SettingsProvider>
        <MarkdownSplitPane
          text="# Printable"
          showSource={false}
          active
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    await screen.findByRole("heading", { name: "Printable" });

    const event = new Event("viewright:print", { cancelable: true });
    expect(window.dispatchEvent(event)).toBe(false);
    await waitFor(() =>
      expect(printDocumentContent).toHaveBeenCalledWith({
        kind: "rich-text",
        element: expect.any(HTMLElement),
      }),
    );
  });

  it("refreshes the preview from a source-editor change without closing the drawer", async () => {
    const onChange = vi.fn();
    const { container } = render(
      <SettingsProvider>
        <MarkdownSplitPane
          text="# Before"
          showSource
          onChange={onChange}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );

    await waitFor(() => expect(container.querySelector(".cm-editor")).toBeInTheDocument(), {
      timeout: 8000,
    });
    const editor = EditorView.findFromDOM(container.querySelector(".cm-editor")!);
    expect(editor).not.toBeNull();

    act(() => {
      editor?.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: "# After" } });
    });

    await waitFor(() => expect(screen.getByRole("heading", { name: "After" })).toBeInTheDocument());
    expect(onChange).toHaveBeenCalledWith("# After");
    expect(screen.getByRole("textbox", { name: "Markdown Hybrid editor" })).toBeInTheDocument();
  });

  it("refreshes the rendered Markdown when the live source store publishes", async () => {
    let liveText = "# Before";
    const listeners = new Set<() => void>();
    const subscribeEdits = (_path: string, callback: () => void) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    };

    render(
      <SettingsProvider>
        <MarkdownSplitPane
          text={liveText}
          documentPath="/notes/example.md"
          subscribeEdits={subscribeEdits}
          getEditSnapshot={() => liveText}
          showSource
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );

    await screen.findByRole("heading", { name: "Before" });
    act(() => {
      liveText = "# After";
      for (const listener of listeners) listener();
    });

    await waitFor(() => expect(screen.getByRole("heading", { name: "After" })).toBeInTheDocument());
  });

  it("does not parse headings again when a mounted tab rerenders with unchanged text", () => {
    const parse = vi.spyOn(parseMarkdown, "parseToTree");
    const { rerender } = renderHook(({ text }) => useMarkdownSourceDrawer(text), {
      initialProps: { text: "# Stable heading\n\nBody unique to memo test" },
    });

    expect(parse).toHaveBeenCalledTimes(1);
    rerender({ text: "# Stable heading\n\nBody unique to memo test" });
    expect(parse).toHaveBeenCalledTimes(1);
    rerender({ text: "# Changed heading\n\nBody unique to memo test" });
    expect(parse).toHaveBeenCalledTimes(2);
  });

  it("selects the whole target source line when jumping from preview", () => {
    const dispatch = vi.fn();
    const focus = vi.fn();
    const view = {
      state: {
        doc: {
          lines: 3,
          line: (line: number) => ({ from: line === 2 ? 7 : 0, to: line === 2 ? 18 : 6 }),
        },
      },
      dispatch,
      focus,
    } as unknown as Parameters<typeof selectAndScrollSourceLine>[0];

    selectAndScrollSourceLine(view, 2);

    expect(dispatch).toHaveBeenCalledWith({
      selection: { anchor: 7, head: 18 },
      scrollIntoView: true,
      userEvent: "select.pointer",
    });
    expect(scrollPosIntoView).toHaveBeenCalledWith(view, 7);
    expect(focus).toHaveBeenCalled();
  });

  it("shows the rendered ProseMirror editor when the drawer is closed", async () => {
    const calls: (SearchProvider | null)[] = [];
    const { container } = render(
      <SettingsProvider>
        <MarkdownSplitPane
          text="# Title"
          showSource={false}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={(p) => calls.push(p)}
        />
      </SettingsProvider>,
    );
    expect(await screen.findByRole("textbox", { name: "Markdown Hybrid editor" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Title" })).toBeInTheDocument();
    expect(container.querySelector("article")).not.toBeInTheDocument();
    expect(container.querySelector(".cm-editor")).not.toBeInTheDocument();
    await waitFor(() => expect(calls.filter(Boolean).at(-1)?.kind).toBe("markdown-preview"));
  });

  it("opens a source drawer (preview stays mounted) and hands find to the source editor", async () => {
    const calls: (SearchProvider | null)[] = [];
    const { container } = render(
      <SettingsProvider>
        <MarkdownSplitPane
          text="# Title"
          showSource
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={(provider) => calls.push(provider)}
        />
      </SettingsProvider>,
    );

    // The source editor is lazy (keeps md-open light); allow generous time for the chunk under a busy
    // full-suite run.
    await waitFor(() => expect(container.querySelector(".cm-editor")).toBeInTheDocument(), {
      timeout: 8000,
    });
    await waitFor(() => expect(calls.filter(Boolean).at(-1)?.kind).toBe("source"), {
      timeout: 8000,
    });
    expect(screen.getByRole("textbox", { name: "Markdown Hybrid editor" })).toBeInTheDocument();
  });

  it("can toggle the markdown source drawer between split and fullscreen", async () => {
    const { container } = render(
      <SettingsProvider>
        <MarkdownSplitPane
          text="# Title"
          showSource
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );

    expect(await screen.findByRole("textbox", { name: "Markdown Hybrid editor" }, { timeout: 8000 })).toBeInTheDocument();
    fireEvent.mouseDown(
      await screen.findByRole("button", { name: "Expand markdown source" }, { timeout: 8000 }),
    );
    expect(screen.queryByRole("textbox", { name: "Markdown Hybrid editor" })).not.toBeInTheDocument();
    const fullscreenSource = container.querySelector("section.flex-1");
    expect(fullscreenSource).toHaveClass("-ml-px");
    expect(fullscreenSource).not.toHaveClass("border-l");
    fireEvent.mouseDown(screen.getByRole("button", { name: "Restore markdown split" }));
    expect(screen.getByRole("textbox", { name: "Markdown Hybrid editor" })).toBeInTheDocument();
  });

  it("shows source aids for outline, focus, and typewriter mode", async () => {
    render(
      <SettingsProvider>
        <MarkdownSplitPane
          text={"# Alpha\n\n## Beta"}
          showSource
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );

    expect(
      await screen.findByRole("button", { name: "Jump to heading" }, { timeout: 8000 }),
    ).toBeInTheDocument();
    const focus = screen.getByRole("button", { name: "Focus current source line" });
    const type = screen.getByRole("button", { name: "Typewriter source mode" });
    fireEvent.mouseDown(focus);
    fireEvent.mouseDown(type);

    expect(focus).toHaveAttribute("aria-pressed", "true");
    expect(type).toHaveAttribute("aria-pressed", "true");
  });

  it("opens source when a protected preview block asks for its source line", async () => {
    const onChangeView = vi.fn();
    render(
      <SettingsProvider>
        <MarkdownSplitPane
          text={"Intro\n\n```text\nprotected block\n```\n"}
          showSource={false}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
          onChangeView={onChangeView}
        />
      </SettingsProvider>,
    );

    fireEvent.doubleClick(await screen.findByText("protected block"));

    expect(onChangeView).toHaveBeenCalledWith("source");
  });
});
