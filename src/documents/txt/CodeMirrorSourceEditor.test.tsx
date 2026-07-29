// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { EditorSelection } from "@codemirror/state";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { formatHtmlSource, sourceDiagnostics, TextEditor } from "./TxtEditor";
import { visualSourceLineSelection } from "./sourceExtensions";

vi.mock("../../app/documentPrinting", () => ({ printDocumentContent: vi.fn() }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("CodeMirror source editor adapter", () => {
  it("backs Markdown source with a CodeMirror surface and a source gutter", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor
          text={"# Title\n\nBody"}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
          markdownToolbar
        />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).toBeInTheDocument();
    expect(container.querySelector(".cm-lineNumbers")).toBeInTheDocument();
    expect(container.querySelector(".cm-lineSelectGutter")).not.toBeInTheDocument();
  });

  it("soft-wraps Markdown source by default", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor
          text={
            "# Title\n\nA very long line that should wrap instead of forcing the source editor to keep a horizontal rail."
          }
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
          markdownToolbar
        />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-content")).toHaveClass("cm-lineWrapping");
    expect(container.querySelector(".cm-content")).toHaveStyle({ minWidth: "0 !important" });
    expect(container.querySelector(".cm-scroller")).toHaveStyle({ overflowX: "hidden !important" });
    const injectedCss = Array.from(document.querySelectorAll("style"))
      .map((style) => style.textContent ?? "")
      .join("\n");
    // Line-number gutter is content-sized (no fixed clamp width); the fold gutter is a tight fixed col.
    expect(injectedCss).not.toContain("clamp(1.5rem, 3vw, 1.95rem)");
    expect(injectedCss).toContain(".cm-lineNumbers");
  });

  // Plain txt no longer has an in-editor spell/wrap toolbar row — those toggles moved to the app's
  // View menu (DocActionBar). The editor still reflects the persisted spellcheck setting on its
  // source surface; the default-on + persisted-setting cases are covered in TxtEditor.test.tsx.
  it("reflects a disabled spellcheck setting on the plain-text source surface", () => {
    localStorage.setItem("vr.settings.v1", JSON.stringify({ spellcheck: false }));
    render(
      <SettingsProvider>
        <TextEditor
          text={"Plain text"}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("spellcheck", "false");
  });

  it("keeps a transparent TXT line-selection margin without drawing a gutter strip", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor
          text={"plain\ntext"}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
          language="plain"
        />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-lineNumbers")).not.toBeInTheDocument();
    expect(container.querySelector(".cm-lineSelectGutter")).toBeInTheDocument();
    expect(document.head.textContent).toMatch(
      /\.cm-gutters\s*\{[^}]*background-color: transparent;[^}]*border-right: 0px;/,
    );
  });

  it("selects the clicked wrapped visual line instead of its whole logical line", () => {
    const moveToLineBoundary = vi.fn(
      (_range: ReturnType<typeof EditorSelection.cursor>, forward: boolean) =>
        EditorSelection.cursor(forward ? 17 : 4),
    );

    expect(
      visualSourceLineSelection(
        { moveToLineBoundary } as unknown as Parameters<typeof visualSourceLineSelection>[0],
        10,
      ),
    ).toEqual({ anchor: 4, head: 17 });
    expect(moveToLineBoundary).toHaveBeenNthCalledWith(1, EditorSelection.cursor(10), false, true);
    expect(moveToLineBoundary).toHaveBeenNthCalledWith(2, EditorSelection.cursor(10), true, true);
  });

  it("uses the reversed cursor on numbered source gutters", () => {
    render(
      <SettingsProvider>
        <TextEditor
          text={"plain\ntext"}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
          language="markdown"
        />
      </SettingsProvider>,
    );

    const injectedCss = Array.from(document.querySelectorAll("style"))
      .map((style) => style.textContent ?? "")
      .join("\n");
    expect(injectedCss).toContain(".cm-lineNumbers");
    expect(injectedCss).toContain("data:image/svg+xml");
  });

  it("treats HTML source as a code surface with gutter affordances", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor
          text={"<!doctype html>\n<html>\n</html>"}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
          language="html"
        />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).toBeInTheDocument();
    expect(container.querySelector(".cm-foldGutter")).toBeInTheDocument();
  });

  it("formats compact HTML into an indented source document", () => {
    expect(formatHtmlSource("<main><section><h1>Hi</h1></section></main>")).toBe(
      "<main>\n  <section>\n    <h1>Hi</h1>\n  </section>\n</main>\n",
    );
  });

  it("reports useful HTML structure diagnostics", () => {
    const diagnostics = sourceDiagnostics("html", "<main><section></main>");

    expect(diagnostics.map((d) => d.message)).toContain(
      "Closing </main> does not match <section>.",
    );
    expect(diagnostics.some((d) => d.severity === "warning")).toBe(true);
  });

  it("renders source-specific controls for code documents but not plain TXT", () => {
    const { rerender } = render(
      <SettingsProvider>
        <TextEditor
          text={"<!doctype html>\n<html></html>"}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
          language="html"
        />
      </SettingsProvider>,
    );

    expect(screen.getByTitle("Format source")).toBeInTheDocument();
    expect(screen.getByTitle("Fold all")).toBeInTheDocument();
    expect(screen.getByTitle("Go to line")).toBeInTheDocument();
    expect(screen.getByTitle("Show invisible characters")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Fold all"));
    expect(screen.getByTitle("Unfold all")).toBeInTheDocument();

    rerender(
      <SettingsProvider>
        <TextEditor
          text={"plain\ntext"}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
          language="plain"
        />
      </SettingsProvider>,
    );

    expect(screen.queryByTitle("Format source")).not.toBeInTheDocument();
  });

  it("formats the current HTML source through the source toolbar", () => {
    const onChange = vi.fn();
    render(
      <SettingsProvider>
        <TextEditor
          text={"<main><section><h1>Hi</h1></section></main>"}
          onChange={onChange}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
          language="html"
        />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByTitle("Format source"));

    expect(onChange).toHaveBeenCalledWith(
      "<main>\n  <section>\n    <h1>Hi</h1>\n  </section>\n</main>\n",
    );
  });
});
