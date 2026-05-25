// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { sanitizeHtml, mdToSafeHtml } from "./ViewRightTextEditor";

// Guards the rich-TXT injection sink: a local .txt is parsed as Markdown (marked passes raw HTML
// through) and rendered into a contentEditable, and the clipboard can paste arbitrary HTML. Both
// routes go through sanitizeHtml/mdToSafeHtml. jsdom (not a lightweight DOM shim) backs the run so
// DOMPurify sanitizes against a real DOM, per DOMPurify's own testing guidance.
describe("rich TXT HTML sanitization", () => {
  it("strips <script> tags and their payload", () => {
    const out = sanitizeHtml('<p>hi</p><script>window.__pwned = 1;</script>');
    expect(out).not.toMatch(/<script/i);
    expect(out).not.toContain("__pwned");
    expect(out).toContain("hi");
  });

  it("strips inline event handlers", () => {
    const out = sanitizeHtml('<img src="x" onerror="window.__pwned=1">');
    expect(out).not.toMatch(/onerror/i);
    expect(out).not.toContain("__pwned");
  });

  it("removes <style> tags and inline style attributes (layout injection)", () => {
    const out = sanitizeHtml('<style>body{display:none}</style><p style="position:fixed;inset:0">x</p>');
    expect(out).not.toMatch(/<style/i);
    expect(out).not.toMatch(/style\s*=/i);
    expect(out).toContain("x");
  });

  it("removes <iframe>", () => {
    const out = sanitizeHtml('<iframe src="https://evil.example"></iframe><p>ok</p>');
    expect(out).not.toMatch(/<iframe/i);
    expect(out).toContain("ok");
  });

  it("neutralizes javascript: URLs", () => {
    const out = sanitizeHtml('<a href="javascript:window.__pwned=1">click</a>');
    expect(out).not.toMatch(/javascript:/i);
    expect(out).toContain("click");
  });

  it("does not throw on malformed HTML", () => {
    expect(() => sanitizeHtml("<p><b>unclosed <i>tags <script>oops")).not.toThrow();
    const out = sanitizeHtml("<p><b>unclosed <i>tags <script>oops");
    expect(out).not.toMatch(/<script/i);
  });

  it("preserves legitimate Markdown formatting", () => {
    const out = mdToSafeHtml("# Title\n\nSome **bold** and a [link](https://example.com).");
    expect(out).toMatch(/<h1[^>]*>Title<\/h1>/);
    expect(out).toMatch(/<strong>bold<\/strong>/);
    expect(out).toMatch(/<a href="https:\/\/example\.com"/);
  });

  it("sanitizes raw HTML embedded in a Markdown .txt (the file-open vector)", () => {
    const out = mdToSafeHtml("Hello\n\n<script>window.__pwned=1</script>\n\n<img src=x onerror=alert(1)>");
    expect(out).not.toMatch(/<script/i);
    expect(out).not.toMatch(/onerror/i);
    expect(out).toContain("Hello");
  });
});
