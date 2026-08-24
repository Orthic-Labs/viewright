// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollPosIntoView } from "./cmScroll";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("scrollPosIntoView", () => {
  it("remeasures after paint when offscreen line geometry was estimated", () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });

    let painted = false;
    const scrollDOM = {
      clientHeight: 100,
      scrollHeight: 2_000,
      scrollTop: 0,
    };
    const view = {
      dom: { isConnected: true },
      state: { doc: { length: 2_000 } },
      scrollDOM,
      lineBlockAt: vi.fn(() => ({
        height: 20,
        top: painted ? 1_400 : 1_000,
      })),
      requestMeasure: vi.fn(
        ({ read, write }: { read?: () => unknown; write: (value?: unknown) => void }) => {
          write(read?.());
        },
      ),
    };

    scrollPosIntoView(view as never, 1_500);
    expect(scrollDOM.scrollTop).toBe(960);

    painted = true;
    while (frames.length) frames.shift()?.(0);

    expect(scrollDOM.scrollTop).toBe(1_360);
  });

  it("cancels stale corrections when a newer match is selected", () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });

    const scrollDOM = {
      clientHeight: 100,
      scrollHeight: 2_000,
      scrollTop: 0,
    };
    const view = {
      dom: { isConnected: true },
      state: { doc: { length: 2_000 } },
      scrollDOM,
      lineBlockAt: vi.fn((pos: number) => ({ height: 20, top: pos })),
      requestMeasure: vi.fn(
        ({ read, write }: { read?: () => unknown; write: (value?: unknown) => void }) => {
          write(read?.());
        },
      ),
    };

    scrollPosIntoView(view as never, 400);
    scrollPosIntoView(view as never, 1_500);
    while (frames.length) frames.shift()?.(0);

    expect(scrollDOM.scrollTop).toBe(1_460);
  });
});
