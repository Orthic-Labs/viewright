import { describe, expect, it } from "vitest";
import { bridgeScript } from "./html/htmlBridgeScript";
import { postInteractiveFindQuery } from "./html/htmlInteractiveProtocol";
import { computeFindMatches, FIND_COMPUTE_SOURCE, FIND_MAX_MATCHES } from "./findCompute";
import { mdxBridgeScript } from "./mdx/mdxBridgeScript";
import { postMdxFindQuery } from "./mdx/mdxProtocol";

const spans = (text: string, q: string, o = {}) =>
  computeFindMatches(text, q, o).matches.map((m) => text.slice(m.start, m.end));

describe("in-frame find engine", () => {
  it("keeps literal behaviour: case folding and whole word", () => {
    expect(spans("Cat cat concat", "cat")).toEqual(["Cat", "cat", "cat"]);
    expect(spans("Cat cat concat", "cat", { matchCase: true })).toEqual(["cat", "cat"]);
    expect(spans("Cat cat concat", "cat", { wholeWord: true })).toEqual(["Cat", "cat"]);
    expect(spans("a.c abc", "a.c")).toEqual(["a.c"]);
  });

  it("runs the query as a regular expression only when regex is set", () => {
    expect(spans("color colour", "colou?r", { regex: true })).toEqual(["color", "colour"]);
    expect(spans("color colour", "colou?r")).toEqual([]);
    expect(spans("Cat cat", "c.t", { regex: true })).toEqual(["Cat", "cat"]);
    expect(spans("Cat cat", "c.t", { regex: true, matchCase: true })).toEqual(["cat"]);
  });

  it("wraps whole-word regex with \b and cannot be re-balanced by a stray paren", () => {
    expect(spans("cat concat cats", "cat|cats", { regex: true, wholeWord: true })).toEqual([
      "cat",
      "cats",
    ]);
    const bad = computeFindMatches("ab", "a)(b", { regex: true, wholeWord: true });
    expect(bad).toEqual({ matches: [], invalid: true });
  });

  it("flags an invalid pattern and returns no matches", () => {
    expect(computeFindMatches("x (cat", "(cat", { regex: true })).toEqual({
      matches: [],
      invalid: true,
    });
  });

  it("skips zero-length matches and still terminates", () => {
    expect(spans("aaa", "x*", { regex: true })).toEqual([]);
    expect(spans("abxab", "x*", { regex: true })).toEqual(["x"]);
  });

  it("caps the number of matches", () => {
    const text = "a".repeat(FIND_MAX_MATCHES + 50);
    expect(computeFindMatches(text, "a", { regex: true }).matches).toHaveLength(FIND_MAX_MATCHES);
    expect(computeFindMatches(text, "a", {}).matches).toHaveLength(FIND_MAX_MATCHES);
  });
});

describe("regex option reaches the frames", () => {
  const capture = () => {
    const sent: unknown[] = [];
    const iframe = {
      contentWindow: { postMessage: (data: unknown) => sent.push(data) },
    } as unknown as HTMLIFrameElement;
    return { sent, iframe };
  };

  it("interactive HTML find message carries regex", () => {
    const { sent, iframe } = capture();
    postInteractiveFindQuery(iframe, "s", 1, "a+", { matchCase: false, wholeWord: false, regex: true });
    postInteractiveFindQuery(iframe, "s", 2, "a+", { matchCase: false, wholeWord: false });
    expect(sent.map((m) => (m as { regex: boolean }).regex)).toEqual([true, false]);
  });

  it("MDX find message carries regex", () => {
    const { sent, iframe } = capture();
    postMdxFindQuery(iframe, "s", 1, "a+", { matchCase: false, wholeWord: false, regex: true });
    expect((sent[0] as { regex: boolean }).regex).toBe(true);
  });

  it("both bridge scripts inline the shared engine and read data.regex", () => {
    for (const script of [bridgeScript("sid"), mdxBridgeScript("sid")]) {
      expect(script).toContain(FIND_COMPUTE_SOURCE);
      expect(script).toContain("regex: data.regex === true");
      expect(script).not.toContain("__VR_FIND_COMPUTE__");
    }
  });
});
