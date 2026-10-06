import { describe, expect, it } from "vitest";
import { parseToTree } from "./parseMarkdown";

function paragraph(source: string) {
  const tree = parseToTree(source);
  const first = tree.children[0];
  if (!first || first.type !== "paragraph") throw new Error("Expected paragraph");
  return first;
}

describe("highlight syntax ==text==", () => {
  it("ignores unbalanced markers", () => {
    const p = paragraph("a === b");
    const children = (p as unknown as { children: { type: string; value: string }[] }).children;
    expect(children.map((c) => ({ type: c.type, value: c.value }))).toEqual([
      { type: "text", value: "a === b" },
    ]);
  });
});
