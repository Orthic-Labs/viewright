import { describe, expect, it } from "vitest";
import { parseMarkdownMermaid, stringifyMarkdownMermaid, setMermaidContent } from "./mermaidModel";

const SAMPLE = "```mermaid\ngraph TD; A-->B;\n```\n";

describe("parseMarkdownMermaid", () => {
  it("parses a basic Mermaid block", () => {
    const model = parseMarkdownMermaid(SAMPLE, 0, SAMPLE.length);
    expect(model?.content).toBe("graph TD; A-->B;");
  });

  it("returns null for a non-mermaid fence", () => {
    expect(parseMarkdownMermaid("```ts\nx\n```\n", 0, 11)).toBeNull();
  });

  it("keeps tilde Mermaid on protected Mermaid route", () => {
    const source = "~~~mermaid\ngraph TD; A-->B;\n~~~\n";
    const model = parseMarkdownMermaid(source, 0, source.length);
    expect(model?.fenceChar).toBe("~");
    expect(stringifyMarkdownMermaid(setMermaidContent(model!, "graph LR; B-->C;"))).toBe(
      "~~~mermaid\ngraph LR; B-->C;\n~~~\n",
    );
  });
});

describe("stringifyMarkdownMermaid", () => {
  it("round-trips a parsed block", () => {
    const model = parseMarkdownMermaid(SAMPLE, 0, SAMPLE.length)!;
    expect(stringifyMarkdownMermaid(model)).toBe(SAMPLE);
  });
});

describe("setMermaidContent", () => {
  it("replaces the content", () => {
    const model = parseMarkdownMermaid(SAMPLE, 0, SAMPLE.length)!;
    const updated = setMermaidContent(model, "graph LR; B-->C;");
    expect(updated.content).toBe("graph LR; B-->C;");
  });
});
