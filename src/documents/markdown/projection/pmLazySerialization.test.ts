import { describe, expect, it, vi } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { markdownHybridSchema } from "../markdownHybridSchema";
import { commitPmTransactionToCore } from "./pmProjectionSync";
import { clearMarkdownProjectionCache, projectMarkdownToPm } from "./MarkdownProjection";
import { EditorState } from "prosemirror-state";

function makeCore(source: string, published: string[]) {
  return MarkdownDocumentCore.create({
    documentId: "lazy-test",
    initialLogicalSource: source,
    publishRawSource: (raw: string) => published.push(raw),
  });
}

describe("Markdown typing avoids full serialization", () => {
  const source = Array.from({ length: 200 }, (_, i) => `Paragraph ${i} text.`).join("\n\n") + "\n";

  it("caches the projected doc per core revision (remount skips projection)", () => {
    clearMarkdownProjectionCache();
    const core = makeCore(source, []);
    const first = projectMarkdownToPm(core, markdownHybridSchema);
    expect(projectMarkdownToPm(core, markdownHybridSchema)).toBe(first);
  });

  it("plain typing never calls the full-doc fallback and the last keystroke reaches the core", () => {
    clearMarkdownProjectionCache();
    const published: string[] = [];
    const core = makeCore(source, published);
    let doc = projectMarkdownToPm(core, markdownHybridSchema);
    const fallback = vi.fn(() => {
      throw new Error("full serialization must not run for plain typing");
    });
    let revision = core.state.revision;
    for (const ch of "xyz") {
      const state = EditorState.create({ doc });
      const tr = state.tr.insertText(ch, 3 + 0);
      const summary = commitPmTransactionToCore(core, doc, tr.doc, {
        origin: "hybrid",
        label: "Typing",
        coalesceKey: "hybrid:typing",
        expectedRevision: revision,
        fallbackSource: fallback,
        transaction: tr,
      });
      revision = summary.revision;
      doc = projectMarkdownToPm(core, markdownHybridSchema);
    }
    expect(fallback).not.toHaveBeenCalled();
    // Save reads the core snapshot synchronously: the last keystroke is already there.
    expect(core.snapshot().logicalSource).toContain("Pazyxragraph 0");
  });
});
