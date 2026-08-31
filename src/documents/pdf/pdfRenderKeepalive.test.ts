// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acquirePdfRenderKeepalive } from "./pdfRenderKeepalive";

describe("PDF render animation-frame keepalive", () => {
  let nativeRequest: typeof window.requestAnimationFrame;
  let nativeCancel: typeof window.cancelAnimationFrame;
  let queuedFrame: FrameRequestCallback | null;
  let release: (() => void) | null;

  beforeEach(() => {
    vi.useFakeTimers();
    queuedFrame = null;
    release = null;
    nativeRequest = vi.fn((callback: FrameRequestCallback) => {
      queuedFrame = callback;
      return 41;
    });
    nativeCancel = vi.fn();
    window.requestAnimationFrame = nativeRequest;
    window.cancelAnimationFrame = nativeCancel;
  });

  afterEach(() => {
    release?.();
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("falls back when WebKit does not deliver a frame", () => {
    release = acquirePdfRenderKeepalive();
    const callback = vi.fn();
    window.requestAnimationFrame(callback);

    vi.advanceTimersByTime(100);

    expect(callback).toHaveBeenCalledOnce();
    expect(nativeCancel).toHaveBeenCalledWith(41);
  });

  it("uses native frame once when frames are flowing", () => {
    release = acquirePdfRenderKeepalive();
    const callback = vi.fn();
    window.requestAnimationFrame(callback);

    queuedFrame?.(16);
    vi.advanceTimersByTime(100);

    expect(callback).toHaveBeenCalledOnce();
    expect(callback).toHaveBeenCalledWith(16);
  });

  it("cancels native frame plus fallback", () => {
    release = acquirePdfRenderKeepalive();
    const callback = vi.fn();
    const frame = window.requestAnimationFrame(callback);

    window.cancelAnimationFrame(frame);
    vi.advanceTimersByTime(100);

    expect(callback).not.toHaveBeenCalled();
    expect(nativeCancel).toHaveBeenCalledWith(41);
  });

  it("stays installed until every concurrent render releases it", () => {
    release = acquirePdfRenderKeepalive();
    const releaseSecond = acquirePdfRenderKeepalive();
    const wrappedRequest = window.requestAnimationFrame;

    release();
    release = null;
    expect(window.requestAnimationFrame).toBe(wrappedRequest);

    releaseSecond();
    expect(window.requestAnimationFrame).toBe(nativeRequest);
    expect(window.cancelAnimationFrame).toBe(nativeCancel);
  });
});
