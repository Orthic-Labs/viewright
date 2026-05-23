import { describe, expect, it } from "vitest";
import { applyInlineWrap } from "./TxtEditor";

// Regression guard for the Markdown toolbar link/image bug: the buttons used to emit ")(url)",
// producing "[text)(url)" instead of valid "[text](url)". Toolbar and the Ctrl+K shortcut share
// applyInlineWrap, so testing it covers both. (Ctrl+K and the link button both pass "[", "](url)".)
describe("applyInlineWrap (Markdown toolbar/shortcut)", () => {
  it("wraps a selection as a valid Markdown link", () => {
    const r = applyInlineWrap("see foo here", 4, 7, "[", "](url)");
    expect(r.value).toBe("see [foo](url) here");
    expect(r.value).not.toContain(")(url)");
  });

  it("wraps a selection as a valid Markdown image", () => {
    const r = applyInlineWrap("cat", 0, 3, "![", "](url)");
    expect(r.value).toBe("![cat](url)");
  });

  it("inserts an empty link with caret between brackets when nothing is selected", () => {
    const r = applyInlineWrap("", 0, 0, "[", "](url)");
    expect(r.value).toBe("[](url)");
    expect(r.start).toBe(1); // caret sits just after "["
    expect(r.end).toBe(1);
  });

  it("keeps leading/trailing whitespace outside the markers", () => {
    const r = applyInlineWrap("a  foo  b", 1, 8, "**", "**");
    expect(r.value).toBe("a  **foo**  b");
  });

  it("handles bold/italic wrapping", () => {
    expect(applyInlineWrap("x", 0, 1, "**", "**").value).toBe("**x**");
    expect(applyInlineWrap("x", 0, 1, "*", "*").value).toBe("*x*");
  });
});
