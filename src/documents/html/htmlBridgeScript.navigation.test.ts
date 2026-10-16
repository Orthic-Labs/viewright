// @vitest-environment node
import { describe, expect, it } from "vitest";
import { bridgeScript } from "./htmlBridgeScript";
import { INTERACTIVE_HTML_LINK_MESSAGE } from "./htmlInteractiveProtocol";

describe("interactive bridge navigation guard", () => {
  const script = bridgeScript("session-1", "/site/index.html");

  it("is syntactically valid", () => {
    expect(() => new Function(script)).not.toThrow();
  });

  it("cancels cancelable cross-document navigations and reports them to the parent", () => {
    const start = script.indexOf("navigation.addEventListener");
    expect(start).toBeGreaterThan(-1);
    const block = script.slice(start, script.indexOf("let inspectActive", start));
    expect(block).toContain('"navigate"');
    expect(block).toContain("!event.cancelable");
    expect(block).toContain("event.hashChange");
    expect(block).toContain("event.preventDefault()");
    expect(block).toContain("event.destination.url");
    expect(block).toContain("type: linkType");
    expect(script).toContain(JSON.stringify(INTERACTIVE_HTML_LINK_MESSAGE));
  });

  it("reports own-origin (viewright-preview) navigations as page-relative paths, never absolute", () => {
    const start = script.indexOf("navigation.addEventListener");
    const block = script.slice(start, script.indexOf("let inspectActive", start));
    expect(block).toContain("new URL(location.href)");
    expect(block).toContain("target.host === own.host");
    expect(block).toContain("target.pathname === own.pathname");
    expect(block).toContain("target.pathname.replace(");
  });
});
