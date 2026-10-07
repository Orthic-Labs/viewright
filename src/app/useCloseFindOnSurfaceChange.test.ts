// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useCloseFindOnSurfaceChange } from "./useCloseFindOnSurfaceChange";

describe("useCloseFindOnSurfaceChange", () => {
  it("tolerates a missing handler", () => {
    const { rerender } = renderHook(
      ({ showSource }) => useCloseFindOnSurfaceChange(showSource, true, undefined),
      { initialProps: { showSource: false } },
    );

    expect(() => rerender({ showSource: true })).not.toThrow();
  });
});
