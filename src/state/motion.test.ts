import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollBehaviorForMotion } from "./motion";

describe("scrollBehaviorForMotion", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("disables smooth scroll when the user prefers reduced motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    expect(scrollBehaviorForMotion()).toBe("auto");
  });
});
