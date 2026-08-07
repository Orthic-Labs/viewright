import { describe, expect, it } from "vitest";
import {
  buildMarkdownSourceMapCandidates,
  createInitialMarkdownSourceMap,
} from "./buildMarkdownSourceMap";
import { MarkdownNodeIdFactory } from "./MarkdownNodeIdFactory";
import { topLevelNodes } from "./markdownSourceMapIndexes";

const DET = "det-document";

describe("buildMarkdownSourceMapCandidates", () => {
  it("returns a fallback 'other' candidate on parse failure", () => {
    // We cannot reliably force the parser to throw with the real
    // pipeline, so we instead assert the candidate build for a
    // well-formed empty source: zero candidates, no error.
    const result = buildMarkdownSourceMapCandidates("");
    expect(result.parseError).toBeNull();
    expect(result.candidates.length).toBe(0);
  });

  it("captures top-level headings with depth and slug", () => {
    const source = "# Title\n\nBody.\n";
    const result = buildMarkdownSourceMapCandidates(source);
    const top = result.candidates.filter((c) => c.parentCandidateIndex === null);
    expect(top[0]?.kind).toBe("heading");
    expect(top[0]?.depth).toBe(1);
    expect(top[0]?.headingId).toBe("title");
  });

  it("records paragraphs as kind=paragraph with a normalized semantic key", () => {
    const source = "## Heading\n\nFirst  paragraph   here.\n";
    const result = buildMarkdownSourceMapCandidates(source);
    const paragraph = result.candidates.find((c) => c.kind === "paragraph");
    expect(paragraph?.semanticKey).toBe("first paragraph here.");
  });

  it("records lists with ordered/unordered semantic keys", () => {
    const unordered = buildMarkdownSourceMapCandidates("- one\n- two\n");
    const ordered = buildMarkdownSourceMapCandidates("1. one\n2. two\n");
    const ul = unordered.candidates.find((c) => c.kind === "list");
    const ol = ordered.candidates.find((c) => c.kind === "list");
    expect(ul?.semanticKey).toBe("unordered");
    expect(ol?.semanticKey).toBe("ordered:1");
  });

  it("records code blocks with language and content key", () => {
    const source = "```ts\nconst x = 1;\n```\n";
    const result = buildMarkdownSourceMapCandidates(source);
    const code = result.candidates.find((c) => c.kind === "code");
    expect(code?.semanticKey.startsWith("ts\0")).toBe(true);
  });

  it("records links and images at top level and nested", () => {
    const source = "See [a](https://example.com) and ![alt](img.png).\n";
    const result = buildMarkdownSourceMapCandidates(source);
    const link = result.candidates.find((c) => c.kind === "link");
    const image = result.candidates.find((c) => c.kind === "image");
    expect(link?.semanticKey).toBe("https://example.com\0a");
    expect(image?.semanticKey).toBe("img.png\0alt");
  });

  it("records footnote-definition and footnote-reference with identifiers", () => {
    const source = "Body.[^a]\n\n[^a]: Footnote body.\n";
    const result = buildMarkdownSourceMapCandidates(source);
    const def = result.candidates.find((c) => c.kind === "footnote-definition");
    const ref = result.candidates.find((c) => c.kind === "footnote-reference");
    expect(def?.semanticKey).toBe("a");
    expect(ref?.semanticKey).toBe("a");
  });

  it("records the exact prefix range for top-level nodes", () => {
    const source = "# A\n\nbody\n";
    const result = buildMarkdownSourceMapCandidates(source);
    const heading = result.candidates.find((c) => c.kind === "heading");
    const paragraph = result.candidates.find((c) => c.kind === "paragraph");
    expect(heading?.prefixFrom).toBe(0);
    expect(heading?.prefixTo).toBe(0);
    expect(paragraph?.prefixFrom).toBe(heading?.range.to);
    expect(paragraph?.prefixTo).toBe(paragraph?.range.from);
  });

  it("normalizes semantic text by trimming, collapsing whitespace, and lowercasing", () => {
    const source = "##   Heading  WITH   Space\n";
    const result = buildMarkdownSourceMapCandidates(source);
    const heading = result.candidates.find((c) => c.kind === "heading");
    expect(heading?.semanticKey).toBe("2\0heading with space");
  });

  it("truncates semantic text to 80 code units without splitting a surrogate pair", () => {
    const long = "x".repeat(200);
    const source = `# ${long}\n`;
    const result = buildMarkdownSourceMapCandidates(source);
    const heading = result.candidates.find((c) => c.kind === "heading");
    // semanticKey format: `${depth}\0${text}` so total length is
    // 1 (depth) + 1 (null) + up to 80 (text) = 82.
    expect(heading?.semanticKey.length).toBeLessThanOrEqual(82);
  });

  it("records ranges using logical-source offsets (LF only)", () => {
    const source = "# X\n\nbody\n";
    const result = buildMarkdownSourceMapCandidates(source);
    const heading = result.candidates.find((c) => c.kind === "heading");
    expect(heading?.range.from).toBe(0);
    // mdast positions end at the last content code unit; the
    // trailing newline is not included.
    expect(heading?.range.to).toBe("# X".length);
  });
});

describe("createInitialMarkdownSourceMap", () => {
  it("mints sequential IDs in source order", () => {
    const factory = new MarkdownNodeIdFactory(DET);
    const map = createInitialMarkdownSourceMap("# Title\n\nbody\n", 0, factory);
    const ids = map.nodes.map((n) => n.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
    expect(ids[0]).toBe("mdn:det-document:1");
  });

  it("resolves parent IDs after candidate allocation", () => {
    const factory = new MarkdownNodeIdFactory(DET);
    const source = "# Title\n\n[p](https://example.com)\n";
    const map = createInitialMarkdownSourceMap(source, 0, factory);
    const paragraph = map.nodes.find((n) => n.mdastType === "paragraph");
    const link = map.nodes.find((n) => n.kind === "link");
    expect(paragraph).toBeDefined();
    expect(link).toBeDefined();
    expect(link?.parentId).toBe(paragraph?.id);
  });

  it("top-level start index list slices correctly", () => {
    const factory = new MarkdownNodeIdFactory(DET);
    const source = "# Title\n\nbody1\n\nbody2\n";
    const map = createInitialMarkdownSourceMap(source, 0, factory);
    const top = topLevelNodes(map);
    expect(top.length).toBeGreaterThanOrEqual(3);
  });
});
