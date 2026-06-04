// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { formatHtmlSource, sourceDiagnostics, TextEditor } from "./TxtEditor";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("CodeMirror source editor adapter", () => {
  it("backs Markdown source with a CodeMirror surface and a source gutter", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor text={"# Title\n\nBody"} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} markdownToolbar />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).toBeInTheDocument();
  });

  it("soft-wraps Markdown source by default", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor text={"# Title\n\nA very long line that should wrap instead of forcing the source editor to keep a horizontal rail."} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} markdownToolbar />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-content")).toHaveClass("cm-lineWrapping");
    expect(container.querySelector(".cm-content")).toHaveStyle({ minWidth: "0 !important" });
    expect(container.querySelector(".cm-scroller")).toHaveStyle({ overflowX: "hidden !important" });
    const injectedCss = Array.from(document.querySelectorAll("style"))
      .map((style) => style.textContent ?? "")
      .join("\n");
    // Line-number gutter is content-sized (no fixed width); the fold gutter keeps its tight clamp.
    expect(injectedCss).not.toContain("clamp(1.5rem, 3vw, 1.95rem)");
    expect(injectedCss).toContain("clamp(0.38rem, 1vw, 0.55rem)");
  });

  it("toggles spellcheck from the source toolbar", () => {
    render(
      <SettingsProvider>
        <TextEditor text={"Plain text"} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} />
      </SettingsProvider>,
    );

    expect(screen.getByLabelText("Source editor")).toHaveAttribute("spellcheck", "true");

    fireEvent.click(screen.getByRole("button", { name: "Disable spell check" }));

    expect(screen.getByLabelText("Source editor")).toHaveAttribute("spellcheck", "false");
    expect(JSON.parse(localStorage.getItem("vr.settings.v1") ?? "{}").spellcheck).toBe(false);
  });

  it("keeps plain TXT clean without a source gutter", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor text={"plain\ntext"} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} language="plain" />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).not.toBeInTheDocument();
  });

  it("treats HTML source as a code surface with gutter affordances", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor text={"<!doctype html>\n<html>\n</html>"} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} language="html" />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).toBeInTheDocument();
    expect(container.querySelector(".cm-foldGutter")).toBeInTheDocument();
  });

  it("formats compact HTML into an indented source document", () => {
    expect(formatHtmlSource("<main><section><h1>Hi</h1></section></main>")).toBe("<main>\n  <section>\n    <h1>Hi</h1>\n  </section>\n</main>\n");
  });

  it("reports useful HTML structure diagnostics", () => {
    const diagnostics = sourceDiagnostics("html", "<main><section></main>");

    expect(diagnostics.map((d) => d.message)).toContain("Closing </main> does not match <section>.");
    expect(diagnostics.some((d) => d.severity === "warning")).toBe(true);
  });

  it("renders source-specific controls for code documents but not plain TXT", () => {
    const { rerender } = render(
      <SettingsProvider>
        <TextEditor text={"<!doctype html>\n<html></html>"} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} language="html" />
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
        <TextEditor text={"plain\ntext"} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} language="plain" />
      </SettingsProvider>,
    );

    expect(screen.queryByTitle("Format source")).not.toBeInTheDocument();
  });

  it("formats the current HTML source through the source toolbar", () => {
    const onChange = vi.fn();
    render(
      <SettingsProvider>
        <TextEditor text={"<main><section><h1>Hi</h1></section></main>"} onChange={onChange} onSave={vi.fn()} registerSearchProvider={vi.fn()} language="html" />
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByTitle("Format source"));

    expect(onChange).toHaveBeenCalledWith("<main>\n  <section>\n    <h1>Hi</h1>\n  </section>\n</main>\n");
  });
});
