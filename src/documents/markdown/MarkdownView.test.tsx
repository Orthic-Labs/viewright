// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownView } from "./MarkdownView";

afterEach(() => {
  window.getSelection()?.removeAllRanges();
});

describe("MarkdownView keyboard selection", () => {
  it("scopes Ctrl+A in rendered preview to the reading article", () => {
    render(
      <>
        <div>File Edit View</div>
        <MarkdownView source={"# Document title\n\nDocument body"} registerSearchProvider={vi.fn()} />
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
    render(
      <>
        <input aria-label="Find" defaultValue="needle" />
        <MarkdownView source={"# Document title\n\nDocument body"} registerSearchProvider={vi.fn()} />
      </>,
    );

    const input = screen.getByLabelText("Find");
    input.focus();
    fireEvent.keyDown(input, { key: "a", ctrlKey: true });

    expect(window.getSelection()?.toString() ?? "").toBe("");
  });
});
