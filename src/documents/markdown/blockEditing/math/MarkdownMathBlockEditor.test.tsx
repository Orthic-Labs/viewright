// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { MarkdownMathBlockEditor } from "./MarkdownMathBlockEditor";
import { BlockDraftProvider } from "../../../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../../../app/blockDrafts";
const editor = (core: MarkdownDocumentCore, source = SOURCE) => (
  <BlockDraftProvider registry={createBlockDraftRegistry()}>
    <MarkdownMathBlockEditor core={core} range={{ from: 0, to: source.length }} />
  </BlockDraftProvider>
);

afterEach(() => cleanup());

const SOURCE = "$x + y$";

describe("MarkdownMathBlockEditor", () => {
  it("commits once with Ctrl+Enter", async () => {
    const core = MarkdownDocumentCore.create({ documentId: "t", initialLogicalSource: SOURCE });
    const { container } = render(editor(core));
    const value = container.querySelector('[data-testid="md-math-value"]') as HTMLTextAreaElement;
    fireEvent.change(value, { target: { value: "x^3" } });
    fireEvent.keyDown(value, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(core.snapshot().logicalSource).toContain("$x^3$"));
  });

  it("returns an error for invalid math", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "hello",
    });
    const { container } = render(editor(core, "hello"));
    expect(container.querySelector('[data-testid="markdown-math-editor-invalid"]')).toBeTruthy();
  });
});
