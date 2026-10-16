// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { isSafeUri, sanitizeMarkdownHtml } from "./sanitizeMarkdownHtml";

describe("sanitizeMarkdownHtml", () => {
  it("strips script, iframe, form and svg elements", () => {
    const out = sanitizeMarkdownHtml(
      '<p>a</p><script>alert(1)</script><iframe src="https://x"></iframe><form><input></form><svg onload="x()"></svg>',
    );
    expect(out).toBe("<p>a</p>");
  });
  it("strips event handlers and inline style", () => {
    const out = sanitizeMarkdownHtml('<p onclick="x()" style="background:url(javascript:1)" onmouseover="y()">t</p>');
    expect(out).toBe("<p>t</p>");
  });
  it("strips javascript:, vbscript:, data: and smuggled hrefs", () => {
    for (const href of ["javascript:alert(1)", "JaVa\tScRiPt:alert(1)", "vbscript:x", "data:text/html,<b>", "//evil.test/x"]) {
      const out = sanitizeMarkdownHtml(`<a href="${href}">l</a>`);
      expect(out).not.toContain("href");
    }
  });
  it("keeps allowed markup and safe links", () => {
    const out = sanitizeMarkdownHtml(
      '<details><summary>s</summary><table><tr><td>c</td></tr></table></details><a href="https://example.com/x">l</a><a href="#top">h</a>',
    );
    expect(out).toContain("<details><summary>s</summary>");
    expect(out).toContain("<td>c</td>");
    expect(out).toContain('href="https://example.com/x"');
    expect(out).toContain('href="#top"');
    expect(out).toContain('rel="noopener noreferrer"');
  });
  it("brokers local images and removes remote or forged ones", () => {
    const out = sanitizeMarkdownHtml(
      '<img src="assets/a.png" alt="a"><img src="https://x/y.png"><img src="/etc/p"><img src="data:image/png;base64,AA"><img data-vr-local-src="secret.png">',
    );
    expect(out).toContain('data-vr-local-src="assets/a.png"');
    expect(out).not.toContain(' src=');
    expect(out).not.toContain("secret.png");
    expect(out.match(/<img/g)?.length).toBe(1);
  });
  it("isSafeUri classifies schemes", () => {
    expect(isSafeUri("mailto:a@b.c")).toBe(true);
    expect(isSafeUri("docs/a.md")).toBe(true);
    expect(isSafeUri("javascript:1")).toBe(false);
    expect(isSafeUri("file:///etc/passwd")).toBe(false);
    expect(isSafeUri("")).toBe(false);
  });
});
