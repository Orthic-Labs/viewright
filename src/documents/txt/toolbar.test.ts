import { describe, expect, it, vi } from "vitest";
import { applyInlineWrap, buildImageEmbed, buildMarkdownLink } from "./TxtEditor";

vi.mock("../../app/documentPrinting", () => ({ printDocumentContent: vi.fn() }));

// Links/images now go through the Display-text+Address dialog; buildMarkdownLink turns those into a
// valid Markdown token (never the old malformed ")(url)"). Bold/italic/etc still use applyInlineWrap.
describe("buildMarkdownLink (link/image dialog)", () => {
  it("builds a valid Markdown link", () => {
    const md = buildMarkdownLink("[", "Example", "https://example.com");
    expect(md).toBe("[Example](https://example.com)");
    expect(md).not.toContain(")(");
  });

  it("builds a valid Markdown image", () => {
    expect(buildMarkdownLink("![", "logo", "/img/logo.png")).toBe("![logo](/img/logo.png)");
  });

  it("falls back to a sensible label when display text is empty", () => {
    expect(buildMarkdownLink("[", "", "https://x.com")).toBe("[link](https://x.com)");
    expect(buildMarkdownLink("![", "", "https://x.com/i.png")).toBe(
      "![image](https://x.com/i.png)",
    );
  });
});

// Pasting an image embeds it as a self-contained base64 data URI — Markdown image token or an HTML
// <img>. Plain-text paste isn't handled here (no image syntax).
describe("buildImageEmbed (paste-to-embed)", () => {
  const dataUrl = "data:image/png;base64,iVBORw0KGgo=";
  it("embeds Markdown as a data-URI image token", () => {
    expect(buildImageEmbed("markdown", dataUrl)).toBe(`![](${dataUrl})`);
  });
  it("embeds HTML as a data-URI <img>", () => {
    expect(buildImageEmbed("html", dataUrl)).toBe(`<img src="${dataUrl}" alt="" />`);
  });
  it("keeps the data URI self-contained (no external reference)", () => {
    expect(buildImageEmbed("markdown", dataUrl)).toContain("base64,");
    expect(buildImageEmbed("markdown", dataUrl)).not.toMatch(/https?:|\.png|\.\//);
  });
});

describe("applyInlineWrap (bold/italic/etc.)", () => {
  it("keeps leading/trailing whitespace outside the markers", () => {
    const r = applyInlineWrap("a  foo  b", 1, 8, "**", "**");
    expect(r.value).toBe("a  **foo**  b");
  });

  it("handles bold/italic wrapping", () => {
    expect(applyInlineWrap("x", 0, 1, "**", "**").value).toBe("**x**");
    expect(applyInlineWrap("x", 0, 1, "*", "*").value).toBe("*x*");
  });
});
