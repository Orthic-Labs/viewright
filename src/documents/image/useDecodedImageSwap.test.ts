// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getResourceCensus, resetResourceCensusForTests } from "../../app/resourceCensus";
import { useDecodedImageSwap } from "./useDecodedImageSwap";

afterEach(cleanup);

describe("useDecodedImageSwap decoded-image census", () => {
  beforeEach(() => resetResourceCensusForTests());

  it("acquires only after image load establishes dimensions, then releases on swap and unmount", () => {
    const { rerender, unmount } = renderHook(
      ({
        shownSrc,
        imageSize,
      }: {
        shownSrc: string;
        imageSize: { width: number; height: number } | null;
      }) =>
        useDecodedImageSwap({
          documentPath: "D:\\ViewRight QA\\photo.png",
          displaySrc: shownSrc,
          shownSrc,
          imageSize,
          onDecodedSwap: () => undefined,
        }),
      { initialProps: { shownSrc: "asset://first", imageSize: null } },
    );

    expect(getResourceCensus().byKind["image-decoded"] ?? 0).toBe(0);
    rerender({ shownSrc: "asset://first", imageSize: { width: 100, height: 50 } });
    expect(getResourceCensus().byKind["image-decoded"]).toBe(1);
    expect(getResourceCensus().byFormat.image?.estimatedBytes).toBe(100 * 50 * 4);

    rerender({ shownSrc: "asset://second", imageSize: { width: 20, height: 10 } });
    expect(getResourceCensus().byKind["image-decoded"]).toBe(1);
    expect(getResourceCensus().byFormat.image?.estimatedBytes).toBe(20 * 10 * 4);

    unmount();
    expect(getResourceCensus().byKind["image-decoded"] ?? 0).toBe(0);
    expect(getResourceCensus().totals).toEqual({ acquired: 2, released: 2 });
  });

  it("does not double-count a stable decoded image across unrelated rerenders", () => {
    const size = { width: 4, height: 3 };
    const { rerender, unmount } = renderHook(
      ({ tick }: { tick: number }) => {
        void tick;
        return useDecodedImageSwap({
          documentPath: "photo.png",
          displaySrc: "asset://photo",
          shownSrc: "asset://photo",
          imageSize: size,
          onDecodedSwap: () => undefined,
        });
      },
      { initialProps: { tick: 0 } },
    );

    rerender({ tick: 1 });
    rerender({ tick: 2 });
    expect(getResourceCensus().byKind["image-decoded"]).toBe(1);
    expect(getResourceCensus().totals.acquired).toBe(1);
    unmount();
    expect(getResourceCensus().totals).toEqual({ acquired: 1, released: 1 });
  });
});
