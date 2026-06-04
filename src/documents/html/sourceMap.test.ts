import { describe, expect, it } from "vitest";
import { findSourceRange, parseAndMapSource } from "./sourceMap";

describe("HTML source inspect map", () => {
  it("locates clicked rendered text inside the matching source tag", () => {
    const source = `<main><h1>Driver</h1><p>Driver details</p></main>`;
    const ranges = parseAndMapSource(source);

    const range = findSourceRange(ranges, { text: "Driver", tagName: "h1" });

    expect(range).toEqual({ start: source.indexOf("Driver"), end: source.indexOf("Driver") + "Driver".length });
  });

  it("uses element id context when the same text appears more than once", () => {
    const source = `<nav id="top">Home</nav><footer id="bottom">Home</footer>`;
    const ranges = parseAndMapSource(source);

    const range = findSourceRange(ranges, { text: "Home", tagName: "footer", id: "bottom" });

    expect(source.slice(range!.start, range!.end)).toBe("Home");
    expect(range!.start).toBe(source.lastIndexOf("Home"));
  });

  it("ignores selected page text when mapping an inspect target", () => {
    const source = `<main><h1>Driver</h1><p>Selected page text that should only be copied.</p></main>`;
    const ranges = parseAndMapSource(source);

    const range = findSourceRange(ranges, {
      text: "Driver",
      selectedText: "Driver Selected page text that should only be copied.",
      tagName: "h1",
    });

    expect(source.slice(range!.start, range!.end)).toBe("Driver");
  });

  it("skips text inside scripts and styles", () => {
    const ranges = parseAndMapSource(`<style>.x{content:"Driver"}</style><p>Driver</p><script>Driver</script>`);

    expect(ranges.map((range) => range.normalizedText)).toEqual(["Driver"]);
  });
});
