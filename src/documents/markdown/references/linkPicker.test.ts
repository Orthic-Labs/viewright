import { describe, expect, it } from "vitest";
import { buildLinkPickerEntries } from "./linkPicker";
import type { MarkdownIndexedFile } from "./folderIndex";
import type { MarkdownSourceNode } from "../core/MarkdownSourceMap";

const FILES: MarkdownIndexedFile[] = [
  { absolutePath: "/docs/a.md", relativePath: "a.md", byteLength: 1, title: "Alpha" },
  { absolutePath: "/docs/b.md", relativePath: "b.md", byteLength: 1, title: "Bravo" },
  { absolutePath: "/docs/c.md", relativePath: "sub/c.md", byteLength: 1, title: null },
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
  {
    id: "h2",
    kind: "heading",
    mdastType: "heading",
    parentId: null,
    topLevelIndex: 1,
    ordinal: 0,
    depth: 2,
    headingId: "details",
    range: { from: 5, to: 12 },
    prefixRange: { from: 5, to: 5 },
    rawHash: "0",
    semanticKey: "Details",
  },
];

describe("buildLinkPickerEntries — link mode", () => {
  it("returns all folder files for empty query", () => {
    const out = buildLinkPickerEntries({
      kind: "link",
      query: "",
      folderFiles: FILES,
      sessionFiles: [],
      currentDocumentPath: "/docs/x.md",
      headings: HEADINGS,
    });
    expect(out.length).toBe(3);
  });

  it("filters by query against path or title", () => {
    const out = buildLinkPickerEntries({
      kind: "link",
      query: "alpha",
      folderFiles: FILES,
      sessionFiles: [],
      currentDocumentPath: "/docs/x.md",
      headings: HEADINGS,
    });
    expect(out.length).toBe(1);
    expect(out[0]!.displayTitle).toBe("Alpha");
  });

  it("prefers session files over folder files", () => {
    const out = buildLinkPickerEntries({
      kind: "link",
      query: "",
      folderFiles: FILES,
      sessionFiles: [FILES[0]!],
      currentDocumentPath: "/docs/x.md",
      headings: HEADINGS,
    });
    expect(out[0]!.insertText).toBe("a.md");
  });
});

describe("buildLinkPickerEntries — anchor mode", () => {
  it("returns one entry per heading with a #slug", () => {
    const out = buildLinkPickerEntries({
      kind: "anchor",
      query: "",
      folderFiles: [],
      sessionFiles: [],
      currentDocumentPath: "/docs/x.md",
      headings: HEADINGS,
    });
    expect(out).toHaveLength(2);
    expect(out[0]!.displayPath).toBe("#intro");
  });

  it("filters by query", () => {
    const out = buildLinkPickerEntries({
      kind: "anchor",
      query: "intro",
      folderFiles: [],
      sessionFiles: [],
      currentDocumentPath: "/docs/x.md",
      headings: HEADINGS,
    });
    expect(out).toHaveLength(1);
  });
});
