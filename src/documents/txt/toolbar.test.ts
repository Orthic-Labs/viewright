import { describe, expect, it } from "vitest";
import { applyInlineWrap, applyLinkInsert } from "./TxtEditor";

// Regression guard for the Markdown toolbar link/image bug: the buttons used to emit ")(url)".
// Links/images now go through applyLinkInsert, which produces valid "[text](url)" and selects the
// "url" placeholder so the user types the real URL inline. Bold/italic/etc still use applyInlineWrap.
describe("applyLinkInsert (Markdown link/image)", () => {
  it("wraps the selection as a valid link and selects the url placeholder", () => {
    const r = applyLinkInsert("see foo here", 4, 7, "[");
    expect(r.value).toBe("see [foo](url) here");
    expect(r.value).not.toContain(")(url)");
    expect(r.value.slice(r.start, r.end)).toBe("url"); // url is selected for immediate typing
  });

  it("wraps the selection as a valid image", () => {
    const r = applyLinkInsert("cat", 0, 3, "![");
    expect(r.value).toBe("![cat](url)");
    expect(r.value.slice(r.start, r.end)).toBe("url");
  });

  it("uses placeholder text when nothing is selected", () => {
    expect(applyLinkInsert("", 0, 0, "[").value).toBe("[text](url)");
    expect(applyLinkInsert("", 0, 0, "![").value).toBe("![alt](url)");
  });
});

describe("applyInlineWrap (bold/italic/etc.)", () => {
  it("keeps leading/trailing whitespace outside the markers", () => {
    const r = applyInlineWrap("a  foo  b", 1, 8, "**", "**");
    expect(r.value).toBe("a  **foo**  b");
  });

  it("handles bold/italic wrapping", () => {
    expect(applyInlineWrap("x", 0, 1, "**", "**").value).toBe("**x**");
    expect(applyInlineWrap("x", 0, 1, "*", "*").value).toBe("*x*");
  });
});
