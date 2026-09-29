import { afterAll, describe, expect, it, vi } from "vitest";

// Separate file: the Oniguruma engine caches its WASM load for the lifetime of the module.
const createJavaScriptRegexEngine = vi.hoisted(() => vi.fn());
vi.mock("shiki/engine/javascript", async (importOriginal) => {
  const actual = await importOriginal<typeof import("shiki/engine/javascript")>();
  createJavaScriptRegexEngine.mockImplementation(actual.createJavaScriptRegexEngine);
  return { ...actual, createJavaScriptRegexEngine };
});

import { ensureShikiLanguage, getShikiHighlighter } from "./shikiHighlighter";

describe("shared Shiki highlighter when the WASM asset fails to load", () => {
  const fetchMock = vi.fn(async () => new Response("missing", { status: 404 }));
  vi.stubGlobal("fetch", fetchMock);

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("falls back to the JavaScript regex engine instead of failing", async () => {
    const highlighter = await getShikiHighlighter();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(createJavaScriptRegexEngine).toHaveBeenCalledTimes(1);
    await expect(ensureShikiLanguage(highlighter, "py")).resolves.toBe("python");
    const tokens = highlighter.codeToTokensBase("def f(): pass", {
      lang: "python",
      theme: "github-light",
    });
    expect(tokens.flat().some((token) => token.color === "#D73A49")).toBe(true);
  });
});
