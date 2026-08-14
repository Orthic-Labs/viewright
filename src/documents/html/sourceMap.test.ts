// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  clearHtmlSourceMapCache,
  findSourceRange,
  parseAndMapSource,
  resolveSafeBlockTarget,
  safeBlockTargetFromElement,
  sourceChecksum,
} from "./sourceMap";
import { htmlSourceMapCache } from "./htmlResourceLifecycle";

describe("HTML source inspect map", () => {
  it("does not reuse a tree when a checksum key belongs to different source", () => {
    const source = "<p>actual</p>";
    clearHtmlSourceMapCache();
    htmlSourceMapCache.set(sourceChecksum(source), {
      source: "<p>wrong</p>",
      tree: { childNodes: [] },
    });
    expect(parseAndMapSource(source).map((range) => range.text)).toContain("actual");
  });

  it("locates clicked rendered text inside the matching source tag", () => {
    const source = "<main><h1>Driver</h1><p>Driver details</p></main>";
    const ranges = parseAndMapSource(source);

    const range = findSourceRange(ranges, { text: "Driver", tagName: "h1" });

    expect(range).toEqual({
      start: source.indexOf("Driver"),
      end: source.indexOf("Driver") + "Driver".length,
    });
  });

  it("uses element id context when the same text appears more than once", () => {
    const source = `<nav id="top">Home</nav><footer id="bottom">Home</footer>`;
    const ranges = parseAndMapSource(source);

    const range = findSourceRange(ranges, { text: "Home", tagName: "footer", id: "bottom" });

    expect(source.slice(range?.start, range?.end)).toBe("Home");
    expect(range?.start).toBe(source.lastIndexOf("Home"));
  });

  it("ignores selected page text when mapping an inspect target", () => {
    const source =
      "<main><h1>Driver</h1><p>Selected page text that should only be copied.</p></main>";
    const ranges = parseAndMapSource(source);

    const range = findSourceRange(ranges, {
      text: "Driver",
      selectedText: "Driver Selected page text that should only be copied.",
      tagName: "h1",
    });

    expect(source.slice(range?.start, range?.end)).toBe("Driver");
  });

  it("skips text inside scripts and styles", () => {
    const ranges = parseAndMapSource(
      `<style>.x{content:"Driver"}</style><p>Driver</p><script>Driver</script>`,
    );

    expect(ranges.map((range) => range.normalizedText)).toEqual(["Driver"]);
  });

  it("maps duplicate Safe-preview text through structure, never text guessing", () => {
    const source = "<body><p>Duplicate</p><p>Duplicate</p></body>";
    document.body.innerHTML = source;
    const second = document.body.querySelectorAll("p")[1]!;
    const target = safeBlockTargetFromElement(
      second,
      "D:\\site\\index.html",
      second.getBoundingClientRect(),
    )!;
    const match = resolveSafeBlockTarget(source, target);
    expect(source.slice(match!.range.start, match!.range.end)).toBe("<p>Duplicate</p>");
    expect(match!.range.start).toBe(source.lastIndexOf("<p>Duplicate</p>"));
  });

  it("captures the nearest opaque ancestor background for transparent editable blocks", () => {
    document.body.innerHTML =
      '<main style="background: rgb(246, 243, 235)"><h1>Readable</h1></main>';
    const heading = document.body.querySelector("h1")!;
    const target = safeBlockTargetFromElement(
      heading,
      "D:\\site\\index.html",
      heading.getBoundingClientRect(),
    )!;

    expect(target.style?.color).toBe("rgb(0, 0, 0)");
    expect(target.style?.backgroundColor).toBe("rgb(246, 243, 235)");
  });

  it("refuses source-only Safe targets", () => {
    const source = "<body><script>same</script><p>same</p></body>";
    document.body.innerHTML = source;
    const target = safeBlockTargetFromElement(
      document.body.querySelector("script")!,
      "D:\\site\\index.html",
      new DOMRect(),
    )!;
    expect(resolveSafeBlockTarget(source, target)).toBeNull();
  });
});
