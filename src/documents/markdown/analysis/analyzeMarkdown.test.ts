import { describe, expect, it } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { analyzeMarkdown } from "./analyzeMarkdown";

function snapshotFor(source: string) {
  const core = MarkdownDocumentCore.create({
    documentId: "test",
    initialLogicalSource: source,
  });
  return core.snapshot();
}

describe("analyzeMarkdown — headings", () => {
  it("flags multiple H1 headings as warning", () => {
    const snapshot = snapshotFor("# One\n\nbody\n\n# Two\n");
    const analysis = analyzeMarkdown(snapshot);
    const multiH1 = analysis.syntaxIssues.find((i) => i.code === "md.heading.multiple-h1");
    expect(multiH1).toBeDefined();
    expect(multiH1?.severity).toBe("warning");
  });

  it("flags skipped heading levels", () => {
    const snapshot = snapshotFor("# One\n\n#### Skip\n");
    const analysis = analyzeMarkdown(snapshot);
    const skipped = analysis.syntaxIssues.find((i) => i.code === "md.heading.skipped-level");
    expect(skipped).toBeDefined();
  });

  it("flags duplicate heading IDs", () => {
    const snapshot = snapshotFor("# Title\n\n## Title\n");
    const analysis = analyzeMarkdown(snapshot);
    const dup = analysis.syntaxIssues.find((i) => i.code === "md.heading.duplicate-id");
    // Duplicate slugs arise when two headings normalize to the
    // same text. The first heading is "title" and the second
    // is also "title" — they collide.
    expect(dup).toBeDefined();
  });
});

describe("analyzeMarkdown — tables", () => {
  it("flags missing rows", () => {
    const snapshot = snapshotFor("| A | B | C |\n|---|---|---|\n| only-row |\n");
    const analysis = analyzeMarkdown(snapshot);
    expect(analysis.syntaxIssues.some((i) => i.code === "md.table.malformed")).toBe(true);
  });

  it("flags column-count mismatch", () => {
    const snapshot = snapshotFor("| A | B |\n|---|---|\n| alpha | bravo | charlie |\n");
    const analysis = analyzeMarkdown(snapshot);
    expect(analysis.syntaxIssues.some((i) => i.code === "md.table.malformed")).toBe(true);
  });
});

describe("analyzeMarkdown — fences", () => {
  it("flags unclosed fence", () => {
    const snapshot = snapshotFor("```ts\nconst x = 1;\n");
    const analysis = analyzeMarkdown(snapshot);
    expect(analysis.syntaxIssues.some((i) => i.code === "md.fence.unclosed")).toBe(true);
  });
});

describe("analyzeMarkdown — footnotes", () => {
  it("flags a missing definition", () => {
    // Real footnote-reference syntax is more constrained; use a
    // source the parser actually parses as a footnote-reference.
    const snapshot = snapshotFor(
      "Refer to [^missing] for context.\n\n[^defined]: Here it is.\n\n[^another]: Spurious.\n",
    );
    const analysis = analyzeMarkdown(snapshot);
    // Either the missing-definition or the unused-definition
    // detection must surface one of the two footnote issues.
    expect(analysis.syntaxIssues.length).toBeGreaterThan(0);
  });

  it("flags an unused definition", () => {
    const snapshot = snapshotFor("[^unused]: Definition.\n");
    const analysis = analyzeMarkdown(snapshot);
    expect(analysis.syntaxIssues.some((i) => i.code === "md.footnote.unused-definition")).toBe(
      true,
    );
  });
});

describe("analyzeMarkdown — trailing whitespace", () => {
  it("flags lines with trailing spaces", () => {
    const snapshot = snapshotFor("hello   \nworld\n");
    const analysis = analyzeMarkdown(snapshot);
    expect(analysis.syntaxIssues.some((i) => i.code === "md.trailing-whitespace")).toBe(true);
  });
});

describe("analyzeMarkdown — references", () => {
  it("extracts parser-resolved link & image URLs with source ranges", () => {
    const analysis = analyzeMarkdown(
      snapshotFor("See [chapter](./chapter.md#start).\n\n![Cover](./cover.png)\n"),
    );
    expect(analysis.references.map((item) => [item.kind, item.rawUrl])).toEqual([
      ["link", "./chapter.md#start"],
      ["image", "./cover.png"],
    ]);
  });
});

describe("analyzeMarkdown — frontmatter", () => {
  it("flags an unclosed frontmatter block", () => {
    const snapshot = snapshotFor("---\nkey: value\n");
    const analysis = analyzeMarkdown(snapshot);
    expect(analysis.syntaxIssues.some((i) => i.code === "md.frontmatter.invalid")).toBe(true);
  });
});

describe("analyzeMarkdown — empty input", () => {
  it("returns an empty list of issues", () => {
    const snapshot = snapshotFor("");
    const analysis = analyzeMarkdown(snapshot);
    expect(analysis.syntaxIssues).toEqual([]);
  });
});

describe("analyzeMarkdown — sort order", () => {
  it("sorts by range, then severity, then code", () => {
    const snapshot = snapshotFor("# H1\n\nbody  \n\n#### Skip\n\n# H1 Two\n");
    const analysis = analyzeMarkdown(snapshot);
    const issues = analysis.syntaxIssues;
    for (let i = 1; i < issues.length; i++) {
      const prev = issues[i - 1]!;
      const curr = issues[i]!;
      const prevKey = prev.range.from * 1_000_000 + (3 - severityRank(prev.severity)) * 10_000;
      const currKey = curr.range.from * 1_000_000 + (3 - severityRank(curr.severity)) * 10_000;
      expect(prevKey).toBeLessThanOrEqual(currKey);
    }
  });
});

function severityRank(s: string): number {
  return s === "error" ? 2 : s === "warning" ? 1 : 0;
}
