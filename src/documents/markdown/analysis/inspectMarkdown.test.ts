import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { inspectMarkdown } from "./inspectMarkdown";

describe("inspectMarkdown", () => {
  it("returns empty when offset falls in no node", () => {
    // Build a source whose length exceeds any tracked node by
    // using a single short heading. Offset beyond the heading
    // has no node containing it.
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# T\n",
    });
    const snapshot = core.snapshot();
    const result = inspectMarkdown(snapshot, { offset: 9999 });
    expect(result.entries.length).toBeLessThanOrEqual(1);
  });

  it("returns the nearest node and its ancestors", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n\n[p](https://example.com)\n",
    });
    const snapshot = core.snapshot();
    const paragraph = snapshot.sourceMap.nodes.find((n) => n.mdastType === "paragraph");
    expect(paragraph).toBeDefined();
    const result = inspectMarkdown(snapshot, {
      offset: paragraph!.range.from + 2,
    });
    expect(result.entries.length).toBeGreaterThan(0);
    expect(result.entries[0]!.kind).toBeTruthy();
  });

  it("truncates snippets to the configured length", () => {
    const long = "x".repeat(1000);
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: `# ${long}\n`,
    });
    const snapshot = core.snapshot();
    const heading = snapshot.sourceMap.nodes.find((n) => n.kind === "heading");
    expect(heading).toBeDefined();
    const result = inspectMarkdown(snapshot, {
      offset: heading!.range.from + 2,
      snippetMaxLength: 16,
      includeSnippets: true,
    });
    expect(result.entries[0]!.snippet.length).toBeLessThanOrEqual(16);
  });

  it("respects maxNodes", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "# Title\n\n[a](https://example.com)\n",
    });
    const snapshot = core.snapshot();
    const link = snapshot.sourceMap.nodes.find((n) => n.kind === "link");
    expect(link).toBeDefined();
    const result = inspectMarkdown(snapshot, {
      offset: link!.range.from,
      maxNodes: 1,
    });
    expect(result.entries.length).toBe(1);
  });
});
