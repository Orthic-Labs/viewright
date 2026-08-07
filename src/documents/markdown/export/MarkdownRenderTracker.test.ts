// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownRenderTracker, waitForStableMarkdownRender } from "./MarkdownRenderTracker";

describe("MarkdownRenderTracker", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("tracks idempotent completion & render failures", () => {
    const tracker = new MarkdownRenderTracker();
    const finish = tracker.begin("KaTeX");
    tracker.fail("KaTeX", new Error("bad formula"));
    finish();
    finish();
    expect(tracker.snapshot()).toMatchObject({
      pending: 0,
      errors: ["KaTeX: bad formula"],
    });
  });

  it("waits for two stable animation frames", async () => {
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(performance.now());
      return 1;
    });
    const tracker = new MarkdownRenderTracker();
    await expect(waitForStableMarkdownRender(tracker, 100)).resolves.toEqual([]);
  });
});
