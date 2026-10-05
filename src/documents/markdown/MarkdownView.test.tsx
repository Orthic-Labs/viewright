// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { MarkdownView } from "./MarkdownView";

const renderView = (element: ReactElement) =>
  render(<SettingsProvider>{element}</SettingsProvider>);

afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  delete (document as Document & { caretRangeFromPoint?: unknown }).caretRangeFromPoint;
});

describe("MarkdownView keyboard selection", () => {
  it("scopes Ctrl+A in rendered preview to the reading article", () => {
    renderView(
      <>
        <div>File Edit View</div>
        <MarkdownView
          source={"# Document title\n\nDocument body"}
          registerSearchProvider={vi.fn()}
        />
        <div>1,201 words</div>
      </>,
    );

    fireEvent.keyDown(window, { key: "a", ctrlKey: true });

    const selected = window.getSelection()?.toString() ?? "";
    expect(selected).toContain("Document title");
    expect(selected).toContain("Document body");
    expect(selected).not.toContain("File Edit View");
    expect(selected).not.toContain("1,201 words");
  });

  it("leaves focused inputs with their native Ctrl+A behavior", () => {
    renderView(
      <>
        <input aria-label="Find" defaultValue="needle" />
        <MarkdownView
          source={"# Document title\n\nDocument body"}
          registerSearchProvider={vi.fn()}
        />
      </>,
    );

    const input = screen.getByLabelText("Find");
    input.focus();
    fireEvent.keyDown(input, { key: "a", ctrlKey: true });

    expect(window.getSelection()?.toString() ?? "").toBe("");
  });

  it("centres the prose measure and contains horizontal overflow", () => {
    renderView(
      <MarkdownView
        source={"| one | two |\n| --- | --- |\n| alpha | beta |"}
        registerSearchProvider={vi.fn()}
      />,
    );

    const article = screen.getByRole("article");
    // The centred measure now lives in .vr-reading-measure (Settings.readingWidthPx →
    // --doc-measure) instead of a hard max-w utility.
    expect(article.className).toContain("vr-reading-measure");
    expect(article.className).toContain("box-border");
    expect(article.closest(".overflow-x-hidden")).toBeTruthy();
    expect(document.querySelector(".overflow-x-auto table")).toBeTruthy();
  });

  it("scrolls the document pane back to top", () => {
    const scrollTo = vi.fn();
    renderView(
      <div data-document-scroll>
        <MarkdownView source="# Alpha" registerSearchProvider={vi.fn()} />
      </div>,
    );
    const scroller = screen.getByRole("article").closest("[data-document-scroll]") as HTMLElement;
    Object.defineProperty(scroller, "scrollTo", { value: scrollTo });

    fireEvent.click(screen.getByRole("button", { name: "Back to top" }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("reports visible lines from the outer document scroll owner", async () => {
    const onPreviewLineChange = vi.fn();
    renderView(
      <div data-document-scroll>
        <MarkdownView
          source={"# Alpha\n\nParagraph body"}
          registerSearchProvider={vi.fn()}
          onPreviewLineChange={onPreviewLineChange}
        />
      </div>,
    );
    const scroller = screen.getByRole("article").closest("[data-document-scroll]") as HTMLElement;
    Object.defineProperty(scroller, "getBoundingClientRect", { value: () => ({ top: 0 }) });
    for (const [index, block] of [
      ...document.querySelectorAll<HTMLElement>("[data-md-line]"),
    ].entries()) {
      Object.defineProperty(block, "getBoundingClientRect", {
        value: () => ({ top: index * 40, bottom: index * 40 + 24 }),
      });
    }
    fireEvent.scroll(scroller);
    await waitFor(() => expect(onPreviewLineChange).toHaveBeenCalled());
  });

  it("renders [toc] from document headings", () => {
    renderView(
      <MarkdownView source={"[toc]\n\n# Alpha\n\n## Beta"} registerSearchProvider={vi.fn()} />,
    );

    expect(screen.getByText("Table of contents")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Alpha" })[0]).toHaveAttribute("href", "#alpha");
    expect(screen.getAllByRole("link", { name: "Beta" })[0]).toHaveAttribute("href", "#beta");
  });

  it("reports the clicked rendered block's source line", () => {
    const onSourceJump = vi.fn();
    renderView(
      <MarkdownView
        source={"# Alpha\n\nParagraph body"}
        registerSearchProvider={vi.fn()}
        onSourceJump={onSourceJump}
      />,
    );

    fireEvent.click(screen.getByText("Paragraph body"));

    expect(onSourceJump).toHaveBeenCalledWith(3);
  });

  it("selects only the clicked rendered visual line from its far-left edge", () => {
    renderView(
      <MarkdownView
        source={"# Alpha\n\nFirst visual line second visual line\n\nNext paragraph"}
        registerSearchProvider={vi.fn()}
      />,
    );
    const renderedLine = screen.getByText("First visual line second visual line");
    const block = renderedLine.closest("[data-md-line]") as HTMLElement;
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
    const text = renderedLine.firstChild as Text;
    Object.defineProperty(document, "caretRangeFromPoint", {
      configurable: true,
      value: (x: number) => {
        const range = document.createRange();
        range.setStart(text, x < 220 ? 0 : 17);
        return range;
      },
    });

    fireEvent.mouseDown(block, { button: 0, clientX: 45, clientY: 8 });

    expect(window.getSelection()?.toString()).toBe("First visual line");
  });
});
