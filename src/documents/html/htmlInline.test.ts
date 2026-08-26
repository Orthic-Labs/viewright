// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import {
  buildPreviewHtml,
  isLocalRelative,
  dirOf,
  joinRel,
  siteBaseHref,
  siteRootRelativeReadPath,
} from "./htmlInline";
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
    expect(html).toContain("Image%20unavailable");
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

describe("site-root base resolution (browser parity path)", () => {
  const grant = { token: "site-abc", root: "/Volumes/D/claude/coderight" };

  it("points the base at the document's own directory, not the site root", () => {
    // Relative refs in the page are written against the DOCUMENT's folder, so a base pointing at
    // the root would silently resolve every `src` one or more levels too high.
    expect(siteBaseHref("/Volumes/D/claude/coderight/dsv4-flash/gallery.html", grant)).toBe(
      "viewright-site://localhost/site-abc/dsv4-flash/",
    );
  });

  it("emits a bare root base for a document sitting directly in the root", () => {
    expect(siteBaseHref("/Volumes/D/claude/coderight/index.html", grant)).toBe(
      "viewright-site://localhost/site-abc/",
    );
  });

  it("percent-encodes directory segments so spaces and non-ASCII resolve", () => {
    expect(siteBaseHref("/Volumes/D/claude/coderight/my docs/café/a.html", grant)).toBe(
      "viewright-site://localhost/site-abc/my%20docs/caf%C3%A9/",
    );
  });

  it("returns null when the document is not inside the grant", () => {
    // Falling back to inlining is correct here; emitting a base anyway would point the page at a
    // directory we never granted and break every relative asset.
    expect(siteBaseHref("/Volumes/D/claude/elsewhere/page.html", grant)).toBeNull();
  });

  it("maps web-root assets to the inferred site root instead of the filesystem root", () => {
    expect(
      siteRootRelativeReadPath("/styles.css", "/Volumes/D/claude/coderight/index.html", grant),
    ).toBe("styles.css");
    expect(
      siteRootRelativeReadPath(
        "/assets/site.css?v=2",
        "/Volumes/D/claude/coderight/pages/about/index.html",
        grant,
      ),
    ).toBe("../../assets/site.css?v=2");
    expect(siteRootRelativeReadPath("/", "/Volumes/D/claude/coderight/index.html", grant)).toBe(
      ".",
    );
  });

  it("inlines a web-root stylesheet and its web-root assets for a real-site preview", async () => {
    vi.mocked(readRelativeAsset).mockImplementation(async (_docPath, rel) => {
      if (rel === "styles.css") {
        return {
          mime: "text/css",
          base64: btoa(
            "body{background:#f5f1e8}h1{color:#17181a;background-image:url('/hero.png')}",
          ),
        };
      }
      if (rel === "hero.png") return { mime: "image/png", base64: "UE5H" };
      return null;
    });
    const html = await buildPreviewHtml(
      `<html><head><link rel="stylesheet" href="/styles.css"></head><body><h1>I design brands.</h1></body></html>`,
      "/Volumes/D/claude/coderight/index.html",
      undefined,
      grant,
    );

    expect(html).not.toContain('href="/styles.css"');
    expect(html).toContain("body{background:#f5f1e8}");
    expect(html).toContain('url("data:image/png;base64,UE5H")');
    expect(readRelativeAsset).toHaveBeenCalledWith(
      "/Volumes/D/claude/coderight/index.html",
      "styles.css",
      undefined,
      "site-abc",
    );
  });

  it("rewrites web-root document links so broker navigation retains the site-root grant", async () => {
    const html = await buildPreviewHtml(
      `<html><body><a href="/">Home</a><a href="/about.html#team">About</a><a href="https://example.com/">Remote</a></body></html>`,
      "/Volumes/D/claude/coderight/index.html",
      undefined,
      grant,
    );

    expect(html).toContain('href="."');
    expect(html).toContain('href="about.html#team"');
    expect(html).toContain('href="https://example.com/"');
  });

  it("rewrites every web-root resource URL so custom-protocol requests retain grant token", async () => {
    vi.mocked(readRelativeAsset).mockResolvedValue(null);
    const html = await buildPreviewHtml(
      `<html><head><link rel="preload" href="/fonts/app.woff2" as="font"></head><body><img src="/hero.png" srcset="/hero.png 1x, /hero@2x.png 2x"><video src="/clip.mp4" poster="/poster.jpg"></video></body></html>`,
      "/Volumes/D/claude/coderight/pages/about/index.html",
      undefined,
      grant,
    );

    expect(html).toContain('href="../../fonts/app.woff2"');
    expect(html).toContain('src="../../hero.png"');
    expect(html).toContain('srcset="../../hero.png 1x, ../../hero@2x.png 2x"');
    expect(html).toContain('src="../../clip.mp4"');
    expect(html).toContain('poster="../../poster.jpg"');
    expect(html).not.toContain("viewright-site://localhost/fonts/app.woff2");
  });

  it("injects the base and leaves refs the rewriter cannot reach for the WebView to resolve", async () => {
    vi.mocked(readRelativeAsset).mockClear();
    const html = await buildPreviewHtml(
      `<html><body><img src="../repos/app/shot.png"><img srcset="a.png 1x, b.png 2x"><video poster="p.jpg" src="clip.mp4"></video></body></html>`,
      "/Volumes/D/claude/coderight/dsv4-flash/gallery.html",
      undefined,
      grant,
    );

    expect(html).toContain('<base href="viewright-site://localhost/site-abc/dsv4-flash/">');
    // `srcset` and `poster` are never rewritten by the inliner — the base is the only thing that
    // makes them resolve, which is the parity gap this change closes.
    expect(html).toContain('srcset="a.png 1x, b.png 2x"');
    expect(html).toContain('poster="p.jpg"');
    // Media stays a real URL so it streams with range support instead of being base64'd whole.
    expect(html).toContain('src="clip.mp4"');
  });

  it("keeps a failed image ref intact when a base can still resolve it", async () => {
    vi.mocked(readRelativeAsset).mockResolvedValue(null);
    const html = await buildPreviewHtml(
      `<html><body><img src="shot.png"></body></html>`,
      "/Volumes/D/claude/coderight/index.html",
      undefined,
      grant,
    );

    // Stamping the placeholder here would manufacture a broken image out of one the WebView is
    // about to load through the protocol.
    expect(html).toContain('src="shot.png"');
    expect(html).not.toContain("Image%20unavailable");
  });

  it("still reports an unavailable image when there is no base to fall back on", async () => {
    vi.mocked(readRelativeAsset).mockResolvedValue(null);
    const html = await buildPreviewHtml(
      `<html><body><img src="shot.png"></body></html>`,
      "/Volumes/D/claude/coderight/index.html",
    );

    expect(html).toContain("Image%20unavailable");
  });

  it("drops a page-authored <base> so it cannot redirect granted refs", async () => {
    const html = await buildPreviewHtml(
      `<html><head><base href="https://evil.example/"></head><body><img src="a.png"></body></html>`,
      "/Volumes/D/claude/coderight/index.html",
      undefined,
      grant,
    );

    expect(html).not.toContain("evil.example");
    expect(html).toContain('<base href="viewright-site://localhost/site-abc/">');
  });

  it("falls back to inlining when there is no grant", async () => {
    vi.mocked(readRelativeAsset).mockClear();
    vi.mocked(readRelativeAsset).mockResolvedValue(null);
    const html = await buildPreviewHtml(
      `<html><body><img src="a.png"></body></html>`,
      "/Volumes/D/claude/coderight/index.html",
    );

    expect(html).not.toContain("<base");
    expect(readRelativeAsset).toHaveBeenCalled();
  });
});
