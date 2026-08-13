// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { buildPreviewHtml, isLocalRelative, dirOf, joinRel } from "./htmlInline";
import { readRelativeAsset } from "../../state/tauriBridge";

vi.mock("../../state/tauriBridge", () => ({
  readRelativeAsset: vi.fn(async () => null),
}));

describe("isLocalRelative", () => {
  it("accepts relative local refs", () => {
    expect(isLocalRelative("assets/site.css")).toBe(true);
    expect(isLocalRelative("img/logo.png")).toBe(true);
    expect(isLocalRelative("./style.css")).toBe(true);
    expect(isLocalRelative("../shared/a.css")).toBe(true); // Rust containment-check rejects escapes
  });
  it("rejects schemes, protocol-relative, root-absolute, anchors, queries, empty", () => {
    expect(isLocalRelative("https://x.com/a.css")).toBe(false);
    expect(isLocalRelative("http://x/a.css")).toBe(false);
    expect(isLocalRelative("data:image/png;base64,AAAA")).toBe(false);
    expect(isLocalRelative("mailto:a@b.com")).toBe(false);
    expect(isLocalRelative("//cdn/a.css")).toBe(false);
    expect(isLocalRelative("/root/a.css")).toBe(false);
    expect(isLocalRelative("#frag")).toBe(false);
    expect(isLocalRelative("?q=1")).toBe(false);
    expect(isLocalRelative("")).toBe(false);
    expect(isLocalRelative(null)).toBe(false);
    expect(isLocalRelative(undefined)).toBe(false);
  });
});

describe("dirOf", () => {
  it("returns the directory portion", () => {
    expect(dirOf("assets/site.css")).toBe("assets");
    expect(dirOf("a/b/c.css")).toBe("a/b");
    expect(dirOf("site.css")).toBe("");
    expect(dirOf("assets/site.css?v=2")).toBe("assets"); // ignores query/frag
  });
});

describe("joinRel", () => {
  it("joins base dir and ref, stripping query/frag", () => {
    expect(joinRel("assets", "fonts/x.woff2")).toBe("assets/fonts/x.woff2");
    expect(joinRel("", "site.css")).toBe("site.css");
    expect(joinRel("assets", "bg.png?v=2")).toBe("assets/bg.png");
    expect(joinRel("assets", "icon.svg#a")).toBe("assets/icon.svg");
  });
});

describe("buildPreviewHtml", () => {
  it("preserves remote stylesheets and images for browser-faithful previews", async () => {
    const html = await buildPreviewHtml(
      `<html><head><link rel="stylesheet" href="https://cdn.example.com/site.css"></head><body><img src="https://cdn.example.com/photo.jpg"></body></html>`,
      "D:\\site\\index.html",
    );

    expect(html).toContain('href="https://cdn.example.com/site.css"');
    expect(html).toContain('src="https://cdn.example.com/photo.jpg"');
  });

  it("shows an explicit placeholder for missing local images", async () => {
    const html = await buildPreviewHtml(
      `<html><body><img src="assets/app-store.svg" alt="Download on the App Store"></body></html>`,
      "D:\\site\\index.html",
    );

    expect(html).toContain('data-vr-missing-src="assets/app-store.svg"');
    expect(html).toContain("data:image/svg+xml");
    expect(html).toContain("Image%20not%20found");
  });

  it("inlines local audio for srcdoc previews", async () => {
    vi.mocked(readRelativeAsset).mockResolvedValueOnce({
      mime: "audio/wav",
      base64: "UklGRg==",
    });

    const html = await buildPreviewHtml(
      `<html><body><audio controls src="clip.wav"></audio></body></html>`,
      "D:\\site\\index.html",
    );

    expect(html).toContain('src="data:audio/wav;base64,UklGRg=="');
  });
});
