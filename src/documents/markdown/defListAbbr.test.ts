import { describe, expect, it } from "vitest";
import { parseToTree } from "./parseMarkdown";
import { markdownToPmDoc, pmDocToMarkdown } from "./markdownHybridMarkdown";

function first(source: string) {
  const tree = parseToTree(source);
  return tree.children[0];
}

describe("definition lists", () => {
  it("parses a Pandoc-style definition list", () => {
    const source = "Term\n:   Definition\n";
    const node = first(source);
    expect(node).toMatchObject({
      type: "descriptionList",
      children: [
        {
          type: "descriptionItem",
          terms: [{ type: "descriptionTerm", children: [{ type: "text", value: "Term" }] }],
          details: [
            { type: "descriptionDetails", children: [{ type: "text", value: "Definition" }] },
          ],
        },
      ],
    });
  });

  it("parses multiple definition items", () => {
    const source = "A\n:   a def\nB\n:   b def\n";
    const tree = parseToTree(source);
    const list = tree.children[0];
    expect(list.type).toBe("descriptionList");
    expect((list as { children: unknown[] }).children).toHaveLength(2);
  });

  it("round-trips a definition list through the hybrid editor", () => {
    const source = "Term\n:   Definition\n";
    expect(pmDocToMarkdown(markdownToPmDoc(source))).toBe(source);
  });
});

describe("abbreviations", () => {
  it("parses an abbreviation definition", () => {
    const source = "*[HTML]: Hyper Text Markup Language\n";
    const tree = parseToTree(source);
    expect(tree.children[0]).toMatchObject({
      type: "abbreviationDefinition",
      short: "HTML",
      long: "Hyper Text Markup Language",
    });
  });

  it("expands abbreviations in following text", () => {
    const source = "*[HTML]: Hyper Text\nUse HTML.\n";
    const tree = parseToTree(source);
    const paragraph = tree.children[1];
    expect(paragraph).toMatchObject({
      type: "paragraph",
      children: [
        { type: "text", value: "Use " },
        { type: "abbr", title: "Hyper Text", children: [{ type: "text", value: "HTML" }] },
        { type: "text", value: "." },
      ],
    });
  });

  it("round-trips abbreviation definitions", () => {
    const source = "*[HTML]: Hyper Text Markup Language\nUse HTML.\n";
    expect(pmDocToMarkdown(markdownToPmDoc(source))).toContain(
      "*[HTML]: Hyper Text Markup Language",
    );
  });
});
