import { describe, expect, it } from "vitest";
import {
  parseMarkdownCodeBlock,
  stringifyMarkdownCodeBlock,
  setCodeBlockLanguage,
  setCodeBlockContent,
} from "./codeBlockModel";

const SAMPLE = "```ts\nconst x = 1;\n```\n";

describe("parseMarkdownCodeBlock", () => {
  it("parses a basic code block", () => {
    const model = parseMarkdownCodeBlock(SAMPLE, 0, SAMPLE.length);
    expect(model?.language).toBe("ts");
    expect(model?.content).toBe("const x = 1;");
  });

  it("returns null when the source is not a code block", () => {
    expect(parseMarkdownCodeBlock("paragraph", 0, 9)).toBeNull();
  });

  it("preserves meta strings (e.g. line-highlight syntax)", () => {
    const source = "```ts {1-2}\nconst x = 1;\n```\n";
    const model = parseMarkdownCodeBlock(source, 0, source.length);
    expect(model?.meta).toBe("{1-2}");
  });

  it("parses tilde fences, including malformed/unterminated ones", () => {
    const source = "~~~ts\nconst x = 1;\n~~~\n";
    const model = parseMarkdownCodeBlock(source, 0, source.length);
    expect(model).toMatchObject({ style: "fenced", fenceChar: "~", fenceLength: 3 });
    expect(stringifyMarkdownCodeBlock(setCodeBlockContent(model!, "const y = 2;"))).toBe(
      "~~~ts\nconst y = 2;\n~~~\n",
    );
    const unterminated = parseMarkdownCodeBlock("~~~ts\nconst x = 1;\n", 0, 20);
    expect(unterminated?.closingFence).toBeNull();
    expect(unterminated?.content).toBe("const x = 1;");
  });

  it("keeps indented code byte-exact until edited, then preserves indentation", () => {
    const source = "    first\n      second\n";
    const model = parseMarkdownCodeBlock(source, 0, source.length)!;
    expect(model.style).toBe("indented");
    expect(stringifyMarkdownCodeBlock(model)).toBe(source);
    const edited = setCodeBlockContent(model, "Xfirst\n  second");
    expect(stringifyMarkdownCodeBlock(edited)).toBe("    Xfirst\n      second\n");
  });
});

describe("stringifyMarkdownCodeBlock", () => {
  it("round-trips a parsed block", () => {
    const model = parseMarkdownCodeBlock(SAMPLE, 0, SAMPLE.length)!;
    expect(stringifyMarkdownCodeBlock(model)).toBe(SAMPLE);
  });
});

describe("setCodeBlockLanguage", () => {
  it("replaces the language", () => {
    const model = parseMarkdownCodeBlock(SAMPLE, 0, SAMPLE.length)!;
    const updated = setCodeBlockLanguage(model, "js");
    expect(stringifyMarkdownCodeBlock(updated).startsWith("```js\n")).toBe(true);
  });
});

describe("setCodeBlockContent", () => {
  it("replaces the content", () => {
    const model = parseMarkdownCodeBlock(SAMPLE, 0, SAMPLE.length)!;
    const updated = setCodeBlockContent(model, "let y = 2;");
    expect(stringifyMarkdownCodeBlock(updated)).toContain("let y = 2;");
  });
});
