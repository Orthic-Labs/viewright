import { afterAll, describe, expect, it, vi } from "vitest";

// Separate file: the Oniguruma engine caches its WASM load for the lifetime of the module, so the
// failure path needs a fresh worker. See shikiHighlighter.fetchFallback.test.ts for a failed fetch.
const createJavaScriptRegexEngine = vi.hoisted(() => vi.fn());
vi.mock("shiki/engine/javascript", async (importOriginal) => {
  const actual = await importOriginal<typeof import("shiki/engine/javascript")>();
  createJavaScriptRegexEngine.mockImplementation(actual.createJavaScriptRegexEngine);
  return { ...actual, createJavaScriptRegexEngine };
});

import {
  SHIKI_DARK_THEME,
  SHIKI_LIGHT_THEME,
  ensureShikiLanguage,
  getShikiHighlighter,
} from "./shikiHighlighter";

describe("shared Shiki highlighter when the WASM cannot be instantiated", () => {
  // A 200 response whose bytes are not WebAssembly — what a mis-served asset looks like.
  const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2, 3, 4])));
  vi.stubGlobal("fetch", fetchMock);

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("falls back to the JavaScript regex engine and still highlights", async () => {
    const highlighter = await getShikiHighlighter();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(createJavaScriptRegexEngine).toHaveBeenCalledWith({ forgiving: true });
    const language = await ensureShikiLanguage(highlighter, "ts");
    expect(language).toBe("typescript");
    const html = highlighter.codeToHtml("const x = 1;", {
      lang: language ?? "text",
      themes: { light: SHIKI_LIGHT_THEME, dark: SHIKI_DARK_THEME },
      defaultColor: false,
    });
    expect(html).toContain("--shiki-light:#D73A49");
  });
});
