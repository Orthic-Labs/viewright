import { describe, expect, it } from "vitest";
import { formatNotFoundReason, formatSkipReason, isEditableSpanText } from "./pdfTextEdit";

describe("isEditableSpanText", () => {
  it("accepts normal text", () => {
    expect(isEditableSpanText("Hello world")).toBe(true);
  });

  it("rejects empty or whitespace-only spans", () => {
    expect(isEditableSpanText("")).toBe(false);
    expect(isEditableSpanText("   \n\t")).toBe(false);
  });
});

describe("formatSkipReason", () => {
  it("names the font and the missing characters honestly, without claiming success", () => {
    const message = formatSkipReason({
      target: "Café",
      replacement: "Cafe™",
      fontName: "Subset+Helvetica",
      missingChars: ["™"],
    });
    expect(message).toContain("Subset+Helvetica");
    expect(message).toContain("™");
    expect(message).toContain("Nothing was changed");
  });

  it("pluralizes for more than one missing character", () => {
    const message = formatSkipReason({
      target: "a",
      replacement: "日本",
      fontName: "SubsetFont",
      missingChars: ["日", "本"],
    });
    expect(message).toContain("characters");
  });
});

describe("formatNotFoundReason", () => {
  it("says the target text was not found and nothing changed", () => {
    const message = formatNotFoundReason("Nonexistent");
    expect(message).toContain("Nonexistent");
    expect(message).toContain("no change was made");
  });
});
