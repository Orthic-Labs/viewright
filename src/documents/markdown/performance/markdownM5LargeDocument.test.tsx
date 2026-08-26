// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AllSelection } from "prosemirror-state";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EditorView } from "prosemirror-view";
import { MarkdownEditor } from "../MarkdownEditor";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { createMarkdownPerformanceFixture } from "./markdownPerformanceFixtures";

afterEach(() => cleanup());

describe("Markdown M5 large-document interaction regressions", () => {
  it("Ctrl+A selects the complete rendered document in a large fixture", async () => {
    let view: EditorView | null = null;
    const source = createMarkdownPerformanceFixture(50_000);
    render(
      <MarkdownEditor
        text={source}
        onChange={vi.fn()}
        onEditorReady={(next) => {
          view = next;
        }}
      />,
    );

    const editor = await screen.findByRole("textbox", { name: "Markdown Hybrid editor" });
    expect(view).not.toBeNull();
    fireEvent.keyDown(editor, { key: "a", code: "KeyA", ctrlKey: true });

    expect(view?.state.selection).toBeInstanceOf(AllSelection);
    expect(view?.state.selection.anchor).toBe(0);
    expect(view?.state.selection.head).toBe(view?.state.doc.content.size);
  }, 30_000);

  it.each([10_000, 50_000, 250_000])(
    "typing at a stable source offset preserves large-document content (%s chars)",
    (size) => {
      const source = createMarkdownPerformanceFixture(size);
      const core = MarkdownDocumentCore.create({
        documentId: `m5-typing-${size}`,
        initialLogicalSource: source,
      });
      const from = source.indexOf("local-first");
      const before = source.slice(0, from);
      const after = source.slice(from);

      core.applyCommand({
        edits: [{ from, to: from, insert: "x", inheritMode: "preserve" }],
        origin: "source",
        label: "Typing",
        coalesceKey: "m5-large-typing",
        isolateHistory: true,
        timestampMs: 0,
      });

      expect(core.snapshot().logicalSource).toBe(`${before}x${after}`);
      expect(core.snapshot().logicalSource.slice(from + 1)).toBe(after);
      expect(core.undo()).not.toBeNull();
      expect(core.snapshot().logicalSource).toBe(source);
    },
    30_000,
  );
});
