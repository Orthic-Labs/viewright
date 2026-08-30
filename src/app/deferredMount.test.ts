import { describe, expect, it, vi } from "vitest";
import { scheduleAfterPaint, scheduleAfterPaintOrDelay } from "./deferredMount";

describe("scheduleAfterPaint", () => {
  it("runs only after two animation frames", () => {
    const callbacks = new Map<number, FrameRequestCallback>();
    let nextId = 0;
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      const id = ++nextId;
      callbacks.set(id, callback);
      return id;
    });
    const cancelFrame = vi.fn((id: number) => callbacks.delete(id));
    const run = vi.fn();

    scheduleAfterPaint(run, requestFrame, cancelFrame);
    expect(run).not.toHaveBeenCalled();
    callbacks.get(1)?.(16);
    expect(run).not.toHaveBeenCalled();
    callbacks.get(2)?.(32);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("cancels either pending frame", () => {
    const callbacks = new Map<number, FrameRequestCallback>();
    let nextId = 0;
    const requestFrame = (callback: FrameRequestCallback) => {
      const id = ++nextId;
      callbacks.set(id, callback);
      return id;
    };
    const cancelFrame = (id: number) => callbacks.delete(id);
    const run = vi.fn();

    const cancelFirst = scheduleAfterPaint(run, requestFrame, cancelFrame);
    cancelFirst();
    callbacks.get(1)?.(16);

    const cancelSecond = scheduleAfterPaint(run, requestFrame, cancelFrame);
    callbacks.get(2)?.(32);
    cancelSecond();
    callbacks.get(3)?.(48);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("scheduleAfterPaintOrDelay", () => {
  function harness() {
    const frames = new Map<number, FrameRequestCallback>();
    const timers = new Map<number, () => void>();
    let nextFrame = 0;
    let nextTimer = 0;
    return {
      frames,
      timers,
      requestFrame: (callback: FrameRequestCallback) => {
        const id = ++nextFrame;
        frames.set(id, callback);
        return id;
      },
      cancelFrame: (id: number) => frames.delete(id),
      setTimer: (callback: () => void) => {
        const id = ++nextTimer;
        timers.set(id, callback);
        return id;
      },
      clearTimer: (id: number) => timers.delete(id),
    };
  }

  it("uses two frames when animation frames flow", () => {
    const h = harness();
    const run = vi.fn();
    scheduleAfterPaintOrDelay(run, h);

    h.frames.get(1)?.(16);
    h.frames.get(2)?.(32);

    expect(run).toHaveBeenCalledTimes(1);
    expect(h.timers.size).toBe(0);
  });

  it("falls back when animation frames are suspended", () => {
    const h = harness();
    const run = vi.fn();
    scheduleAfterPaintOrDelay(run, h);

    h.timers.get(1)?.();

    expect(run).toHaveBeenCalledTimes(1);
    expect(h.frames.size).toBe(0);
  });

  it("cancels both paths", () => {
    const h = harness();
    const run = vi.fn();
    const cancel = scheduleAfterPaintOrDelay(run, h);
    cancel();

    h.frames.get(1)?.(16);
    h.timers.get(1)?.();

    expect(run).not.toHaveBeenCalled();
    expect(h.frames.size).toBe(0);
    expect(h.timers.size).toBe(0);
  });
});
