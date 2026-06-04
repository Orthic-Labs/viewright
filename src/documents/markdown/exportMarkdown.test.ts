import { describe, expect, it } from "vitest";
import { markdownToHtml, markdownToPlainText } from "./exportMarkdown";

const SOURCE = `# Title

A **bold** paragraph with a [link](https://example.com).

- one
- two

\`\`\`js
const x = 1;
\`\`\`
`;

describe("markdown export", () => {
  it("renders a standalone HTML document with the source as a title", () => {
    const html = markdownToHtml(SOURCE, "notes");
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("<title>notes</title>");
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain("<pre>");
    expect(html).toContain("const x = 1");
  });

  it("escapes the title", () => {
    expect(markdownToHtml("hi", "a<b>&c")).toContain("<title>a&lt;b&gt;&amp;c</title>");
  });

  it("strips markdown to readable plain text", () => {
    const text = markdownToPlainText(SOURCE);
    expect(text).toContain("Title");
    expect(text).toContain("A bold paragraph with a link.");
    expect(text).not.toContain("**");
    expect(text).not.toContain("[link]");
  });
});
