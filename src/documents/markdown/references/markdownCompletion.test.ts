import { describe, expect, it } from "vitest";
import { completionStartAt, completionsAt } from "./markdownCompletion";
import type { MarkdownIndexedFile } from "./folderIndex";
import type { MarkdownSourceNode } from "../core/MarkdownSourceMap";

const FILES: MarkdownIndexedFile[] = [
  { absolutePath: "/docs/a.md", relativePath: "a.md", byteLength: 1, title: "Alpha" },
  { absolutePath: "/img/a.png", relativePath: "a.png", byteLength: 1, title: null },
];

const HEADINGS: MarkdownSourceNode[] = [
  {
    id: "h1",
    kind: "heading",
    mdastType: "heading",
    parentId: null,
    topLevelIndex: 0,
    ordinal: 0,
    depth: 1,
    headingId: "intro",
    range: { from: 0, to: 5 },
    prefixRange: { from: 0, to: 0 },
    rawHash: "0",
    semanticKey: "Intro",
  },
];

describe("completionsAt — link", () => {
  it("returns link options when inside [](", () => {
    const out = completionsAt({
      textBefore: "[link](a",
      folderFiles: FILES,
      sessionFiles: [],
      headings: HEADINGS,
    });
    expect(out.length).toBeGreaterThan(0);
    expect(out[0]!.kind).toBe("link");
  });

  it("returns empty when no trigger is matched", () => {
    const out = completionsAt({
      textBefore: "plain text",
      folderFiles: FILES,
      sessionFiles: [],
      headings: HEADINGS,
    });
    expect(out).toHaveLength(0);
  });
});

describe("completionsAt — anchor", () => {
  it("returns anchor options for # fragment", () => {
    const out = completionsAt({
      textBefore: "[](#intro",
      folderFiles: [],
      sessionFiles: [],
      headings: HEADINGS,
    });
    expect(out.length).toBe(1);
    expect(out[0]!.kind).toBe("anchor");
  });
});

describe("completionsAt — image", () => {
  it("returns image options for ![]()", () => {
    const out = completionsAt({
      textBefore: "![](a",
      folderFiles: FILES,
      sessionFiles: [],
      headings: HEADINGS,
    });
    expect(out.length).toBeGreaterThan(0);
    expect(out[0]!.kind).toBe("image");
  });
});

describe("completionsAt — footnote", () => {
  it("returns footnote options for [^", () => {
    const out = completionsAt({
      textBefore: "[^intro",
      folderFiles: [],
      sessionFiles: [],
      headings: HEADINGS,
    });
    expect(out.length).toBeGreaterThan(0);
    expect(out[0]!.kind).toBe("footnote");
  });
});

describe("completionStartAt", () => {
  it("replaces only URL or reference payload, retaining Markdown delimiters", () => {
    expect(completionStartAt("[label](docs/a")).toBe(8);
    expect(completionStartAt("[](#intro")).toBe(4);
    expect(completionStartAt("[^note")).toBe(2);
    expect(completionStartAt("ordinary prose")).toBeNull();
  });
});
