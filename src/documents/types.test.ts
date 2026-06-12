import { describe, expect, it } from "vitest";
import { displayTitle, formatFromPath, isUnsupportedBinary } from "./types";

describe("document type detection", () => {
  it("recognizes common standalone image formats as image documents", () => {
    for (const name of ["photo.png", "portrait.JPG", "scan.jpeg", "cover.webp", "diagram.svg", "icon.ico", "bitmap.bmp", "animation.gif", "image.avif"]) {
      expect(formatFromPath(name)).toBe("image");
      expect(isUnsupportedBinary(name)).toBe(false);
    }
  });

  it("keeps unsupported binary formats blocked", () => {
    expect(isUnsupportedBinary("archive.zip")).toBe(true);
    expect(isUnsupportedBinary("slides.pptx")).toBe(true);
  });

  it("does not silently classify unknown extensions as text", () => {
    expect(formatFromPath("notes.customext")).toBe("unknown");
  });

  it("strips image extensions from display titles", () => {
    expect(displayTitle("D:/Pictures/summer.photo.JPG")).toBe("summer.photo");
    expect(displayTitle("C:/icons/viewright.svg")).toBe("viewright");
  });
});
