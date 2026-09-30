// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { TextEditor } from "./TxtEditor";

const printDocumentContent = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../../app/documentPrinting", () => ({ printDocumentContent }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  printDocumentContent.mockClear();
});

function renderTextEditor(overrides: Partial<Parameters<typeof TextEditor>[0]> = {}) {
  const props: Parameters<typeof TextEditor>[0] = {
    text: "alpha\nbeta",
    onChange: vi.fn(),
    onSave: vi.fn(),
    registerSearchProvider: vi.fn(),
    ...overrides,
  };
  const view = render(
    <SettingsProvider>
      <TextEditor {...props} />
    </SettingsProvider>,
  );
  return { props, ...view };
}

describe("TextEditor spellcheck", () => {
  it("routes shared undo and redo only to the active mounted editor", async () => {
    let activeView: EditorView | null = null;
    let inactiveView: EditorView | null = null;
    renderTextEditor({
      active: true,
      onEditorReady: (view) => {
        activeView = view;
      },
    });
    renderTextEditor({
      active: false,
      onEditorReady: (view) => {
        inactiveView = view;
      },
    });
    await waitFor(() => expect(activeView && inactiveView).toBeTruthy());
    act(() => {
      activeView!.dispatch({ changes: { from: 0, insert: "active " } });
      inactiveView!.dispatch({ changes: { from: 0, insert: "hidden " } });
      window.dispatchEvent(new Event("viewright:undo"));
    });
    expect(activeView!.state.doc.toString()).toBe("alpha\nbeta");
    expect(inactiveView!.state.doc.toString()).toBe("hidden alpha\nbeta");
    act(() => window.dispatchEvent(new Event("viewright:redo")));
    expect(activeView!.state.doc.toString()).toBe("active alpha\nbeta");
    expect(inactiveView!.state.doc.toString()).toBe("hidden alpha\nbeta");
  });

  it("enables platform spellcheck by default on the CodeMirror source surface", () => {
    renderTextEditor();

    expect(screen.getByLabelText("Source editor")).toHaveAttribute("spellcheck", "true");
  });

  it("respects the persisted spellcheck setting", () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ spellcheck: false }));
    renderTextEditor();

    expect(screen.getByLabelText("Source editor")).toHaveAttribute("spellcheck", "false");
  });
});

describe("TextEditor CodeMirror source surface", () => {
  it("prints full TXT state through a document-only snapshot", async () => {
    renderTextEditor({ language: "plain", active: true, text: "alpha\n<beta>" });

    const event = new Event("viewright:print", { cancelable: true });
    expect(window.dispatchEvent(event)).toBe(false);
    await waitFor(() =>
      expect(printDocumentContent).toHaveBeenCalledWith({
        kind: "plain-text",
        text: "alpha\n<beta>",
      }),
    );
  });

  it("renders a clickable TXT margin without a visible full-height gutter strip", () => {
    const { container } = renderTextEditor({ language: "plain" });

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-lineNumbers")).not.toBeInTheDocument();
    expect(container.querySelector(".cm-lineSelectGutter")).toBeInTheDocument();
    expect(document.head.textContent).toMatch(
      /\.cm-gutters\s*\{[^}]*background-color: transparent;[^}]*border-right: 0px;/,
    );
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("contenteditable", "true");
  });

  it("does not draw a focused inset border around the text surface", () => {
    renderTextEditor({ language: "plain" });

    expect(document.head.textContent).not.toContain("inset 0 0 0 2px");
  });

  it("uses the reading font variable for plain TXT but keeps Markdown source mono", () => {
    const plain = renderTextEditor({ language: "plain" });
    expect(plain.container.querySelector(".cm-scroller")).toHaveStyle({
      fontFamily: "var(--doc-font)",
    });
    plain.unmount();

    const source = renderTextEditor({ markdownToolbar: true });
    expect(source.container.querySelector(".cm-scroller")).toHaveStyle({
      fontFamily: "var(--font-mono)",
    });
  });

  it("renders a subtle source gutter for Markdown source", () => {
    const { container } = renderTextEditor({ markdownToolbar: true });

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).toBeInTheDocument();
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("contenteditable", "true");
  });

  it("keeps Markdown source on the app theme surface instead of a hard-coded dark editor skin", () => {
    const { container } = renderTextEditor({ markdownToolbar: true });

    expect(container.querySelector(".cm-editor")).not.toHaveStyle({ backgroundColor: "#1e1e1e" });
    expect(container.querySelector(".cm-gutters")).toHaveStyle({
      backgroundColor: "color-mix(in srgb, var(--panel) 72%, var(--ink) 28%)",
    });
  });

  it("does not recreate the EditorView when callback props change identity", () => {
    const firstRegister = vi.fn();
    const secondRegister = vi.fn();
    const { container, rerender } = render(
      <SettingsProvider>
        <TextEditor
          text="alpha"
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={firstRegister}
        />
      </SettingsProvider>,
    );
    const editor = container.querySelector(".cm-editor");
    expect(editor).toBeInTheDocument();

    rerender(
      <SettingsProvider>
        <TextEditor
          text="alpha"
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={secondRegister}
        />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBe(editor);
    expect(firstRegister).toHaveBeenCalledWith(null);
    expect(secondRegister).toHaveBeenCalledWith(expect.objectContaining({ kind: "source" }));
  });

  it("restores selection and scroll through an app-owned source state after cold remount", async () => {
    const sourceStates: Record<string, import("./sourceEditorTypes").SourceEditorViewState> = {};
    const path = "/test/dirty.txt";
    const mount = () =>
      renderTextEditor({
        text: Array.from({ length: 80 }, (_, index) => `line ${index}`).join("\n"),
        initialViewState: sourceStates[path] ?? null,
        onViewStateChange: (state) => {
          sourceStates[path] = state;
        },
      });

    const first = mount();
    const firstView = EditorView.findFromDOM(first.container.querySelector(".cm-editor")!);
    expect(firstView).not.toBeNull();
    act(() => {
      firstView?.dispatch({ selection: { anchor: 14, head: 21 } });
      firstView!.scrollDOM.scrollTop = 73;
      firstView!.scrollDOM.scrollLeft = 9;
    });
    first.unmount();

    expect(sourceStates[path]).toMatchObject({
      anchor: 14,
      head: 21,
      scrollTop: 73,
      scrollLeft: 9,
    });

    const second = mount();
    const secondView = EditorView.findFromDOM(second.container.querySelector(".cm-editor")!);
    expect(secondView?.state.selection.main).toMatchObject({ anchor: 14, head: 21 });
    await waitFor(() => {
      expect(secondView?.scrollDOM.scrollTop).toBe(73);
      expect(secondView?.scrollDOM.scrollLeft).toBe(9);
    });
  });

  it("reconfigures read-only mode without recreating the EditorView", () => {
    const { container, rerender } = render(
      <SettingsProvider>
        <TextEditor
          text="alpha"
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    const editor = container.querySelector(".cm-editor");
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("contenteditable", "true");

    rerender(
      <SettingsProvider>
        <TextEditor
          text="alpha"
          readOnly
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBe(editor);
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("contenteditable", "false");
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("spellcheck", "false");
  });
});
