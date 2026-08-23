// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseHtmlToPm } from "./htmlPmParse";
import { serializePmToHtmlFragment } from "./htmlPmSerialize";

describe("HTML text styles", () => {
  it("parses and serializes supported inline styles in deterministic order", () => {
    const doc = parseHtmlToPm(
      '<p><span style="color: #E5484D; font-size: 18pt; background-color: #FFFF00; font-family: Arial">Hello</span></p>',
    );
    expect(serializePmToHtmlFragment(doc)).toBe(
      '<p><span style="font-family:Arial;font-size:18pt;color:#E5484D;background-color:#FFFF00">Hello</span></p>',
    );
  });

  it("does not model unsafe supported-property values", () => {
    const doc = parseHtmlToPm(
      '<p><span style="color:url(javascript:alert(1));font-size:18pt">Hello</span></p>',
    );
    expect(serializePmToHtmlFragment(doc)).toBe("<p><span>Hello</span></p>");
  });
});
