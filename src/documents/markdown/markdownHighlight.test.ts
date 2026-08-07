import { describe, expect, it } from "vitest";
import { parseToTree } from "./parseMarkdown";
import { markdownToPmDoc, pmDocToMarkdown } from "./markdownHybridMarkdown";

function paragraph(source: string) {
  const tree = parseToTree(source);
  const first = tree.children[0];
  if (!first || first.type !== "paragraph") throw new Error("Expected paragraph");
  return first;
}

describe("highlight syntax ==text==", () => {
  it("parses highlighted text into a mark node", () => {
    const p = paragraph("Hello ==world==");
    const children = (
      p as unknown as {
        children: { type: string; value?: string; children?: { type: string; value: string }[] }[];
      }
    ).children;
    expect(children).toHaveLength(2);
    expect(children[0]).toMatchObject({ type: "text", value: "Hello " });
    expect(children[1]).toMatchObject({
      type: "mark",
      children: [{ type: "text", value: "world" }],
    });
  });

  it("round-trips highlighted text through the hybrid editor", () => {
    const source = "Hello ==world==";
    expect(pmDocToMarkdown(markdownToPmDoc(source))).toBe(source);
  });

  it("preserves nested strong inside highlight", () => {
    const source = "==**bold**==";
    expect(pmDocToMarkdown(markdownToPmDoc(source))).toBe(source);
  });

  it("ignores unbalanced markers", () => {
    const p = paragraph("a === b");
    const children = (p as unknown as { children: { type: string; value: string }[] }).children;
    expect(children.map((c) => ({ type: c.type, value: c.value }))).toEqual([
      { type: "text", value: "a === b" },
    ]);
  });

  it("round-trips multiple highlights in one paragraph", () => {
    const source = "==one== and ==two==";
    expect(pmDocToMarkdown(markdownToPmDoc(source))).toBe(source);
  });
});
