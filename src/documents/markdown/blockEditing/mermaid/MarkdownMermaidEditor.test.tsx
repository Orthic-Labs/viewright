// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { MarkdownMermaidEditor } from "./MarkdownMermaidEditor";

afterEach(() => cleanup());

const SOURCE = "```mermaid\ngraph TD; A --> B;\n```\n";

describe("MarkdownMermaidEditor", () => {
  it("renders the mermaid editor", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(
      <MarkdownMermaidEditor core={core} range={{ from: 0, to: SOURCE.length }} />,
    );
    expect(container.querySelector('[data-testid="markdown-mermaid-editor"]')).toBeTruthy();
  });

  it("updates the diagram content", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(
      <MarkdownMermaidEditor core={core} range={{ from: 0, to: SOURCE.length }} />,
    );
    const content = container.querySelector(
      '[data-testid="md-mermaid-content"]',
    ) as HTMLTextAreaElement;
    fireEvent.change(content, {
      target: { value: "graph LR; B --> C;" },
    });
    expect(core.snapshot().logicalSource).toContain("graph LR; B --> C;");
  });

  it("returns an error for non-mermaid input", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "paragraph",
    });
    const { container } = render(<MarkdownMermaidEditor core={core} range={{ from: 0, to: 9 }} />);
    expect(container.querySelector('[data-testid="markdown-mermaid-editor-invalid"]')).toBeTruthy();
  });
});
