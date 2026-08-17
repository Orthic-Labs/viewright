// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useCloseFindOnSurfaceChange } from "./useCloseFindOnSurfaceChange";

describe("useCloseFindOnSurfaceChange", () => {
  it("closes find when the surface switches in either direction", () => {
    // Rendered and source register into the SAME path-scoped provider slot, so the switch silently
    // retargets an open query at different text. HTML, Markdown and MDX all have this split.
    const onCloseFind = vi.fn();
    const { rerender } = renderHook(
      ({ showSource }) => useCloseFindOnSurfaceChange(showSource, true, onCloseFind),
      { initialProps: { showSource: false } },
    );
    expect(onCloseFind).not.toHaveBeenCalled();

    rerender({ showSource: true });
    expect(onCloseFind).toHaveBeenCalledTimes(1);

    rerender({ showSource: false });
    expect(onCloseFind).toHaveBeenCalledTimes(2);
  });

  it("does nothing while find is closed", () => {
    const onCloseFind = vi.fn();
    const { rerender } = renderHook(
      ({ showSource }) => useCloseFindOnSurfaceChange(showSource, false, onCloseFind),
      { initialProps: { showSource: false } },
    );

    rerender({ showSource: true });

    expect(onCloseFind).not.toHaveBeenCalled();
  });

  it("does not fire on unrelated re-renders", () => {
    // Re-rendering for any other reason must not close a find the user is still using.
    const onCloseFind = vi.fn();
    const { rerender } = renderHook(
      ({ showSource }) => useCloseFindOnSurfaceChange(showSource, true, onCloseFind),
      { initialProps: { showSource: true } },
    );

    rerender({ showSource: true });
    rerender({ showSource: true });

    expect(onCloseFind).not.toHaveBeenCalled();
  });

  it("tolerates a missing handler", () => {
    const { rerender } = renderHook(
      ({ showSource }) => useCloseFindOnSurfaceChange(showSource, true, undefined),
      { initialProps: { showSource: false } },
    );

    expect(() => rerender({ showSource: true })).not.toThrow();
  });
});
