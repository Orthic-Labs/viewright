import { describe, it, expect } from "vitest";
import { findLiteralMatches } from "./searchUtils";

describe("findLiteralMatches options", () => {
  const text = "The cat scattered the CATs; concatenate Cat.";

  it("is case-insensitive by default", () => {
    // cat, scattered's 'cat', CATs' 'CAT', concatenate's 'cat', Cat
    expect(findLiteralMatches(text, "cat").length).toBe(5);
  });

  it("matchCase only matches exact case", () => {
    // lowercase "cat": standalone "cat", s(cat)tered, con(cat)enate = 3
    expect(findLiteralMatches(text, "cat", { matchCase: true }).length).toBe(3);
    expect(
      findLiteralMatches(text, "CAT", { matchCase: true }).map((m) => text.slice(m.start, m.end)),
    ).toEqual(["CAT"]);
  });

  it("wholeWord requires non-word boundaries on both sides", () => {
    // Only standalone "cat"/"CAT"/"Cat" words: "cat" (1), "CATs" is not whole (followed by 's'),
    // "scattered"/"concatenate" embedded → excluded, "Cat." (trailing '.') → whole.
    const m = findLiteralMatches(text, "cat", { wholeWord: true }).map((x) => `${x.start}`);
    // matches: index of standalone "cat" and "Cat"
    expect(m.length).toBe(2);
  });

  it("matchCase + wholeWord together", () => {
    expect(findLiteralMatches(text, "Cat", { matchCase: true, wholeWord: true }).length).toBe(1);
    expect(findLiteralMatches(text, "cat", { matchCase: true, wholeWord: true }).length).toBe(1);
  });

  it("empty query yields no matches", () => {
    expect(findLiteralMatches(text, "")).toEqual([]);
  });

  it("returns correct offsets", () => {
    const m = findLiteralMatches("abXYab", "ab");
    expect(m).toEqual([
      { start: 0, end: 2 },
      { start: 4, end: 6 },
    ]);
  });
});
