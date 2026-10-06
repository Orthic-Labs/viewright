// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { EditorView } from "@codemirror/view";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollPosIntoView } from "../txt/cmScroll";
import { SettingsProvider } from "../../settings/settings";
import { MarkdownCoreProvider } from "./MarkdownCoreProvider";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import {
  MarkdownSplitPane,
  MarkdownSourceFallback,
  selectAndScrollSourceLine,
  selectAndScrollSourceRange,
  useMarkdownSourceDrawer,
} from "./MarkdownSplitPane";
import * as parseMarkdown from "./parseMarkdown";
import type { MarkdownExportApi } from "./export/markdownExportTypes";

vi.mock("../../app/documentPrinting", () => ({
  printDocumentContent: vi.fn(async () => true),
  printHtmlMarkup: vi.fn(async () => true),
}));

vi.mock("../txt/cmScroll", () => ({
  scrollPosIntoView: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("MarkdownSplitPane", () => {
  it("keeps exact Markdown source readable while the source editor chunk loads", () => {
    const source = "# Visible immediately\n\n- source stays readable";
    const { container } = render(<MarkdownSourceFallback text={source} />);
    const fallback = container.querySelector("[data-vr-markdown-source-fallback]");

    expect(fallback).toBeVisible();
    expect(fallback?.textContent).toBe(source);
  });

  it("registers canonical export only for its active core-backed pane", async () => {
    let api: MarkdownExportApi | null = null;
    const registerMarkdownExport = vi.fn((next: MarkdownExportApi | null) => {
      api = next;
    });
    const view = render(
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <MarkdownCoreProvider
            documentId="/tmp/printable.md"
            initialText="# Printable"
            onChange={vi.fn()}
          >
            <MarkdownSplitPane
              text="# Printable"
              documentPath="/tmp/printable.md"
              showSource={false}
              active
              onChange={vi.fn()}
              onSave={vi.fn()}
              registerSearchProvider={vi.fn()}
              registerMarkdownExport={registerMarkdownExport}
            />
          </MarkdownCoreProvider>
        </BlockDraftProvider>
      </SettingsProvider>,
    );
    await screen.findByRole("heading", { name: "Printable" });
    expect(screen.getByRole("toolbar", { name: "Markdown tools" })).toBeInTheDocument();
    await waitFor(() => expect(api).not.toBeNull());
    expect(api?.documentPath).toBe("/tmp/printable.md");
    view.unmount();
    expect(registerMarkdownExport).toHaveBeenLastCalledWith(null);
  });

  it("restores dirty source selection and scroll through the app-owned source store after cold remount", async () => {
    const documentPath = "/test/dirty.md";
    const sourceViewStateRef = {
      current: {} as Record<string, import("../txt/TxtEditor").SourceEditorViewState>,
    };
    const source = Array.from({ length: 80 }, (_, index) => `line ${index}`).join("\n");
    const mount = () =>
      render(
        <SettingsProvider>
          <MarkdownSplitPane
            text={source}
            documentPath={documentPath}
            showSource
            onChange={vi.fn()}
            onSave={vi.fn()}
            registerSearchProvider={vi.fn()}
            sourceViewStateRef={sourceViewStateRef}
          />
        </SettingsProvider>,
      );

    const first = mount();
    await waitFor(() => expect(first.container.querySelector(".cm-editor")).toBeInTheDocument());
    const firstView = EditorView.findFromDOM(first.container.querySelector(".cm-editor")!);
    expect(firstView).not.toBeNull();
    act(() => {
      firstView?.dispatch({ selection: { anchor: 17, head: 26 } });
      firstView!.scrollDOM.scrollTop = 81;
      firstView!.scrollDOM.scrollLeft = 6;
    });
    first.unmount();

    expect(sourceViewStateRef.current[documentPath]).toMatchObject({
      anchor: 17,
      head: 26,
      scrollTop: 81,
      scrollLeft: 6,
    });

    const second = mount();
    await waitFor(() => expect(second.container.querySelector(".cm-editor")).toBeInTheDocument());
    const secondView = EditorView.findFromDOM(second.container.querySelector(".cm-editor")!);
    expect(secondView?.state.selection.main).toMatchObject({ anchor: 17, head: 26 });
    await waitFor(() => {
      expect(secondView?.scrollDOM.scrollTop).toBe(81);
      expect(secondView?.scrollDOM.scrollLeft).toBe(6);
    });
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

  it("selects an exact protected-block source range", () => {
    const dispatch = vi.fn();
    const focus = vi.fn();
    const view = {
      state: { doc: { length: 28 } },
      dispatch,
      focus,
    } as unknown as Parameters<typeof selectAndScrollSourceRange>[0];

    selectAndScrollSourceRange(view, { from: 7, to: 22 });

    expect(dispatch).toHaveBeenCalledWith({
      selection: { anchor: 7, head: 22 },
      scrollIntoView: true,
      userEvent: "select.pointer",
    });
    expect(scrollPosIntoView).toHaveBeenCalledWith(view, 7);
    expect(focus).toHaveBeenCalled();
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

  it("uses preserved DOM selection when pointer selection is newer than ProseMirror state", async () => {
    const onChange = vi.fn();
    render(
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <MarkdownCoreProvider
            documentId="/tmp/dom-heading.md"
            initialText={"First paragraph\n\nSecond paragraph"}
            onChange={onChange}
          >
            <MarkdownSplitPane
              text={"First paragraph\n\nSecond paragraph"}
              documentPath="/tmp/dom-heading.md"
              showSource={false}
              active
              onChange={onChange}
              onSave={vi.fn()}
              registerSearchProvider={vi.fn()}
            />
          </MarkdownCoreProvider>
        </BlockDraftProvider>
      </SettingsProvider>,
    );

    const second = await screen.findByText("Second paragraph");
    const range = document.createRange();
    range.setStart(second.firstChild!, 3);
    range.collapse(true);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    // H1 is "Title" in the paragraph-style menu.
    fireEvent.mouseDown(screen.getByRole("button", { name: "Paragraph style" }));
    fireEvent.mouseDown(await screen.findByRole("menuitem", { name: "Title" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Second paragraph" }),
    ).toBeInTheDocument();
    expect(screen.getByText("First paragraph").tagName).toBe("P");
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith("First paragraph\n\n# Second paragraph"),
    );
  });
});
