import { describe, expect, it } from "vitest";
import { markdownToPmDoc, pmDocToMarkdown } from "./markdownHybridMarkdown";

/** Names of the top-level blocks the hybrid editor builds for `source`. */
function blockTypes(source: string): string[] {
  const doc = markdownToPmDoc(source);
  const names: string[] = [];
  for (let i = 0; i < doc.childCount; i += 1) names.push(doc.child(i).type.name);
  return names;
}

describe("hybrid editor — GFM callouts", () => {
  // Regression: callouts used to become editable `blockquote` nodes, which render the literal
  // "[!NOTE]" marker as body text. Only raw_block reaches SemanticBlock → Callout.
  it("routes a callout blockquote to raw_block so SemanticBlock can render it", () => {
    expect(blockTypes("> [!NOTE] Local-first by design\n> Files stay on disk.")).toEqual([
      "raw_block",
    ]);
  });

  it("covers every GFM callout type", () => {
    for (const kind of ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"]) {
      expect(blockTypes(`> [!${kind}] Heads up\n> body`)).toEqual(["raw_block"]);
    }
  });

  it("leaves an ordinary blockquote editable", () => {
    expect(blockTypes("> just a quote")).toEqual(["blockquote"]);
  });

  it("does not treat a bracketed non-callout as a callout", () => {
    expect(blockTypes("> [!NOPE] not a real marker")).toEqual(["blockquote"]);
  });

  it("round-trips a callout back to identical markdown", () => {
    const source = "> [!WARNING] Nothing leaves your machine\n> No account, no upload.";
    expect(pmDocToMarkdown(markdownToPmDoc(source)).trim()).toBe(source);
  });

  it("keeps surrounding blocks intact around a callout", () => {
    expect(blockTypes("# Title\n\n> [!TIP] Hi\n\nAfter.")).toEqual([
      "heading",
      "raw_block",
      "paragraph",
    ]);
  });
});
