import { describe, expect, it } from "vitest";
import { buildMarkdownStandaloneHtml } from "./markdownStandaloneHtml";

describe("buildMarkdownStandaloneHtml", () => {
  it("escapes metadata & emits a scriptless strict CSP shell", () => {
    const html = buildMarkdownStandaloneHtml({
      fragment: "<article><p>Hello</p></article>",
      title: '<img src=x onerror="boom">',
      language: 'en" onload="boom',
    });
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("&lt;img src=x onerror=&quot;boom&quot;&gt;");
    expect(html).not.toMatch(/<script\b/i);
  });
});
