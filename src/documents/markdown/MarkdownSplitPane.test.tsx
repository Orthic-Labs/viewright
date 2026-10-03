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
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchProvider } from "../types";
import { scrollPosIntoView } from "../txt/cmScroll";
import { SettingsProvider } from "../../settings/settings";
import { MarkdownCoreProvider, useMarkdownCoreContext } from "./MarkdownCoreProvider";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import type { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";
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

  it("bubbles table context from the hybrid editor into the top toolbar's contextual controls (VR-MD-3)", async () => {
    // Full-stack wiring check for MarkdownEditor's onTableContextChange -> MarkdownSplitPane's
    // tableContext state -> MarkdownWorkspacePanel's tableContext prop. The command dispatch and
    // disabled-state details are covered at the unit level in MarkdownTableControls.test.tsx and
    // MarkdownWorkspacePanel.test.tsx; this only proves the three pieces are actually connected.
    const source = "| Name | Value |\n| --- | --- |\n| Alpha | 42 |\n";
    const view = render(
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <MarkdownCoreProvider documentId="/tmp/table.md" initialText={source} onChange={vi.fn()}>
            <MarkdownSplitPane
              text={source}
              documentPath="/tmp/table.md"
              showSource={false}
              active
              onChange={vi.fn()}
              onSave={vi.fn()}
              registerSearchProvider={vi.fn()}
            />
          </MarkdownCoreProvider>
        </BlockDraftProvider>
      </SettingsProvider>,
    );
    await screen.findByRole("table");
    const toolbar = screen.getByRole("toolbar", { name: "Markdown format tools" });
    // A table-only document places the default ProseMirror selection inside the table itself,
    // so the contextual group renders without any further interaction.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Row" })).toBeInTheDocument());
    expect(within(toolbar).getByRole("button", { name: "Row" })).toBeInTheDocument();
    expect(within(toolbar).getByRole("button", { name: "Column" })).toBeInTheDocument();
    expect(screen.getByText(/Table 2×2/)).toBeInTheDocument();
    expect(screen.queryByRole("toolbar", { name: "Table controls" })).not.toBeInTheDocument();
    view.unmount();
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

    await waitFor(() =>
      expect(container.querySelector(".vr-pm-markdown-doc h1")?.textContent).toBe("After"),
    );
    expect(onChange).toHaveBeenCalledWith("# After");
    expect(screen.queryByRole("textbox", { name: "Markdown Hybrid editor" })).toBeNull();
    expect(container.querySelector('[aria-label="Markdown Hybrid editor"]')).toBeInTheDocument();
  }, 10_000);

  it("shares source fallback edits & undo with the live editor core", async () => {
    const onChange = vi.fn();
    let core: MarkdownDocumentCore | null = null;
    const CoreProbe = () => {
      core = useMarkdownCoreContext();
      return null;
    };
    const ui = (showSource: boolean) => (
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <MarkdownCoreProvider
            documentId="/notes/core.md"
            initialText={"# Before\r\n"}
            onChange={onChange}
          >
            <CoreProbe />
            <MarkdownSplitPane
              text={"# Before\r\n"}
              showSource={showSource}
              active
              onChange={onChange}
              onSave={vi.fn()}
              registerSearchProvider={vi.fn()}
            />
          </MarkdownCoreProvider>
        </BlockDraftProvider>
      </SettingsProvider>
    );
    const { container, rerender } = render(ui(true));
    const hybridHeading = () => container.querySelector(".vr-pm-markdown-doc h1")?.textContent;
    const liveCore = () => {
      if (!core) throw new Error("core missing");
      return core as MarkdownDocumentCore;
    };

    expect(liveCore().snapshot().lineEndings).toEqual(["\r\n"]);
    expect(screen.queryByRole("toolbar", { name: "Markdown tools" })).not.toBeInTheDocument();

    await waitFor(() => expect(container.querySelector(".cm-editor")).toBeInTheDocument(), {
      timeout: 8000,
    });
    const editor = EditorView.findFromDOM(container.querySelector(".cm-editor")!);
    act(() => {
      editor?.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: "# After\n" } });
    });

    expect(liveCore().snapshot().logicalSource).toBe("# After\n");
    expect(onChange.mock.calls).toEqual([["# After\r\n"]]);
    // The hybrid surface is hidden behind the drawer: it is not re-projected per Source edit.
    expect(hybridHeading()).toBe("Before");

    act(() => {
      window.dispatchEvent(new Event("viewright:undo"));
    });
    expect(liveCore().snapshot().logicalSource).toBe("# Before\n");
    expect(onChange).toHaveBeenLastCalledWith("# Before\r\n");
    act(() => {
      window.dispatchEvent(new Event("viewright:redo"));
    });
    expect(liveCore().snapshot().logicalSource).toBe("# After\n");
    expect(onChange).toHaveBeenLastCalledWith("# After\r\n");

    // Closing the drawer reveals the hybrid surface, which catches up with the core once.
    rerender(ui(false));
    expect(hybridHeading()).toBe("After");

    // While visible, core history transitions project live.
    act(() => {
      window.dispatchEvent(new Event("viewright:undo"));
    });
    await waitFor(() => expect(hybridHeading()).toBe("Before"));
    expect(onChange).toHaveBeenLastCalledWith("# Before\r\n");
  }, 10_000);

  it("refreshes the rendered Markdown when the live source store publishes", async () => {
    let liveText = "# Before";
    const listeners = new Set<() => void>();
    const subscribeEdits = (_path: string, callback: () => void) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    };

    const { container } = render(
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

    await waitFor(() =>
      expect(container.querySelector(".vr-pm-markdown-doc h1")?.textContent).toBe("Before"),
    );
    act(() => {
      liveText = "# After";
      for (const listener of listeners) listener();
    });

    await waitFor(() =>
      expect(container.querySelector(".vr-pm-markdown-doc h1")?.textContent).toBe("After"),
    );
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
    expect(
      await screen.findByRole("textbox", { name: "Markdown Hybrid editor" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Title" })).toBeInTheDocument();
    expect(container.querySelector("article")).not.toBeInTheDocument();
    expect(container.querySelector(".cm-editor")).not.toBeInTheDocument();
    await waitFor(() => expect(calls.filter(Boolean).at(-1)?.kind).toBe("markdown-preview"));
  });

  it("opens full-window source while the live editor stays mounted and hands find to source", async () => {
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
    expect(screen.queryByRole("textbox", { name: "Markdown Hybrid editor" })).toBeNull();
    const liveEditor = container.querySelector('[aria-label="Markdown Hybrid editor"]');
    expect(liveEditor).toBeInTheDocument();
    expect(liveEditor?.closest("section")).toHaveClass("hidden");
    expect(screen.queryByRole("separator", { name: "Resize markdown source drawer" })).toBeNull();
  });

  it("uses full-window Markdown source with no split or fullscreen control", async () => {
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

    await waitFor(() => expect(container.querySelector(".cm-editor")).toBeInTheDocument(), {
      timeout: 8000,
    });
    expect(screen.queryByRole("textbox", { name: "Markdown Hybrid editor" })).toBeNull();
    expect(screen.queryByRole("separator", { name: "Resize markdown source drawer" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Expand markdown source" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Restore markdown split" })).toBeNull();
    const fullscreenSource = container.querySelector("section.flex-1");
    expect(fullscreenSource).toHaveClass("-ml-px");
    expect(fullscreenSource).not.toHaveClass("border-l");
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

  it("keeps the live editor mounted across a source fallback toggle (no remount)", async () => {
    const ui = (showSource: boolean) => (
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <MarkdownCoreProvider
            documentId="/notes/toggle.md"
            initialText="# Title"
            onChange={vi.fn()}
          >
            <MarkdownSplitPane
              text="# Title"
              documentPath="/notes/toggle.md"
              showSource={showSource}
              active
              onChange={vi.fn()}
              onSave={vi.fn()}
              registerSearchProvider={vi.fn()}
            />
          </MarkdownCoreProvider>
        </BlockDraftProvider>
      </SettingsProvider>
    );
    const { container, rerender } = render(ui(false));
    const editorBefore = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    expect(screen.getByRole("toolbar", { name: "Markdown tools" })).toBeInTheDocument();

    rerender(ui(true));
    expect(screen.queryByRole("toolbar", { name: "Markdown tools" })).not.toBeInTheDocument();
    // Same DOM node — the ProseMirror view survived the toggle instead of being rebuilt.
    expect(screen.queryByRole("textbox", { name: "Markdown Hybrid editor" })).toBeNull();
    expect(container.querySelector('[aria-label="Markdown Hybrid editor"]')).toBe(editorBefore);

    rerender(ui(false));
    expect(screen.getByRole("toolbar", { name: "Markdown tools" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Markdown Hybrid editor" })).toBe(editorBefore);
  });

  it("turns a rendered paragraph into H1 instead of inserting a visible #", async () => {
    const onChange = vi.fn();
    render(
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <MarkdownCoreProvider
            documentId="/tmp/heading.md"
            initialText="Plain title"
            onChange={onChange}
          >
            <MarkdownSplitPane
              text="Plain title"
              documentPath="/tmp/heading.md"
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

    await screen.findByText("Plain title");
    // H1 is "Title" in the paragraph-style menu.
    fireEvent.mouseDown(screen.getByRole("button", { name: "Paragraph style" }));
    fireEvent.mouseDown(await screen.findByRole("menuitem", { name: "Title" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Plain title" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("# Plain title")).toBeNull();
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("# Plain title"));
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

  it("keeps ordinary fenced code on the native surface when double-clicked", async () => {
    const onChangeView = vi.fn();
    render(
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <MarkdownCoreProvider
            documentId="/tmp/protected.md"
            initialText={"Intro\n\n```text\nprotected block\n```\n"}
            onChange={vi.fn()}
          >
            <MarkdownSplitPane
              text={"Intro\n\n```text\nprotected block\n```\n"}
              showSource={false}
              onChange={vi.fn()}
              onSave={vi.fn()}
              registerSearchProvider={vi.fn()}
              onChangeView={onChangeView}
            />
          </MarkdownCoreProvider>
        </BlockDraftProvider>
      </SettingsProvider>,
    );

    fireEvent.doubleClick(await screen.findByText("protected block"));

    // Contract 14 CE-3: ordinary fenced code is a native editable PM node —
    // no protected code editor opens and the view does not change.
    expect(screen.queryByTestId("markdown-code-editor")).not.toBeInTheDocument();
    expect(onChangeView).not.toHaveBeenCalled();
  });
});
