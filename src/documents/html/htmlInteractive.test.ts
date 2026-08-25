// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildInteractivePreviewHtml, extractInlineStyleCss } from "./htmlInteractive";
import {
  isInteractiveFindOpen,
  isInteractiveFindResult,
  isInteractiveHtmlLinkMessage,
  INTERACTIVE_HTML_APPLY_CSS,
  INTERACTIVE_HTML_FIND,
  INTERACTIVE_HTML_FIND_OPEN,
  INTERACTIVE_HTML_FIND_RESULT,
  INTERACTIVE_HTML_SELECT_ALL,
  INTERACTIVE_HTML_SCROLL,
  INTERACTIVE_HTML_SCROLL_TOP,
  INTERACTIVE_HTML_PRINT,
  INTERACTIVE_HTML_ZOOM,
  isInteractiveZoomMessage,
  INTERACTIVE_HTML_EDIT_VISUAL,
  isInteractiveEditVisual,
} from "./htmlInteractiveProtocol";

const bridge = vi.hoisted(() => ({
  readRelativeAsset: vi.fn(async () => null),
  readRelativeScript: vi.fn(async (_docPath: string, rel: string) =>
    rel === "app.js" || rel === "../assets/app.js" ? "window.appReady = true;" : null,
  ),
}));

vi.mock("../../state/tauriBridge", () => bridge);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("buildInteractivePreviewHtml", () => {
  it("preserves inline scripts and inlines allowed local classic scripts", async () => {
    const html = await buildInteractivePreviewHtml(
      `<html><head><script src="app.js?v=1"></script></head><body><button onclick="window.clicked = true">Go</button><script>window.inlineReady = true;</script></body></html>`,
      "D:\\site\\index.html",
      "session-1",
      "D:\\site\\index.html",
    );

    expect(bridge.readRelativeScript).toHaveBeenCalledWith(
      "D:\\site\\index.html",
      "app.js",
      "D:\\site\\index.html",
      undefined, // no site-root token in this build → entry-root containment
    );
    expect(html).toContain("window.appReady = true;");
    expect(html).toContain("window.inlineReady = true;");
    expect(html).toContain(`onclick="window.clicked = true"`);
    expect(html).not.toContain(`src="app.js"`);
  });

  it("keeps remote scripts but still blocks path-escaping local script tags (containment)", async () => {
    const html = await buildInteractivePreviewHtml(
      `<script src="https://cdn.example.com/app.js"></script><script src="../secret.js"></script>`,
      "D:\\site\\index.html",
      "session-1",
      "D:\\site\\index.html",
    );

    // Remote http(s) script is now allowed through (browser parity) — the opaque-origin sandbox, not
    // the script-src list, is what keeps it from reaching the app/OS.
    expect(html).toContain("https://cdn.example.com/app.js");
    // A local relative src that escapes the granted root is refused by Rust (readRelativeScript → null)
    // and replaced with a blocked placeholder, so the original src never appears.
    expect(html).not.toContain("../secret.js");
    expect(html).toContain("data-vr-blocked-script");
  });

  // Phase 1 (durable scroll): a non-zero scrollY bakes a STABILIZE-then-restore script so scroll is
  // restored on a fresh mount (tab switch) even when the page's height grows asynchronously.
  it("injects a height-stabilizing scroll-restore script for a non-zero scrollY, none for zero", async () => {
    const restored = await buildInteractivePreviewHtml(
      "<html><body><p>tall</p></body></html>",
      "D:\\site\\index.html",
      "session-1",
      "D:\\site\\index.html",
      undefined,
      500,
    );
    expect(restored).toContain("data-vr-scroll-y");
    expect(restored).toContain("window.scrollTo(0,y)"); // clamped target, not a bare scrollY
    expect(restored).toContain("scrollHeight"); // stabilize loop reads height
    expect(restored).toContain("500"); // the target
    expect(restored).toContain("n++<120"); // bounded retry cap

    const none = await buildInteractivePreviewHtml(
      "<html><body><p>tall</p></body></html>",
      "D:\\site\\index.html",
      "session-1",
      "D:\\site\\index.html",
      undefined,
      0,
    );
    expect(none).not.toContain("data-vr-scroll-y");
  });

  it("allows subpages to inline shared scripts inside the entry site root", async () => {
    const html = await buildInteractivePreviewHtml(
      `<script src="../assets/app.js"></script>`,
      "D:\\site\\local-first\\index.html",
      "session-1",
      "D:\\site\\index.html",
    );

    expect(bridge.readRelativeScript).toHaveBeenCalledWith(
      "D:\\site\\local-first\\index.html",
      "../assets/app.js",
      "D:\\site\\index.html",
      undefined,
    );
    expect(html).toContain("window.appReady = true;");
    expect(html).not.toContain("data-vr-blocked-script");
  });

  it("injects a browser-parity CSP (remote resources allowed) and the session-scoped link bridge", async () => {
    const html = await buildInteractivePreviewHtml(
      `<a href="contact.html">Contact</a>`,
      "D:\\site\\index.html",
      "session-2",
      "D:\\site\\index.html",
    );

    expect(html).toContain(`default-src 'none'`);
    expect(html).toContain(`form-action 'none'`);
    // `base-uri` is narrowed to the site protocol rather than forbidden outright: the preview
    // injects its own <base> to resolve local subresources, and pinning the directive to that one
    // scheme still stops a page-authored <base> from pointing anywhere else.
    expect(html).toContain(`base-uri viewright-site:`);
    const csp = html.match(/Content-Security-Policy"\s+content="([^"]+)"/)?.[1] ?? "";
    expect(csp).toContain("style-src 'unsafe-inline' viewright-site: http: https:");
    expect(csp).toContain("img-src viewright-site: data: blob: http: https:");
    expect(csp).toContain("font-src viewright-site: data: http: https:");
    expect(csp).toContain("media-src viewright-site: data: blob: http: https:");
    // Remote scripts + network are allowed so CDN-driven pages render like a browser tab. App/OS
    // safety comes from the opaque-origin sandbox (asserted in HtmlDocument.test.tsx), NOT the CSP.
    expect(csp).toMatch(/script-src[^;]*\bhttp:\s+https:/);
    expect(csp).toContain("connect-src http: https:");
    // The exfiltration guard, and the reason site assets are display-only: a page may RENDER files
    // from the granted root but must never be able to fetch their bytes and post them out. Losing
    // this line would turn a site-root grant into a project-wide read channel for hostile HTML.
    expect(csp).not.toMatch(/connect-src[^;]*viewright-site:/);
    expect(html).toContain("session-2");
    expect(html).toContain("viewright:interactive-html-link");
    expect(html).toContain(INTERACTIVE_HTML_PRINT);
  });

  it("keeps remote CDN scripts in place (browser-parity) instead of blocking them", async () => {
    const html = await buildInteractivePreviewHtml(
      `<script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"></script>`,
      "D:\\site\\index.html",
      "session-cdn",
      "D:\\site\\index.html",
    );
    expect(html).toContain("https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js");
    expect(html).not.toContain("data-vr-blocked-script");
  });

  it("replaces a Vite source-shell hang with an explicit development-server notice", async () => {
    const html = await buildInteractivePreviewHtml(
      `<div id="vr-boot">Loading…</div><script src="/boot.js"></script><script type="module" src="/src/main.tsx"></script>`,
      "/Volumes/D/claude/viewright/index.html",
      "session-source-shell",
      "/Volumes/D/claude/viewright/index.html",
      undefined,
      undefined,
      { token: "site-token", root: "/Volumes/D/claude/viewright" },
    );

    expect(bridge.readRelativeScript).toHaveBeenCalledWith(
      "/Volumes/D/claude/viewright/index.html",
      "boot.js",
      "/Volumes/D/claude/viewright/index.html",
      "site-token",
    );
    expect(html).not.toContain('id="vr-boot"');
    expect(html).not.toContain('src="/boot.js"');
    expect(html).not.toContain('src="/src/main.tsx"');
    expect(html).toContain('data-vr-preview-issue="development-server-required"');
    expect(html).toContain("Development server required");
    expect(html).toContain("open its localhost URL in ViewRight");
  });

  it("injects a responsive viewport meta tag so constrained device frames use mobile layout", async () => {
    const html = await buildInteractivePreviewHtml(
      "<h1>Mobile</h1>",
      "D:\\site\\index.html",
      "session-mobile",
      "D:\\site\\index.html",
    );

    expect(html).toMatch(/<meta name="viewport" content="width=device-width, initial-scale=1">/);
  });

  it("keeps an authored viewport meta tag instead of duplicating it", async () => {
    const html = await buildInteractivePreviewHtml(
      `<html><head><meta name="viewport" content="width=320"></head><body>x</body></html>`,
      "D:\\site\\index.html",
      "session-viewport",
      "D:\\site\\index.html",
    );

    expect((html.match(/name="viewport"/g) ?? []).length).toBe(1);
    expect(html).toContain('content="width=320"');
  });

  it("strips meta refresh redirects before the interactive document runs", async () => {
    const html = await buildInteractivePreviewHtml(
      `<html><head><meta http-equiv="refresh" content="0;url=https://example.com"></head><body>x</body></html>`,
      "D:\\site\\index.html",
      "session-refresh",
      "D:\\site\\index.html",
    );

    expect(html).not.toMatch(/http-equiv="refresh"/i);
    expect(html).not.toContain("https://example.com");
  });
});

describe("isInteractiveHtmlLinkMessage", () => {
  it("accepts only matching session ids and expected message shape", () => {
    expect(
      isInteractiveHtmlLinkMessage(
        { type: "viewright:interactive-html-link", sessionId: "a", href: "next.html" },
        "a",
      ),
    ).toBe(true);
    expect(
      isInteractiveHtmlLinkMessage(
        { type: "viewright:interactive-html-link", sessionId: "b", href: "next.html" },
        "a",
      ),
    ).toBe(false);
    expect(
      isInteractiveHtmlLinkMessage({ type: "x", sessionId: "a", href: "next.html" }, "a"),
    ).toBe(false);
    expect(
      isInteractiveHtmlLinkMessage(
        { type: "viewright:interactive-html-link", sessionId: "a" },
        "a",
      ),
    ).toBe(false);
  });
});

describe("interactive find bridge", () => {
  it("embeds the in-frame find engine, the Ctrl+F interceptor, and themed highlight styles", async () => {
    const html = await buildInteractivePreviewHtml(
      "<p>find me</p>",
      "D:\\site\\index.html",
      "session-f",
      "D:\\site\\index.html",
    );
    // Ctrl+F is intercepted in-frame → asks the app to open its FindBar (suppresses WebView2 native find).
    expect(html).toContain(INTERACTIVE_HTML_FIND_OPEN);
    expect(html).toContain("preventDefault");
    // The find command + result message wiring travels over the bridge.
    expect(html).toContain(INTERACTIVE_HTML_FIND);
    expect(html).toContain(INTERACTIVE_HTML_FIND_RESULT);
    // CSS Custom Highlight API styling for matches (mirrors the Safe viewer).
    expect(html).toContain("::highlight(search-match)");
    expect(html).toContain("::highlight(search-match-active)");
    expect(html).toContain("session-f");
  });

  it("embeds select-all handling inside the sandboxed frame", async () => {
    const html = await buildInteractivePreviewHtml(
      "<p>select me</p>",
      "D:\\site\\index.html",
      "session-select",
      "D:\\site\\index.html",
    );
    expect(html).toContain(INTERACTIVE_HTML_SELECT_ALL);
    expect(html).toContain("selectWholeDocument");
    expect(html).toContain("selectNodeContents");
  });

  it("embeds Ctrl+wheel page zoom inside the sandboxed frame", async () => {
    const html = await buildInteractivePreviewHtml(
      "<p>zoom me</p>",
      "D:\\site\\index.html",
      "session-zoom",
      "D:\\site\\index.html",
    );
    expect(html).toContain(INTERACTIVE_HTML_ZOOM);
    expect(html).toContain("document.documentElement.style.zoom");
    expect(html).toContain("passive: false");
  });

  it("embeds a window.open guard in the sandboxed frame", async () => {
    const html = await buildInteractivePreviewHtml(
      "<p>open</p>",
      "D:\\site\\index.html",
      "session-open",
      "D:\\site\\index.html",
    );
    expect(html).toContain("window.open");
    expect(html).toContain("open.apply");
    expect(html).toContain("parent.postMessage");
  });

  it("keeps child-to-parent bridge posts deliverable from packaged WebView2", async () => {
    const html = await buildInteractivePreviewHtml(
      `<a href="next.html">Next</a>`,
      "D:\\site\\index.html",
      "session-origin",
      "D:\\site\\index.html",
    );
    expect(html).toContain('const parentTarget = "*"');
    expect(html).toContain("parent.postMessage({ type: linkType, sessionId, href }, parentTarget)");
    expect(html).toContain("event.composedPath ? event.composedPath() : []");
    expect(html).not.toContain("window.location.origin");
    expect(html).not.toContain("const parentOrigin");
  });

  it("emits typed Visual-entry messages from Interactive double-clicks", async () => {
    const html = await buildInteractivePreviewHtml(
      `<p id="target">Edit me</p>`,
      "D:\\site\\index.html",
      "session-visual",
      "D:\\site\\index.html",
    );
    expect(html).toContain(INTERACTIVE_HTML_EDIT_VISUAL);
    expect(html).toContain("dblclick");
    expect(html).toContain("event.detail < 2");
    expect(html).toContain("function publishVisualEdit(event)");
    expect(html).toContain("event.isTrusted");
    expect(html).toContain("fingerprint: currentBlockFingerprint(hit)");
    expect(html).toContain('.replace(/\\s+/g, " ")');
    expect(html).toContain('data-vr-edit-path="0"');
    expect(html).not.toContain("data-vr-edit-fingerprint");
  });

  it("preserves native Inspect Element while retaining the shifted in-app menu", async () => {
    const html = await buildInteractivePreviewHtml(
      `<a href="next.html">Next</a>`,
      "D:\\site\\index.html",
      "session-mac-menu",
      "D:\\site\\index.html",
    );
    expect(html).toContain("contextmenu");
    expect(html).toContain("viewright:interactive-html-inspect-menu");
    expect(html).toContain("inspectMenuType");
    expect(html).toContain("event.shiftKey && target");
    expect(html).toContain("e.preventDefault()");
    expect(html).not.toContain("const isMac");
  });
});

describe("isInteractiveFindOpen / isInteractiveFindResult", () => {
  it("validate session id and message shape", () => {
    expect(isInteractiveFindOpen({ type: INTERACTIVE_HTML_FIND_OPEN, sessionId: "a" }, "a")).toBe(
      true,
    );
    expect(isInteractiveFindOpen({ type: INTERACTIVE_HTML_FIND_OPEN, sessionId: "b" }, "a")).toBe(
      false,
    );
    expect(isInteractiveFindOpen({ type: "x", sessionId: "a" }, "a")).toBe(false);

    expect(
      isInteractiveFindResult(
        {
          type: INTERACTIVE_HTML_FIND_RESULT,
          sessionId: "a",
          requestId: 1,
          count: 3,
          activeIndex: 0,
        },
        "a",
      ),
    ).toBe(true);
    expect(
      isInteractiveFindResult(
        {
          type: INTERACTIVE_HTML_FIND_RESULT,
          sessionId: "b",
          requestId: 1,
          count: 3,
          activeIndex: 0,
        },
        "a",
      ),
    ).toBe(false);
    expect(
      isInteractiveFindResult(
        { type: INTERACTIVE_HTML_FIND_RESULT, sessionId: "a", requestId: 1, count: 3 },
        "a",
      ),
    ).toBe(false);
    expect(
      isInteractiveFindResult(
        { type: "x", sessionId: "a", requestId: 1, count: 3, activeIndex: 0 },
        "a",
      ),
    ).toBe(false);
  });
});

describe("isInteractiveZoomMessage", () => {
  it("validates session id and numeric percent", () => {
    expect(
      isInteractiveZoomMessage({ type: INTERACTIVE_HTML_ZOOM, sessionId: "a", percent: 110 }, "a"),
    ).toBe(true);
    expect(
      isInteractiveZoomMessage({ type: INTERACTIVE_HTML_ZOOM, sessionId: "b", percent: 110 }, "a"),
    ).toBe(false);
    expect(
      isInteractiveZoomMessage(
        { type: INTERACTIVE_HTML_ZOOM, sessionId: "a", percent: "110" },
        "a",
      ),
    ).toBe(false);
  });
});

describe("isInteractiveEditVisual", () => {
  it("requires session-scoped mapped target data", () => {
    const target = {
      type: INTERACTIVE_HTML_EDIT_VISUAL,
      sessionId: "a",
      text: "Edit me",
      tagName: "p",
      pagePath: "D:\\site\\index.html",
      childPath: [0],
      fingerprint: "p|||Edit me",
      geometry: { left: 1, top: 2, width: 100, height: 20 },
    };
    expect(isInteractiveEditVisual(target, "a")).toBe(true);
    expect(isInteractiveEditVisual({ ...target, textSelection: { from: 0, to: 4 } }, "a")).toBe(
      true,
    );
    expect(isInteractiveEditVisual({ ...target, textSelection: { from: 4, to: 4 } }, "a")).toBe(
      false,
    );
    expect(isInteractiveEditVisual({ ...target, sessionId: "b" }, "a")).toBe(false);
    expect(isInteractiveEditVisual({ ...target, childPath: [] }, "a")).toBe(false);
  });
});

describe("extractInlineStyleCss", () => {
  it("concatenates the text of every inline <style> block (for live CSS hot-apply)", () => {
    const css = extractInlineStyleCss(
      "<html><head><style>a{color:red}</style></head><body><style>b{color:blue}</style></body></html>",
    );
    expect(css).toContain("a{color:red}");
    expect(css).toContain("b{color:blue}");
  });

  it("returns an empty string when there are no inline styles", () => {
    expect(extractInlineStyleCss("<p>hi</p>")).toBe("");
  });
});

describe("live CSS bridge", () => {
  it("embeds the session-scoped apply-css listener in the interactive document", async () => {
    const html = await buildInteractivePreviewHtml(
      "<p>x</p>",
      "D:\\site\\index.html",
      "session-3",
      "D:\\site\\index.html",
    );
    expect(html).toContain(INTERACTIVE_HTML_APPLY_CSS);
    expect(html).toContain("__vr_live_css__");
    expect(html).toContain("session-3");
  });

  it("embeds the scroll reporter (used to preserve scroll across a live rebuild)", async () => {
    const html = await buildInteractivePreviewHtml(
      "<p>x</p>",
      "D:\\site\\index.html",
      "session-4",
      "D:\\site\\index.html",
    );
    expect(html).toContain(INTERACTIVE_HTML_SCROLL);
  });

  it("embeds a parent command for scrolling the sandboxed frame back to top", async () => {
    const html = await buildInteractivePreviewHtml(
      "<p>x</p>",
      "D:\\site\\index.html",
      "session-top",
      "D:\\site\\index.html",
    );
    expect(html).toContain(INTERACTIVE_HTML_SCROLL_TOP);
    expect(html).toContain("window.scrollTo({ top: 0");
  });

  it("injects a scroll-restore when given a scrollY (and not a fragment)", async () => {
    const html = await buildInteractivePreviewHtml(
      "<p>x</p>",
      "D:\\site\\index.html",
      "session-5",
      "D:\\site\\index.html",
      undefined,
      320,
    );
    // Stabilize-then-restore (clamped `y`), not a bare literal scrollTo — the target appears as `t=320`.
    expect(html).toContain("data-vr-scroll-y");
    expect(html).toContain("t=320");
    expect(html).toContain("window.scrollTo(0,y)");
  });
});
