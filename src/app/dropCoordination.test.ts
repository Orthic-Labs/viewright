// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerMarkdownDropTarget, resetDropTargets, routeNativeDrop } from "./dropCoordination";

describe("drop coordination", () => {
  afterEach(() => {
    vi.useRealTimers();
    resetDropTargets();
    document.body.replaceChildren();
  });

  function target(consume: Parameters<typeof registerMarkdownDropTarget>[1]) {
    const host = document.createElement("div");
    document.body.append(host);
    registerMarkdownDropTarget(host, consume);
    return host;
  }

  it("consumes one image without opening it", async () => {
    const open = vi.fn();
    target(async (payload) => payload.paths);

    await routeNativeDrop({ paths: ["C:\\Docs\\Screenshot.PNG"] }, open);

    expect(open).not.toHaveBeenCalled();
  });

  it("opens one non-image path once", async () => {
    const open = vi.fn();

    await routeNativeDrop({ paths: ["C:\\Docs\\notes.md"] }, open);

    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith("C:\\Docs\\notes.md");
  });

  it("keeps mixed image consumption & fallback opens in source order", async () => {
    const open = vi.fn();
    const consumed: string[][] = [];
    target(async (payload) => {
      consumed.push(payload.paths);
      return payload.paths;
    });

    await routeNativeDrop(
      { paths: ["C:\\Docs\\first.png", "C:\\Docs\\notes.md", "C:\\Docs\\second.webp"] },
      open,
    );

    expect(consumed).toEqual([["C:\\Docs\\first.png", "C:\\Docs\\second.webp"]]);
    expect(open.mock.calls.map(([path]) => path)).toEqual(["C:\\Docs\\notes.md"]);
  });

  it("opens image paths when editor is unmounted", async () => {
    const open = vi.fn();
    const host = target(async (payload) => payload.paths);
    host.remove();

    await routeNativeDrop({ paths: ["C:\\Docs\\orphan.png"] }, open);

    expect(open).toHaveBeenCalledTimes(1);
  });

  it("opens image paths when editor is inactive", async () => {
    const open = vi.fn();
    const pane = document.createElement("section");
    pane.dataset.vrPaneState = "warm";
    const host = document.createElement("div");
    pane.append(host);
    document.body.append(pane);
    registerMarkdownDropTarget(host, async (payload) => payload.paths);

    await routeNativeDrop({ paths: ["C:\\Docs\\inactive.png"] }, open);

    expect(open).toHaveBeenCalledTimes(1);
  });

  it("opens image paths once when consumer times out", async () => {
    vi.useFakeTimers();
    const open = vi.fn();
    target(() => new Promise<readonly string[]>(() => {}));

    const routing = routeNativeDrop({ paths: ["C:\\Docs\\slow.png"] }, open);
    await vi.advanceTimersByTimeAsync(4_000);
    await routing;

    expect(open).toHaveBeenCalledTimes(1);
  });

  it("passes native viewport position through to the active consumer", async () => {
    const open = vi.fn();
    const consume = vi.fn(async (payload) => payload.paths);
    target(consume);

    await routeNativeDrop({ paths: ["C:\\Docs\\screen.png"], position: { x: 42, y: 84 } }, open);

    expect(consume).toHaveBeenCalledWith(
      { paths: ["C:\\Docs\\screen.png"], position: { x: 42, y: 84 } },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("aborts a timed-out consumer so late completion cannot claim the image", async () => {
    vi.useFakeTimers();
    const open = vi.fn();
    let release!: () => void;
    let signal!: AbortSignal;
    const done = new Promise<void>((resolve) => {
      release = resolve;
    });
    target(async (payload, context) => {
      signal = context.signal;
      await done;
      return context.isCancelled() ? [] : payload.paths;
    });

    const routing = routeNativeDrop({ paths: ["C:\\Docs\\late.png"] }, open);
    await vi.advanceTimersByTimeAsync(4_000);
    release();
    await routing;

    expect(signal.aborted).toBe(true);
    expect(open).toHaveBeenCalledWith("C:\\Docs\\late.png");
  });
});
