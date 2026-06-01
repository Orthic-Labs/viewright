// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { TextEditor } from "./TxtEditor";
import { safeExecCommand, ViewRightTextEditor } from "./ViewRightTextEditor";

afterEach(() => {
  cleanup();
  localStorage.clear();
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
  it("renders a document-style CodeMirror source layer without a gutter for plain TXT", () => {
    const { container } = renderTextEditor({ language: "plain" });

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("contenteditable", "true");
  });

  it("uses the reading font variable for plain TXT but keeps Markdown source mono", () => {
    const plain = renderTextEditor({ language: "plain" });
    expect(plain.container.querySelector(".cm-scroller")).toHaveStyle({ fontFamily: "var(--doc-font)" });
    plain.unmount();

    const source = renderTextEditor({ markdownToolbar: true });
    expect(source.container.querySelector(".cm-scroller")).toHaveStyle({ fontFamily: "var(--font-mono)" });
  });

  it("renders a subtle source gutter for Markdown source", () => {
    const { container } = renderTextEditor({ markdownToolbar: true });

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).toBeInTheDocument();
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("contenteditable", "true");
  });

  it("does not recreate the EditorView when callback props change identity", () => {
    const firstRegister = vi.fn();
    const secondRegister = vi.fn();
    const { container, rerender } = render(
      <SettingsProvider>
        <TextEditor text="alpha" onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={firstRegister} />
      </SettingsProvider>,
    );
    const editor = container.querySelector(".cm-editor");
    expect(editor).toBeInTheDocument();

    rerender(
      <SettingsProvider>
        <TextEditor text="alpha" onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={secondRegister} />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBe(editor);
    expect(firstRegister).toHaveBeenCalledWith(null);
    expect(secondRegister).toHaveBeenCalledWith(expect.objectContaining({ kind: "source" }));
  });

  it("reconfigures read-only mode without recreating the EditorView", () => {
    const { container, rerender } = render(
      <SettingsProvider>
        <TextEditor text="alpha" onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} />
      </SettingsProvider>,
    );
    const editor = container.querySelector(".cm-editor");
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("contenteditable", "true");

    rerender(
      <SettingsProvider>
        <TextEditor text="alpha" readOnly onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBe(editor);
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("contenteditable", "false");
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("spellcheck", "false");
  });
});

describe("ViewRightTextEditor spellcheck", () => {
  it("enables platform spellcheck by default on the TXT rich editor", () => {
    render(
      <SettingsProvider>
        <ViewRightTextEditor text="alpha" onChange={() => {}} onSave={() => {}} registerSearchProvider={() => {}} />
      </SettingsProvider>,
    );

    expect(screen.getByRole("textbox")).toHaveAttribute("spellcheck", "true");
  });

  it("does not throw when rich editing commands are unavailable", () => {
    const original = document.execCommand;
    Object.defineProperty(document, "execCommand", { configurable: true, value: undefined });

    expect(() => safeExecCommand("bold")).not.toThrow();
    expect(safeExecCommand("bold")).toBe(false);

    Object.defineProperty(document, "execCommand", { configurable: true, value: original });
  });
});
