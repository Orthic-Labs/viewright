import { describe, expect, it } from "vitest";
import { sanitizeMarkdownHtml, isSafeUri } from "./sanitizeMarkdownHtml";

describe("sanitizeMarkdownHtml", () => {
  it("removes <script> blocks", () => {
    expect(sanitizeMarkdownHtml("<p>hi</p><script>alert(1)</script>")).toBe("<p>hi</p>");
  });

  it("removes <iframe> blocks", () => {
    expect(sanitizeMarkdownHtml('<iframe src="evil"></iframe>')).toBe("");
  });

  it("removes inline event handlers", () => {
    const out = sanitizeMarkdownHtml('<img src="x.png" onclick="alert(1)">');
    expect(out.includes("onclick")).toBe(false);
  });

  it("rewrites javascript: URIs", () => {
    const out = sanitizeMarkdownHtml('<a href="javascript:alert(1)">x</a>');
    expect(out.includes('href="#"')).toBe(true);
  });

  it("rewrites data:text/html URIs", () => {
    const out = sanitizeMarkdownHtml('<a href="data:text/html,<script>">x</a>');
    expect(out.includes('href="#"')).toBe(true);
  });

  it("preserves safe URIs", () => {
    const out = sanitizeMarkdownHtml('<a href="https://example.com">x</a>');
    expect(out.includes("https://example.com")).toBe(true);
  });

  it("respects safeMode=false to disable sanitization", () => {
    const html = "<script>alert(1)</script>";
    expect(sanitizeMarkdownHtml(html, { safeMode: false })).toBe(html);
  });
});

describe("isSafeUri", () => {
  it("accepts https", () => {
    expect(isSafeUri("https://example.com")).toBe(true);
  });
  it("accepts mailto", () => {
    expect(isSafeUri("mailto:x@y.com")).toBe(true);
  });
  it("rejects javascript:", () => {
    expect(isSafeUri("javascript:alert(1)")).toBe(false);
  });
  it("rejects data:text/html", () => {
    expect(isSafeUri("data:text/html,foo")).toBe(false);
  });
});
