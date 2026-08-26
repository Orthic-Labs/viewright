// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  computeOccurrenceIndex,
  formatNotFoundReason,
  formatSkipReason,
  isEditableSpanText,
} from "./pdfTextEdit";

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

describe("computeOccurrenceIndex", () => {
  /** Builds a `[data-page]`-shaped fixture: a `.textLayer` div containing one `<span>` per string
   *  in `texts`, in DOM order — mirrors what pdf.js renders inside a page slot. */
  function buildPageSlot(texts: string[]): { slot: HTMLElement; spans: HTMLElement[] } {
    const slot = document.createElement("div");
    slot.dataset.page = "1";
    const layer = document.createElement("div");
    layer.className = "textLayer";
    const spans = texts.map((text) => {
      const span = document.createElement("span");
      span.textContent = text;
      layer.appendChild(span);
      return span;
    });
    slot.appendChild(layer);
    return { slot, spans };
  }

  it("is 0 for the first occurrence of a repeated string", () => {
    const { slot, spans } = buildPageSlot(["Total", "Total", "Total"]);
    expect(computeOccurrenceIndex(slot, spans[0], "Total")).toBe(0);
  });

  it("is 1 for the second occurrence of a repeated string", () => {
    const { slot, spans } = buildPageSlot(["Total", "Total", "Total"]);
    expect(computeOccurrenceIndex(slot, spans[1], "Total")).toBe(1);
  });

  it("is 2 for the third occurrence of a repeated string", () => {
    const { slot, spans } = buildPageSlot(["Total", "Total", "Total"]);
    expect(computeOccurrenceIndex(slot, spans[2], "Total")).toBe(2);
  });

  it("ignores spans with different text when counting", () => {
    const { slot, spans } = buildPageSlot(["Alpha", "Total", "Beta", "Total"]);
    expect(computeOccurrenceIndex(slot, spans[3], "Total")).toBe(1);
  });

  it("is 0 for a string that appears only once", () => {
    const { slot, spans } = buildPageSlot(["Unique"]);
    expect(computeOccurrenceIndex(slot, spans[0], "Unique")).toBe(0);
  });
});
