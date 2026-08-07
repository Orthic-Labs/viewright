import { describe, expect, it } from "vitest";
import { MarkdownSessionIndex, MAX_SESSION_INDEX_ENTRIES } from "./sessionIndex";
import type { MarkdownIndexedFile } from "./folderIndex";

function file(name: string): MarkdownIndexedFile {
  return {
    absolutePath: `/docs/${name}`,
    relativePath: name,
    byteLength: 1,
    title: name,
  };
}

describe("MarkdownSessionIndex", () => {
  it("adds and lists entries", () => {
    const session = new MarkdownSessionIndex();
    session.add(file("a.md"), "recent");
    session.add(file("b.md"), "recent");
    expect(session.list()).toHaveLength(2);
  });

  it("promotes an existing entry without duplicating", () => {
    const session = new MarkdownSessionIndex();
    session.add(file("a.md"), "recent");
    session.add(file("a.md"), "pinned");
    expect(session.list()).toHaveLength(1);
    expect(session.list()[0]!.source).toBe("pinned");
  });

  it("removes by absolute path", () => {
    const session = new MarkdownSessionIndex();
    session.add(file("a.md"), "recent");
    session.remove("/docs/a.md");
    expect(session.list()).toHaveLength(0);
  });

  it("evicts oldest entries when over capacity", () => {
    const session = new MarkdownSessionIndex();
    for (let i = 0; i < MAX_SESSION_INDEX_ENTRIES + 5; i++) {
      session.add(file(`f${i}.md`), "transient");
    }
    expect(session.list().length).toBe(MAX_SESSION_INDEX_ENTRIES);
  });

  it("clear drops everything", () => {
    const session = new MarkdownSessionIndex();
    session.add(file("a.md"), "recent");
    session.clear();
    expect(session.list()).toHaveLength(0);
  });
});
