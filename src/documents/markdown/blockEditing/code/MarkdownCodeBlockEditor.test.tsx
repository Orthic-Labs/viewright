// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { MarkdownCodeBlockEditor } from "./MarkdownCodeBlockEditor";

afterEach(() => cleanup());

const SOURCE = "```ts\nconst x = 1;\n```\n";

describe("MarkdownCodeBlockEditor", () => {
  it("renders language + content fields", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(
      <MarkdownCodeBlockEditor core={core} range={{ from: 0, to: SOURCE.length }} />,
    );
    const editor = container.querySelector('[data-testid="markdown-code-editor"]');
    expect(editor).toBeTruthy();
  });

  it("updates the language", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(
      <MarkdownCodeBlockEditor core={core} range={{ from: 0, to: SOURCE.length }} />,
    );
    const langInput = container.querySelector(
      '[data-testid="md-code-language"]',
    ) as HTMLInputElement;
    fireEvent.change(langInput, { target: { value: "rust" } });
    expect(core.snapshot().logicalSource.startsWith("```rust")).toBe(true);
  });

  it("updates the content", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(
      <MarkdownCodeBlockEditor core={core} range={{ from: 0, to: SOURCE.length }} />,
    );
    const content = container.querySelector(
      '[data-testid="md-code-content"]',
    ) as HTMLTextAreaElement;
    fireEvent.change(content, { target: { value: "let y = 2;" } });
    expect(core.snapshot().logicalSource).toContain("let y = 2;");
  });

  it("returns an error message for invalid input", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "paragraph",
    });
    const { container } = render(
      <MarkdownCodeBlockEditor core={core} range={{ from: 0, to: 9 }} />,
    );
    expect(container.querySelector('[data-testid="markdown-code-editor-invalid"]')).toBeTruthy();
  });
});
