// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { MarkdownMermaidEditor } from "./MarkdownMermaidEditor";
import { BlockDraftProvider } from "../../../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../../../app/blockDrafts";
const editor = (core: MarkdownDocumentCore, source = SOURCE) => (
  <BlockDraftProvider registry={createBlockDraftRegistry()}>
    <MarkdownMermaidEditor core={core} range={{ from: 0, to: source.length }} />
  </BlockDraftProvider>
);

afterEach(() => cleanup());

const SOURCE = "```mermaid\ngraph TD; A --> B;\n```\n";

describe("MarkdownMermaidEditor", () => {
  it("renders the mermaid editor", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(editor(core));
    expect(container.querySelector('[data-testid="markdown-mermaid-editor"]')).toBeTruthy();
  });

  it("updates the diagram content only on Done", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(editor(core));
    const content = container.querySelector(
      '[data-testid="md-mermaid-content"]',
    ) as HTMLTextAreaElement;
    fireEvent.change(content, {
      target: { value: "graph LR; B --> C;" },
    });
    expect(core.snapshot().logicalSource).not.toContain("graph LR; B --> C;");
    fireEvent.click(container.querySelector('[data-testid="md-mermaid-done"]')!);
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("graph LR; B --> C;"));
  });

  it("commits once with Ctrl+Enter", async () => {
    const core = MarkdownDocumentCore.create({ documentId: "t", initialLogicalSource: SOURCE });
    const { container } = render(editor(core));
    const content = container.querySelector(
      '[data-testid="md-mermaid-content"]',
    ) as HTMLTextAreaElement;
    fireEvent.change(content, { target: { value: "graph LR; C --> D;" } });
    fireEvent.keyDown(content, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("graph LR; C --> D;"));
  });

  it("returns an error for non-mermaid input", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "paragraph",
    });
    const { container } = render(editor(core, "paragraph"));
    expect(container.querySelector('[data-testid="markdown-mermaid-editor-invalid"]')).toBeTruthy();
  });
});
