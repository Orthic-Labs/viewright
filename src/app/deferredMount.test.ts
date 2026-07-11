import { describe, expect, it, vi } from "vitest";
import { scheduleAfterPaint } from "./deferredMount";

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
