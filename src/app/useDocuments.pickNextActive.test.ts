import { describe, expect, it } from "vitest";
import { pickNextActive } from "./useDocuments";
import type { LoadedDocument } from "../documents/types";

// pickNextActive only reads `.path`, so a bare {path} cast is enough for these cases.
const doc = (path: string) => ({ path }) as LoadedDocument;
const docs = (...paths: string[]) => paths.map(doc);

describe("pickNextActive (focus after closing the active tab)", () => {
  it("returns null when the last tab is closed", () => {
    expect(pickNextActive("a", docs("a"), [], [])).toBeNull();
  });

  it("prefers the most-recently-used still-open tab (MRU), not the neighbour", () => {
    // Tabs a,b,c,d in strip order; user visited b then d most recently. Closing the active d
    // should return to b (MRU), even though the spatial neighbour is c.
    const prev = docs("a", "b", "c", "d");
    const remaining = docs("a", "b", "c");
    expect(pickNextActive("d", prev, remaining, ["a", "c", "b", "d"])).toBe("b");
  });

  it("skips MRU entries that are no longer open", () => {
    // Most-recent history points at 'x' (already closed) then 'a'.
    const prev = docs("a", "b");
    const remaining = docs("a");
    expect(pickNextActive("b", prev, remaining, ["a", "x", "b"])).toBe("a");
  });

  it("falls back to the right neighbour when history is empty", () => {
    const prev = docs("a", "b", "c");
    const remaining = docs("a", "c");
    expect(pickNextActive("b", prev, remaining, [])).toBe("c");
  });

  it("falls back to the left neighbour when closing the last tab in the strip", () => {
    const prev = docs("a", "b", "c");
    const remaining = docs("a", "b");
    expect(pickNextActive("c", prev, remaining, [])).toBe("b");
  });

  it("never returns the tab being closed even if it tops the history", () => {
    const prev = docs("a", "b");
    const remaining = docs("a");
    // 'b' is most-recent but is the one closing; must pick 'a'.
    expect(pickNextActive("b", prev, remaining, ["a", "b"])).toBe("a");
  });
});
