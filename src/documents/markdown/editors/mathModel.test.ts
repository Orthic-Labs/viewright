import { describe, expect, it } from "vitest";
import { parseMarkdownMath, stringifyMarkdownMath, setMathValue } from "./mathModel";

describe("parseMarkdownMath", () => {
  it("parses inline math", () => {
    const model = parseMarkdownMath("$x$", 0, 3);
    expect(model?.mode).toBe("inline");
    expect(model?.value).toBe("x");
  });

  it("parses block math", () => {
    const model = parseMarkdownMath("$$x + y$$", 0, 9);
    expect(model?.mode).toBe("block");
    expect(model?.value).toBe("x + y");
  });

  it("returns null for non-math input", () => {
    expect(parseMarkdownMath("hello", 0, 5)).toBeNull();
  });
});

describe("stringifyMarkdownMath", () => {
  it("round-trips inline math", () => {
    const model = parseMarkdownMath("$x$", 0, 3)!;
    expect(stringifyMarkdownMath(model)).toBe("$x$");
  });

  it("round-trips block math", () => {
    const model = parseMarkdownMath("$$x$$", 0, 5)!;
    expect(stringifyMarkdownMath(model)).toBe("$$x$$\n");
  });
});

describe("setMathValue", () => {
  it("replaces the value", () => {
    const model = parseMarkdownMath("$x$", 0, 3)!;
    const updated = setMathValue(model, "y");
    expect(stringifyMarkdownMath(updated)).toBe("$y$");
  });
});
