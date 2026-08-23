import { describe, expect, it } from "vitest";
import {
  parseCodeFenceSource,
  serializeCodeFence,
  longestFenceRun,
  codeFenceInfoString,
} from "./codeFenceModel";

describe("parseCodeFenceSource", () => {
  it("parses a backtick fence with language and meta", () => {
    const parsed = parseCodeFenceSource("```ts {meta}\nconst x = 1;\n```");
    expect(parsed).not.toBeNull();
    expect(parsed?.fenceChar).toBe("`");
    expect(parsed?.fenceLength).toBe(3);
    expect(parsed?.language).toBe("ts");
    expect(parsed?.meta).toBe("{meta}");
    expect(parsed?.content).toBe("const x = 1;");
    expect(parsed?.trailingNewline).toBe(true);
    expect(parsed?.infoFrom).toBe(3);
    expect(parsed?.infoTo).toBe(12);
    expect(parsed?.contentFrom).toBe(13);
    expect(parsed?.contentTo).toBe(25);
  });

  it("parses a tilde fence and preserves fence indentation", () => {
    const parsed = parseCodeFenceSource(" ~~~js\nconsole.log(1)\n~~~\n");
    expect(parsed?.fenceChar).toBe("~");
    expect(parsed?.fenceLength).toBe(3);
    expect(parsed?.fenceIndent).toBe(" ");
    expect(parsed?.language).toBe("js");
    expect(parsed?.content).toBe("console.log(1)");
  });

  it("parses multi-line content and blank trailing lines", () => {
    const parsed = parseCodeFenceSource("```ts\nconst x = 1;\n\nconst y = 2;\n```");
    expect(parsed?.content).toBe("const x = 1;\n\nconst y = 2;");
    expect(parsed?.contentTo).toBe(parsed!.contentFrom + parsed!.content.length);
  });

  it("parses an empty fence", () => {
    const parsed = parseCodeFenceSource("```ts\n```");
    expect(parsed?.content).toBe("");
    expect(parsed?.contentFrom).toBe(6);
    expect(parsed?.contentTo).toBe(6);
  });

  it("returns null for indented code (no fence)", () => {
    expect(parseCodeFenceSource("    indented code\n    line two")).toBeNull();
  });

  it("returns null for an unterminated fence", () => {
    expect(parseCodeFenceSource("```ts\nconst x = 1;")).toBeNull();
  });

  it("returns null for a closing fence shorter than the opening", () => {
    expect(parseCodeFenceSource("````ts\nconst x = 1;\n```")).toBeNull();
  });

  it("supports a closing fence longer than the opening", () => {
    const parsed = parseCodeFenceSource("```ts\nconst x = 1;\n````");
    expect(parsed?.content).toBe("const x = 1;");
  });

  it("preserves an empty language with a bare info line", () => {
    const parsed = parseCodeFenceSource("```\nplain\n```");
    expect(parsed?.language).toBe("");
    expect(parsed?.meta).toBe("");
    expect(parsed?.content).toBe("plain");
  });
});

describe("serializeCodeFence", () => {
  it("round-trips a typical fence byte-for-byte", () => {
    const source = "```ts {meta}\nconst x = 1;\n\nconst y = 2;\n```";
    const parsed = parseCodeFenceSource(source);
    expect(
      serializeCodeFence({
        language: parsed!.language,
        meta: parsed!.meta,
        fenceChar: parsed!.fenceChar,
        fenceLength: parsed!.fenceLength,
        fenceIndent: parsed!.fenceIndent,
        openingSuffix: parsed!.openingSuffix,
        content: parsed!.content,
      }),
    ).toBe(source);
  });

  it("widens the fence when content contains a closing sequence", () => {
    const serialized = serializeCodeFence({
      language: "ts",
      meta: "",
      fenceChar: "`",
      fenceLength: 3,
      fenceIndent: "",
      openingSuffix: "\n",
      content: "const s = ```ts;\n```",
    });
    expect(serialized).toContain("````ts");
  });

  it("keeps a longer authored fence length", () => {
    const serialized = serializeCodeFence({
      language: "ts",
      meta: "",
      fenceChar: "`",
      fenceLength: 4,
      fenceIndent: "",
      openingSuffix: "\n",
      content: "const x = 1;",
    });
    expect(serialized.startsWith("````ts\n"));
  });
});

describe("longestFenceRun", () => {
  it("finds the longest backtick run per line", () => {
    expect(longestFenceRun("a`b\n```\n````", "`")).toBe(4);
    expect(longestFenceRun("no fences", "`")).toBe(0);
  });

  it("ignores inline fence characters that cannot close a fenced block", () => {
    expect(longestFenceRun("const value = ` ``` `;", "`")).toBe(0);
  });
});

describe("codeFenceInfoString", () => {
  it("joins language and meta with a single space", () => {
    expect(codeFenceInfoString("ts", "")).toBe("ts");
    expect(codeFenceInfoString("ts", "{meta}")).toBe("ts {meta}");
  });
});
