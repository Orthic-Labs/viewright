import { describe, expect, it } from "vitest";
import { thumbnailWindow } from "./pdfThumbnailWindow";

describe("thumbnailWindow", () => {
  it("returns only the overscanned page range around the rail viewport", () => {
    expect(
      thumbnailWindow({
        numPages: 500,
        scrollTop: 3_000,
        viewportHeight: 600,
        itemHeight: 150,
        overscan: 2,
      }),
    ).toEqual({
      start: 19,
      end: 26,
      before: 2_700,
      after: 71_100,
    });
  });

  it("clamps the window at the first and last page", () => {
    expect(
      thumbnailWindow({
        numPages: 3,
        scrollTop: 0,
        viewportHeight: 600,
        itemHeight: 150,
        overscan: 2,
      }),
    ).toEqual({
      start: 1,
      end: 3,
      before: 0,
      after: 0,
    });
    expect(
      thumbnailWindow({
        numPages: 500,
        scrollTop: 999_999,
        viewportHeight: 600,
        itemHeight: 150,
        overscan: 2,
      }),
    ).toEqual({
      start: 495,
      end: 500,
      before: 74_100,
      after: 0,
    });
  });
});
