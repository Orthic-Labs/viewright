import { describe, expect, it } from "vitest";
import { parseToTree } from "./parseMarkdown";
import { resolveWikiLink } from "./wikiLinkResolver";
import type { MarkdownIndexedFile } from "./references/folderIndex";

function paragraph(source: string) {
  const tree = parseToTree(source);
  const first = tree.children[0];
  if (!first || first.type !== "paragraph") throw new Error("Expected paragraph");
  return first;
}

function file(relativePath: string, absolutePath: string): MarkdownIndexedFile {
  return { absolutePath, relativePath, byteLength: 0, title: null };
}

describe("wiki-link syntax [[...]]", () => {
  it("leaves unbalanced brackets as text", () => {
    const p = paragraph("a [[unclosed");
    const children = (p as unknown as { children: { type: string; value?: string }[] }).children;
    expect(children).toHaveLength(1);
    expect(children[0]).toMatchObject({ type: "text", value: "a [[unclosed" });
  });
});

describe("wiki-link resolver", () => {
  const files = [
    file("folder/note.md", "/docs/folder/note.md"),
    file("alt/note.md", "/docs/alt/note.md"),
    file("other.md", "/docs/other.md"),
  ];

  it("resolves an exact relative path", () => {
    expect(resolveWikiLink("folder/note.md", { folderFiles: files })).toMatchObject({
      absolutePath: "/docs/folder/note.md",
    });
  });

  it("resolves a unique basename", () => {
    expect(resolveWikiLink("other.md", { folderFiles: files })).toMatchObject({
      absolutePath: "/docs/other.md",
    });
  });

  it("returns null for ambiguous basenames", () => {
    expect(resolveWikiLink("note.md", { folderFiles: files })).toBeNull();
  });

  it("returns null for missing targets", () => {
    expect(resolveWikiLink("missing.md", { folderFiles: files })).toBeNull();
  });
});
