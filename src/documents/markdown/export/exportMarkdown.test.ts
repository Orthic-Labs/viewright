import { describe, expect, it } from "vitest";
import { exportMarkdown, stripMarkdown, countWords, snapshotToJson } from "./exportMarkdown";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";

function snapshotFor(source: string) {
  const core = MarkdownDocumentCore.create({
    documentId: "t",
    initialLogicalSource: source,
  });
  return core.snapshot();
}

describe("exportMarkdown — modes", () => {
  it("plain-text strips formatting", () => {
    const out = exportMarkdown(snapshotFor("# Title\n\n**bold** and *italic*"), "plain-text");
    expect(out.text).toBe("Title bold and italic");
    expect(out.wordCount).toBe(4);
  });

  it("word-count returns 0 for empty input", () => {
    const out = exportMarkdown(snapshotFor(""), "word-count");
    expect(out.wordCount).toBe(0);
  });

  it("snippet truncates and reports truncation", () => {
    const long = "x".repeat(500);
    const out = exportMarkdown(snapshotFor(long), "snippet", { maxChars: 50 });
    expect(out.text.length).toBe(50);
    expect(out.truncated).toBe(true);
  });

  it("preview mode returns the source verbatim", () => {
    const out = exportMarkdown(snapshotFor("# Title\n"), "preview");
    expect(out.text).toBe("# Title\n");
  });
});

describe("stripMarkdown", () => {
  it("removes fenced code", () => {
    expect(stripMarkdown("Hello\n```ts\nconst x = 1;\n```\nWorld")).toBe("Hello World");
  });
  it("removes inline code", () => {
    expect(stripMarkdown("Use `foo` for that")).toBe("Use foo for that");
  });
  it("replaces links with their text", () => {
    expect(stripMarkdown("See [the docs](https://x.com)")).toBe("See the docs");
  });
});

describe("countWords", () => {
  it("counts words", () => {
    expect(countWords("hello world foo bar")).toBe(4);
  });
  it("returns 0 for whitespace-only", () => {
    expect(countWords("   \n  \t")).toBe(0);
  });
});

describe("snapshotToJson", () => {
  it("returns valid JSON with expected fields", () => {
    const snap = snapshotFor("hello");
    const json = snapshotToJson(snap);
    const parsed = JSON.parse(json);
    expect(parsed.logicalSource).toBe("hello");
    expect(typeof parsed.revision).toBe("number");
    expect(typeof parsed.nodeCount).toBe("number");
  });
});
