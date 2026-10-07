import { describe, it, expect, vi } from "vitest";
import { buildCrossDocProvider } from "./useCrossDocSearch";
import type { LoadedDocument, SearchProvider } from "../documents/types";

function mockProvider(kind: string, matches: number): SearchProvider {
  let activeIdx = -1;
  return {
    kind: kind as SearchProvider["kind"],
    canReplace: false,
    supportsMatchCase: true,
    supportsWholeWord: true,
    find: vi.fn(async () => {
      activeIdx = matches > 0 ? 0 : -1;
      return { count: matches, activeIndex: activeIdx };
    }),
    next: vi.fn(async () => {
      if (matches > 0) activeIdx = (activeIdx + 1) % matches;
      return { count: matches, activeIndex: activeIdx };
    }),
    prev: vi.fn(async () => {
      if (matches > 0) activeIdx = (activeIdx - 1 + matches) % matches;
      return { count: matches, activeIndex: activeIdx };
    }),
    close: vi.fn(),
  };
}

function doc(path: string, displayName?: string): LoadedDocument {
  return {
    path,
    displayName: displayName ?? path.split(/[\\/]/).pop() ?? path,
    format: "txt",
    content: "",
  };
}

describe("buildCrossDocProvider", () => {
  it("skips providers that throw during find", async () => {
    const good = mockProvider("source", 2);
    const bad: SearchProvider = {
      kind: "source",
      canReplace: false,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: () => {
        throw new Error("broken");
      },
      next: async () => ({ count: 0, activeIndex: -1 }),
      prev: async () => ({ count: 0, activeIndex: -1 }),
      close: () => {},
    };
    const providers = new Map<string, SearchProvider>();
    providers.set("a.txt", good);
    providers.set("b.txt", bad);
    const activate = vi.fn(async () => {});
    const crossDoc = buildCrossDocProvider(providers, [doc("a.txt"), doc("b.txt")], activate);

    const result = await crossDoc.find("test", { matchCase: false, wholeWord: false });
    expect(result.count).toBe(2); // only good provider's matches
  });
});
