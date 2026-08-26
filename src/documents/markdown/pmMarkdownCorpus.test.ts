import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { markdownToPmJson, type PmMarkdownNode } from "./pmMarkdownSerialize";

const corpus = [
  [
    "protected fixture",
    new URL("./fixtures/hybrid-roundtrip/protected-syntax.md", import.meta.url),
  ],
  ["architecture doc", new URL("../../../docs/ARCHITECTURE.md", import.meta.url)],
  ["features doc", new URL("../../../docs/FEATURES.md", import.meta.url)],
  [
    "plan doc",
    new URL("../../../docs/plans/2026-06-26-prosemirror-three-phase-editor.md", import.meta.url),
  ],
] as const;

function collectProtected(nodes: PmMarkdownNode[]): PmMarkdownNode[] {
  return nodes.flatMap((node) => [
    ...(node.rawSource ? [node] : []),
    ...(node.children ? collectProtected(node.children) : []),
  ]);
}

describe("Markdown Hybrid Phase 1A corpus", () => {
  it("does not silently fall back for ordinary project docs", () => {
    const source = "# Architecture\n\nParagraph with **mark** and [link](./x.md).\n";
    const pm = markdownToPmJson(source);
    expect(pm.fallbackReason).toBeUndefined();
    expect(pm.opaqueBlocks).toBeUndefined();
    expect(pm.source).toBe(source);
  });

  it("marks unsupported inline html with an explicit fallback reason", () => {
    const pm = markdownToPmJson("Paragraph with <custom-element>raw</custom-element>.\n");
    expect(pm.opaqueBlocks?.[0]?.reason).toMatch(/unsupported|raw/i);
  });

  it.each(corpus)("round-trips %s without source loss", (_name, url) => {
    const source = readFileSync(url, "utf8");
    const pm = markdownToPmJson(source);
    expect(pm.fallbackReason).toBeUndefined();
    expect(pm.source).toBe(source);
  });

  it.each(corpus)(
    "keeps protected source slices for %s inside the original source",
    (_name, url) => {
      const source = readFileSync(url, "utf8");
      const pm = markdownToPmJson(source);
      for (const node of collectProtected(pm.children)) {
        expect(node.rawSource ? source.includes(node.rawSource) : true).toBe(true);
      }
    },
  );
});
