import { describe, it, expect } from "vitest";
import { parseMarkdown } from "../parseMarkdown";
import type { Block } from "../detectors";

function kinds(blocks: Block[]): string[] {
  return blocks.map((b) => (b.kind === "semantic" ? b.hit.kind : "plain"));
}
function semantic(blocks: Block[], kind: string) {
  return blocks.find(
    (b): b is Extract<Block, { kind: "semantic" }> => b.kind === "semantic" && b.hit.kind === kind,
  );
}

describe("frontmatter", () => {
  it("renders a header card from yaml", () => {
    const b = parseMarkdown("---\ntitle: My Doc\nauthor: A\n---\n\nBody.");
    expect(kinds(b)).toContain("frontmatter");
  });
});

describe("callout", () => {
  it("detects a GFM callout", () => {
    const b = parseMarkdown("> [!WARNING] Heads up\n> be careful");
    const hit = semantic(b, "callout");
    expect(hit?.hit.confidence).toBe(1);
  });
  it("leaves a plain blockquote alone", () => {
    const b = parseMarkdown("> just a quote");
    expect(kinds(b)).toEqual(["plain"]);
  });
});

describe("stepper", () => {
  it("fires on a process heading + ordered list", () => {
    const b = parseMarkdown("## How to deploy\n\n1. build\n2. ship\n3. verify");
    expect(semantic(b, "stepper")).toBeTruthy();
  });
  it("falls back to plain for a bare ordered list (low confidence)", () => {
    const b = parseMarkdown("1. milk\n2. eggs");
    expect(kinds(b)).toEqual(["plain"]);
  });
  it("respects an explicit hint", () => {
    const b = parseMarkdown("<!-- viewright: stepper -->\n\n1. one\n2. two");
    expect(semantic(b, "stepper")?.hit.forced).toBe(true);
  });
});

describe("comparison", () => {
  it("detects a pros/cons pair", () => {
    const b = parseMarkdown("### Pros\n- fast\n- cheap\n\n### Cons\n- risky\n- loud");
    const hit = semantic(b, "comparison");
    const data = hit?.hit.data as { tone: string } | undefined;
    expect(data?.tone).toBe("pro-con");
  });
});

describe("faq", () => {
  it("groups Q headings into an accordion", () => {
    const b = parseMarkdown("### Q: First?\nyes\n\n### Q: Second?\nno");
    const hit = semantic(b, "faq");
    const data = hit?.hit.data as { items: unknown[] } | undefined;
    expect(data?.items.length).toBe(2);
  });
});

describe("richTable", () => {
  it("flags numeric columns", () => {
    const b = parseMarkdown("| name | qty |\n|---|---|\n| a | 10 |\n| b | 20 |");
    const hit = semantic(b, "richTable");
    const data = hit?.hit.data as { numericColumns: boolean[] } | undefined;
    expect(data?.numericColumns).toEqual([false, true]);
  });
});
