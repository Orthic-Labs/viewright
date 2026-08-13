import { describe, expect, it } from "vitest";
import {
  HtmlLruCache,
  clearHtmlResourceCaches,
  getHtmlResourceCacheCounters,
  getHtmlResourceCounters,
  htmlSourceMapCache,
  htmlColdStateCache,
  resetHtmlResourceCounters,
  trackCancelledHtmlBuild,
  trackHtmlIframe,
  trackHtmlMount,
  trackHtmlDocumentMount,
  trackHtmlUnmount,
} from "./htmlResourceLifecycle";

describe("HTML mounted-tab resources", () => {
  it("bounds LRU entries & promotes a cache hit deterministically", () => {
    const cache = new HtmlLruCache<number>(2);
    cache.set("one", 1);
    cache.set("two", 2);
    expect(cache.get("one")).toBe(1);
    cache.set("three", 3);
    expect(cache.get("two")).toBeUndefined();
    expect(cache.get("one")).toBe(1);
    expect(cache.get("three")).toBe(3);
  });

  it("exposes bounded source-map cache state", () => {
    clearHtmlResourceCaches();
    for (let index = 0; index < 12; index++)
      htmlSourceMapCache.set(String(index), { source: String(index), tree: {} });
    expect(getHtmlResourceCacheCounters()).toEqual({ sourceMaps: 8, srcDocs: 0, coldStates: 0 });
  });

  it("retains only coherent lightweight cold state", () => {
    clearHtmlResourceCaches();
    htmlColdStateCache.set("doc\u0000page", { applied: "<p>ready</p>", renderedRevision: "abc" });
    expect(htmlColdStateCache.get("doc\u0000page")).toEqual({
      applied: "<p>ready</p>",
      renderedRevision: "abc",
    });
  });

  it("retains first & last lightweight state across fifty cold tabs", () => {
    clearHtmlResourceCaches();
    for (let index = 0; index < 50; index++)
      htmlColdStateCache.set(`doc\u0000${index}`, {
        applied: `<p>${index}</p>`,
        renderedRevision: String(index),
      });
    expect(getHtmlResourceCacheCounters().coldStates).toBe(50);
    expect(htmlColdStateCache.get("doc\u00000")).toMatchObject({ renderedRevision: "0" });
    expect(htmlColdStateCache.get("doc\u000049")).toMatchObject({ renderedRevision: "49" });
  });

  it("accounts cold unmount, remount & cancelled work", () => {
    resetHtmlResourceCounters();
    trackHtmlMount();
    trackHtmlIframe(1);
    trackCancelledHtmlBuild();
    trackHtmlIframe(-1);
    trackHtmlUnmount();
    trackHtmlMount(true);
    expect(getHtmlResourceCounters()).toMatchObject({
      liveIframes: 0,
      mounts: 2,
      unmounts: 1,
      remounts: 1,
      cancelledBuilds: 1,
    });
  });

  it("counts a path's second cold mount as a remount", () => {
    resetHtmlResourceCounters();
    trackHtmlDocumentMount("D:/site/index.html");
    trackHtmlDocumentMount("D:/site/index.html");
    expect(getHtmlResourceCounters()).toMatchObject({ mounts: 2, remounts: 1 });
  });
});
