import { describe, expect, it } from "vitest";
import {
  defaultImageSaveName,
  ensureImageOutputPath,
  editableImageOutputForPath,
  imageMimeFromPath,
  isBrowserImagePath,
} from "./imageSave";

describe("image save helpers", () => {
  it("detects browser-loadable image paths", () => {
    expect(isBrowserImagePath("photo.png")).toBe(true);
    expect(isBrowserImagePath("photo.jpeg")).toBe(true);
    expect(isBrowserImagePath("photo.webp")).toBe(true);
    expect(isBrowserImagePath("photo.tiff")).toBe(false);
  });

  it("maps output-safe image extensions to editor save types", () => {
    expect(editableImageOutputForPath("photo.png")).toBe("png");
    expect(editableImageOutputForPath("photo.jpg")).toBe("jpeg");
    expect(editableImageOutputForPath("photo.jpeg")).toBe("jpeg");
    expect(editableImageOutputForPath("photo.webp")).toBe("webp");
    expect(editableImageOutputForPath("vector.svg")).toBe(null);
  });

  it("maps image extensions to MIME types", () => {
    expect(imageMimeFromPath("photo.png")).toBe("image/png");
    expect(imageMimeFromPath("photo.jpg")).toBe("image/jpeg");
    expect(imageMimeFromPath("photo.svg")).toBe("image/svg+xml");
    expect(imageMimeFromPath("photo.tif")).toBe(null);
  });

  it("defaults unsafe save-as names to png copies", () => {
    expect(defaultImageSaveName("D:/Pictures/photo.jpg")).toBe("photo-edited.jpg");
    expect(defaultImageSaveName("D:/Pictures/photo.svg")).toBe("photo-edited.png");
  });

  it("adds an image extension when the save target has none", () => {
    expect(ensureImageOutputPath("D:/Pictures/photo-edited", "png")).toBe(
      "D:/Pictures/photo-edited.png",
    );
    expect(ensureImageOutputPath("D:/Pictures/photo-edited", "jpeg")).toBe(
      "D:/Pictures/photo-edited.jpg",
    );
    expect(ensureImageOutputPath("D:/Pictures/photo-edited.webp", "png")).toBe(
      "D:/Pictures/photo-edited.webp",
    );
  });
});
