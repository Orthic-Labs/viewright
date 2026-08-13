import { describe, expect, it } from "vitest";
import { markdownNodeKey } from "./renderNodes";

describe("markdownNodeKey", () => {
  it("uses mdast source offsets and has a deterministic synthetic fallback", () => {
    expect(
      markdownNodeKey(
        { type: "paragraph", position: { start: { offset: 10 }, end: { offset: 20 } } },
        3,
      ),
    ).toBe("paragraph:10:20");
    expect(markdownNodeKey({ type: "text" }, 3)).toBe("text:synthetic:3");
  });
});
