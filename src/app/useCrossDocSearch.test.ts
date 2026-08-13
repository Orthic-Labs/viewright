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
  it("aggregates match counts across multiple providers in tab order", async () => {
    const providers = new Map<string, SearchProvider>();
    providers.set("a.txt", mockProvider("source", 3));
    providers.set("b.txt", mockProvider("source", 2));
    const activate = vi.fn(async () => {});
    const crossDoc = buildCrossDocProvider(providers, [doc("a.txt"), doc("b.txt")], activate);

    const result = await crossDoc.find("test", { matchCase: false, wholeWord: false });
    expect(result.count).toBe(5);
    expect(result.activeIndex).toBe(0);
    expect(activate).toHaveBeenCalledWith("a.txt");
  });

  it("navigates across tabs on next/prev", async () => {
    const providers = new Map<string, SearchProvider>();
    providers.set("a.txt", mockProvider("source", 2));
    providers.set("b.txt", mockProvider("source", 1));
    const activate = vi.fn(async () => {});
    const crossDoc = buildCrossDocProvider(providers, [doc("a.txt"), doc("b.txt")], activate);

    await crossDoc.find("test", { matchCase: false, wholeWord: false });
    activate.mockClear();

    // next past last match in a.txt should activate b.txt
    const r1 = await crossDoc.next();
    expect(r1.activeIndex).toBe(1);
    expect(activate).toHaveBeenCalledWith("a.txt");

    const r2 = await crossDoc.next();
    expect(r2.activeIndex).toBe(2);
    expect(activate).toHaveBeenCalledWith("b.txt");

    // wrapping back
    const r3 = await crossDoc.prev();
    expect(r3.activeIndex).toBe(1);
    expect(activate).toHaveBeenCalledWith("a.txt");
  });

  it("returns zero count when no providers have matches", async () => {
    const providers = new Map<string, SearchProvider>();
    providers.set("a.txt", mockProvider("source", 0));
    const activate = vi.fn(async () => {});
    const crossDoc = buildCrossDocProvider(providers, [doc("a.txt")], activate);

    const result = await crossDoc.find("nope", { matchCase: false, wholeWord: false });
    expect(result.count).toBe(0);
    expect(result.activeIndex).toBe(-1);
    expect(activate).not.toHaveBeenCalled();
  });

  it("returns zero count for empty query without calling sub-providers", async () => {
    const p = mockProvider("source", 5);
    const providers = new Map<string, SearchProvider>();
    providers.set("a.txt", p);
    const activate = vi.fn(async () => {});
    const crossDoc = buildCrossDocProvider(providers, [doc("a.txt")], activate);

    const result = await crossDoc.find("", { matchCase: false, wholeWord: false });
    expect(result.count).toBe(0);
    expect(p.find).not.toHaveBeenCalled();
  });

  it("includes the active/current tab in all-tab aggregation", async () => {
    const providers = new Map<string, SearchProvider>();
    providers.set("a.txt", mockProvider("source", 3));
    providers.set("b.txt", mockProvider("source", 2));
    const activate = vi.fn(async () => {});
    const crossDoc = buildCrossDocProvider(providers, [doc("a.txt"), doc("b.txt")], activate);

    const result = await crossDoc.find("test", { matchCase: false, wholeWord: false });
    expect(result.count).toBe(5);
  });

  it("can navigate to a later match when the provider has no seek method", async () => {
    const providers = new Map<string, SearchProvider>();
    const p1 = mockProvider("source", 1);
    const p2 = mockProvider("source", 3);
    providers.set("a.txt", p1);
    providers.set("b.txt", p2);
    const activate = vi.fn(async () => {});
    const crossDoc = buildCrossDocProvider(providers, [doc("a.txt"), doc("b.txt")], activate);

    await crossDoc.find("test", { matchCase: false, wholeWord: false });
    await crossDoc.next();
    await crossDoc.next();

    expect(activate).toHaveBeenLastCalledWith("b.txt");
    expect(p2.find).toHaveBeenCalledTimes(3);
    expect(p2.next).toHaveBeenCalledTimes(1);
  });

  it("close() closes all sub-providers", () => {
    const p1 = mockProvider("source", 1);
    const p2 = mockProvider("source", 1);
    const providers = new Map<string, SearchProvider>();
    providers.set("a.txt", p1);
    providers.set("b.txt", p2);
    const activate = vi.fn(async () => {});
    const crossDoc = buildCrossDocProvider(providers, [doc("a.txt"), doc("b.txt")], activate);

    crossDoc.close();
    expect(p1.close).toHaveBeenCalled();
    expect(p2.close).toHaveBeenCalled();
  });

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
