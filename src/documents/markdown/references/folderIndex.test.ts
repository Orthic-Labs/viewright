import { describe, expect, it } from "vitest";
import {
  FolderIndexCache,
  FolderIndexError,
  filterFolderIndex,
  type FolderIndexClient,
  type MarkdownIndexedFile,
} from "./folderIndex";

const SAMPLE: MarkdownIndexedFile[] = [
  {
    absolutePath: "/docs/a.md",
    relativePath: "a.md",
    byteLength: 100,
    title: "Alpha",
  },
  {
    absolutePath: "/docs/sub/b.md",
    relativePath: "sub/b.md",
    byteLength: 200,
    title: "Bravo",
  },
  {
    absolutePath: "/docs/sub/c.md",
    relativePath: "sub/c.md",
    byteLength: 50,
    title: null,
  },
];

function fakeClient(files: readonly MarkdownIndexedFile[]): FolderIndexClient {
  return {
    async index(_path: string, _recursive: boolean, _explicitConsent: true) {
      return files;
    },
  };
}

describe("FolderIndexCache", () => {
  it("fetches and caches by document parent", async () => {
    const cache = new FolderIndexCache(fakeClient(SAMPLE));
    const a = await cache.fetch("/docs/x.md", true, true);
    const b = await cache.fetch("/docs/y.md", true, true);
    expect(a).toBe(b);
  });

  it("invalidates by document path", async () => {
    let calls = 0;
    const client: FolderIndexClient = {
      async index(_path: string, _recursive: boolean, _explicitConsent: true) {
        calls++;
        return SAMPLE;
      },
    };
    const cache = new FolderIndexCache(client);
    await cache.fetch("/docs/x.md", true, true);
    cache.invalidate("/docs/x.md");
    await cache.fetch("/docs/x.md", true, true);
    expect(calls).toBe(2);
  });

  it("throws no-document-parent when path has no parent", async () => {
    const cache = new FolderIndexCache(fakeClient(SAMPLE));
    await expect(cache.fetch("/orphan.md", true, true)).rejects.toBeInstanceOf(FolderIndexError);
  });

  it("clear drops all cached entries", async () => {
    const cache = new FolderIndexCache(fakeClient(SAMPLE));
    await cache.fetch("/docs/x.md", true, true);
    cache.clear();
    expect(() => cache.invalidate("/docs/x.md")).not.toThrow();
  });
});

describe("filterFolderIndex", () => {
  it("matches by relative path", () => {
    const out = filterFolderIndex(SAMPLE, "sub");
    expect(out.length).toBe(2);
  });

  it("matches by title", () => {
    const out = filterFolderIndex(SAMPLE, "alpha");
    expect(out).toHaveLength(1);
  });

  it("returns the whole list for empty query", () => {
    const out = filterFolderIndex(SAMPLE, "");
    expect(out.length).toBe(SAMPLE.length);
  });
});
