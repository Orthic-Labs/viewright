import { describe, expect, it } from "vitest";
import { rightDrawerWidth, sourceWidthPercent } from "./splitResizeMath";

describe("split resize math", () => {
  it("clamps the markdown source width against both pane minimums", () => {
    expect(sourceWidthPercent({ left: 0, right: 1_000, width: 1_000 }, 100)).toBe(68);
    expect(sourceWidthPercent({ left: 0, right: 1_000, width: 1_000 }, 950)).toBe(30);
  });

  it("clamps the HTML source drawer width", () => {
    expect(rightDrawerWidth({ left: 0, right: 1_000, width: 1_000 }, 100)).toBe(640);
    expect(rightDrawerWidth({ left: 0, right: 1_000, width: 1_000 }, 950)).toBe(280);
  });
});
