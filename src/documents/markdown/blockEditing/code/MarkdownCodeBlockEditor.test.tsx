// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import { MarkdownCodeBlockEditor } from "./MarkdownCodeBlockEditor";
import { BlockDraftProvider } from "../../../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../../../app/blockDrafts";

const editor = (core: MarkdownDocumentCore, source = SOURCE) => (
  <BlockDraftProvider registry={createBlockDraftRegistry()}>
    <MarkdownCodeBlockEditor core={core} range={{ from: 0, to: source.length }} />
  </BlockDraftProvider>
);

afterEach(() => cleanup());

const SOURCE = "```ts\nconst x = 1;\n```\n";

describe("MarkdownCodeBlockEditor", () => {
  it("renders language + content fields", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(editor(core));
    const editorElement = container.querySelector('[data-testid="markdown-code-editor"]');
    expect(editorElement).toBeTruthy();
  });

  it("updates the language only on Done", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(editor(core));
    const langInput = container.querySelector(
      '[data-testid="md-code-language"]',
    ) as HTMLInputElement;
    fireEvent.change(langInput, { target: { value: "rust" } });
    expect(core.snapshot().logicalSource.startsWith("```ts")).toBe(true);
    fireEvent.click(container.querySelector('[data-testid="md-code-done"]')!);
    await waitFor(() => expect(core.snapshot().logicalSource.startsWith("```rust")).toBe(true));
  });

  it("updates the content", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(editor(core));
    const content = container.querySelector(
      '[data-testid="md-code-content"]',
    ) as HTMLTextAreaElement;
    fireEvent.change(content, { target: { value: "let y = 2;" } });
    expect(core.snapshot().logicalSource).not.toContain("let y = 2;");
    fireEvent.click(container.querySelector('[data-testid="md-code-cancel"]')!);
    expect(core.snapshot().logicalSource).toBe(SOURCE);
  });

  it("keeps a stale draft open with a useful error", async () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: SOURCE,
    });
    const { container } = render(editor(core));
    const content = container.querySelector(
      '[data-testid="md-code-content"]',
    ) as HTMLTextAreaElement;
    fireEvent.change(content, { target: { value: "let local = true;" } });
    core.applyCommand({
      edits: [{ from: 0, to: 0, insert: "<!-- external -->\n", inheritMode: "preserve" }],
      origin: "external",
      label: "External",
      isolateHistory: true,
    });
    fireEvent.click(container.querySelector('[data-testid="md-code-done"]')!);
    await waitFor(() =>
      expect(
        container.querySelector('[data-testid="markdown-block-draft-status"]')?.textContent,
      ).toContain("Block changed outside this editor."),
    );
    expect(container.querySelector('[data-testid="markdown-code-editor"]')).toBeTruthy();
  });

  it("returns an error message for invalid input", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "paragraph",
    });
    const { container } = render(editor(core, "paragraph"));
    expect(container.querySelector('[data-testid="markdown-code-editor-invalid"]')).toBeTruthy();
  });
});
