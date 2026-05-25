// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildInteractivePreviewHtml, isInteractiveHtmlLinkMessage } from "./htmlInteractive";

const bridge = vi.hoisted(() => ({
  readRelativeAsset: vi.fn(async () => null),
  readRelativeScript: vi.fn(async (_docPath: string, rel: string) => (rel === "app.js" || rel === "../assets/app.js" ? "window.appReady = true;" : null)),
}));

vi.mock("../../state/bridge", () => bridge);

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

    expect(bridge.readRelativeScript).toHaveBeenCalledWith("D:\\site\\index.html", "app.js", "D:\\site\\index.html");
    expect(html).toContain("window.appReady = true;");
    expect(html).toContain("window.inlineReady = true;");
    expect(html).toContain(`onclick="window.clicked = true"`);
    expect(html).not.toContain(`src="app.js"`);
  });

  it("blocks remote and path-escaping script tags in the generated document", async () => {
    const html = await buildInteractivePreviewHtml(
      `<script src="https://cdn.example.com/app.js"></script><script src="../secret.js"></script>`,
      "D:\\site\\index.html",
      "session-1",
      "D:\\site\\index.html",
    );

    expect(html).not.toContain("https://cdn.example.com/app.js");
    expect(html).not.toContain("../secret.js");
    expect(html).toContain('data-vr-blocked-script');
  });

  it("allows subpages to inline shared scripts inside the entry site root", async () => {
    const html = await buildInteractivePreviewHtml(
      `<script src="../assets/app.js"></script>`,
      "D:\\site\\local-first\\index.html",
      "session-1",
      "D:\\site\\index.html",
    );

    expect(bridge.readRelativeScript).toHaveBeenCalledWith("D:\\site\\local-first\\index.html", "../assets/app.js", "D:\\site\\index.html");
    expect(html).toContain("window.appReady = true;");
    expect(html).not.toContain("data-vr-blocked-script");
  });

  it("injects a no-network CSP and the session-scoped link bridge", async () => {
    const html = await buildInteractivePreviewHtml(`<a href="contact.html">Contact</a>`, "D:\\site\\index.html", "session-2", "D:\\site\\index.html");

    expect(html).toContain(`default-src 'none'`);
    expect(html).toContain(`connect-src 'none'`);
    expect(html).toContain(`form-action 'none'`);
    expect(html).toContain(`base-uri 'none'`);
    // No-network invariant: the CSP must never allow a remote origin (http/https) for any directive.
    const csp = html.match(/Content-Security-Policy"\s+content="([^"]+)"/)?.[1] ?? "";
    expect(csp).not.toMatch(/https?:/);
    expect(html).toContain("session-2");
    expect(html).toContain("viewright:interactive-html-link");
  });
});

describe("isInteractiveHtmlLinkMessage", () => {
  it("accepts only matching session ids and expected message shape", () => {
    expect(isInteractiveHtmlLinkMessage({ type: "viewright:interactive-html-link", sessionId: "a", href: "next.html" }, "a")).toBe(true);
    expect(isInteractiveHtmlLinkMessage({ type: "viewright:interactive-html-link", sessionId: "b", href: "next.html" }, "a")).toBe(false);
    expect(isInteractiveHtmlLinkMessage({ type: "x", sessionId: "a", href: "next.html" }, "a")).toBe(false);
    expect(isInteractiveHtmlLinkMessage({ type: "viewright:interactive-html-link", sessionId: "a" }, "a")).toBe(false);
  });
});
