// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { smartPaste, sanitizeHtml } from "./smartPaste";
import {
  DEFAULT_MARKDOWN_ASSET_SETTINGS,
  type MarkdownAssetSettings,
} from "./markdownAssetSettings";

const settings: MarkdownAssetSettings = DEFAULT_MARKDOWN_ASSET_SETTINGS;

describe("sanitizeHtml", () => {
  it("removes MsoNormal class", () => {
    const out = sanitizeHtml('<p class="MsoNormal">hi</p>', settings);
    expect(out).toBe("<p>hi</p>");
  });

  it("collapses <b> to **", () => {
    const out = sanitizeHtml("<b>bold</b>", settings);
    expect(out).toBe("**bold**");
  });

  it("collapses <i> to *", () => {
    const out = sanitizeHtml("<i>italic</i>", settings);
    expect(out).toBe("*italic*");
  });

  it("strips spans and inline style", () => {
    const out = sanitizeHtml('<span style="color: red;">x</span>', settings);
    expect(out).toBe("x");
  });
});

describe("smartPaste", () => {
  it("uses plain-text paste when HTML is empty", async () => {
    const result = await smartPaste({
      html: "",
      text: "hello world",
      documentBasename: "doc",
      settings,
      insertAt: 0,
      resolveAssetPath: () => null,
    });
    expect(result.edits).toHaveLength(1);
    expect(result.edits[0]!.insert).toBe("hello world");
    expect(result.assetRequests).toHaveLength(0);
  });

  it("falls back to plain text when smartPasteEnabled is false", async () => {
    const result = await smartPaste({
      html: "<b>x</b>",
      text: "x",
      documentBasename: "doc",
      settings: { ...settings, smartPasteEnabled: false },
      insertAt: 0,
      resolveAssetPath: () => null,
    });
    expect(result.edits[0]!.insert).toBe("x");
  });

  it("converts a paragraph into Markdown", async () => {
    const result = await smartPaste({
      html: "<p>Hello <b>world</b></p>",
      text: "Hello world",
      documentBasename: "doc",
      settings,
      insertAt: 5,
      resolveAssetPath: () => null,
    });
    expect(result.edits[0]!.insert).toContain("Hello **world**");
    expect(result.edits[0]!.from).toBe(5);
  });

  it("converts attributed clipboard documents without leaking HTML", async () => {
    const result = await smartPaste({
      html: '<html><body><!--StartFragment--><h1 dir="ltr">Final shape</h1><h2 dir="ltr">Correction first</h2><p dir="ltr">You are <strong>right</strong>.</p><!--EndFragment--></body></html>',
      text: "Final shape\nCorrection first\nYou are right.",
      documentBasename: "doc",
      settings,
      insertAt: 0,
      resolveAssetPath: () => null,
    });
    expect(result.edits[0]!.insert).toBe(
      "# Final shape\n\n## Correction first\n\nYou are **right**.",
    );
    expect(result.edits[0]!.insert).not.toContain("<html>");
  });

  it("prefers original Markdown when rendered HTML is also present", async () => {
    const result = await smartPaste({
      html: "<h1>Heading</h1><p>Body</p>",
      text: "# Heading\n\n**Body**",
      documentBasename: "doc",
      settings,
      insertAt: 0,
      resolveAssetPath: () => null,
    });
    expect(result.edits[0]!.insert).toBe("# Heading\n\n**Body**");
  });

  it("converts a table into Markdown", async () => {
    const html = "<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>";
    const result = await smartPaste({
      html,
      text: "",
      documentBasename: "doc",
      settings,
      insertAt: 0,
      resolveAssetPath: () => null,
    });
    expect(result.edits[0]!.insert).toContain("| A | B |");
    expect(result.edits[0]!.insert).toContain("| 1 | 2 |");
    expect(result.edits[0]!.insert).toContain("---");
  });

  it("queues data: URL images as asset requests", async () => {
    const png =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+P+/HgAFhAJ/wlseKgAAAABJRU5ErkJggg==";
    const html = `<p><img src="${png}" alt="hi"></p>`;
    const result = await smartPaste({
      html,
      text: "hi",
      documentBasename: "doc",
      settings,
      insertAt: 0,
      resolveAssetPath: () => null,
    });
    expect(result.assetRequests).toHaveLength(1);
    expect(result.assetRequests[0]!.mimeKind).toBe("png");
    expect(result.edits[0]!.insert).toContain("__PENDING_ASSET__");
  });

  it("substitutes pending asset paths via resolveAssetPath", async () => {
    const png =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+P+/HgAFhAJ/wlseKgAAAABJRU5ErkJggg==";
    const html = `<p><img src="${png}" alt="hi"></p>`;
    const result = await smartPaste({
      html,
      text: "hi",
      documentBasename: "doc",
      settings,
      insertAt: 0,
      resolveAssetPath: () => "img-foo.png",
    });
    expect(result.edits[0]!.insert).toContain("img-foo.png");
    expect(result.edits[0]!.insert).not.toContain("__PENDING_ASSET__");
  });
});
