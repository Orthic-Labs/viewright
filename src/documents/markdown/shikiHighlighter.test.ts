import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  SHIKI_DARK_THEME,
  SHIKI_LIGHT_THEME,
  ensureShikiLanguage,
  getShikiHighlighter,
  resolveShikiLanguage,
} from "./shikiHighlighter";

const onigWasm = readFileSync(createRequire(import.meta.url).resolve("shiki/onig.wasm"));

describe("resolveShikiLanguage", () => {
  it("maps ids and Shiki aliases to curated grammars", () => {
    expect(resolveShikiLanguage("typescript")).toBe("typescript");
    expect(resolveShikiLanguage(" TS ")).toBe("typescript");
    expect(resolveShikiLanguage("js")).toBe("javascript");
    expect(resolveShikiLanguage("sh")).toBe("shellscript");
    expect(resolveShikiLanguage("yml")).toBe("yaml");
    expect(resolveShikiLanguage("py")).toBe("python");
    expect(resolveShikiLanguage("rs")).toBe("rust");
    expect(resolveShikiLanguage("c++")).toBe("cpp");
    expect(resolveShikiLanguage("dockerfile")).toBe("docker");
    for (const added of ["rust", "go", "swift", "kotlin"]) {
      expect(resolveShikiLanguage(added)).toBe(added);
    }
  });

  it("treats plain-text names as text and everything else as unknown", () => {
    expect(resolveShikiLanguage("text")).toBe("text");
    expect(resolveShikiLanguage("plaintext")).toBe("text");
    expect(resolveShikiLanguage("vue-vine")).toBeNull();
    expect(resolveShikiLanguage("not-a-real-language")).toBeNull();
    expect(resolveShikiLanguage("constructor")).toBeNull();
    expect(resolveShikiLanguage("")).toBeNull();
  });
});

describe("shared Shiki highlighter", () => {
  const fetchMock = vi.fn(async () => new Response(onigWasm));

  beforeAll(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("is one lazily created instance that loads the Oniguruma WASM asset", async () => {
    const first = getShikiHighlighter();
    expect(getShikiHighlighter()).toBe(first);
    const highlighter = await first;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(highlighter.getLoadedThemes().sort()).toEqual([SHIKI_DARK_THEME, SHIKI_LIGHT_THEME]);
  });

  it("highlights aliased languages with both themes", async () => {
    const highlighter = await getShikiHighlighter();
    const language = await ensureShikiLanguage(highlighter, "rs");
    expect(language).toBe("rust");
    const html = highlighter.codeToHtml("fn main() { let x = 1; }", {
      lang: language ?? "text",
      themes: { light: SHIKI_LIGHT_THEME, dark: SHIKI_DARK_THEME },
      defaultColor: false,
    });
    expect(html).toContain("--shiki-light:#D73A49");
    expect(html).toContain("--shiki-dark:#F97583");
  });

  it("returns null for unknown languages without loading a grammar", async () => {
    const highlighter = await getShikiHighlighter();
    const loaded = highlighter.getLoadedLanguages().length;
    await expect(ensureShikiLanguage(highlighter, "vue-vine")).resolves.toBeNull();
    await expect(ensureShikiLanguage(highlighter, "text")).resolves.toBe("text");
    expect(highlighter.getLoadedLanguages()).toHaveLength(loaded);
  });
});
