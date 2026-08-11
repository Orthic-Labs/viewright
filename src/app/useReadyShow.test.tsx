// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const win = vi.hoisted(() => {
  let resizeListener: ((event: { payload: { width: number; height: number } }) => void) | undefined;
  return {
    setBackgroundColor: vi.fn(async () => {}),
    show: vi.fn(async () => {}),
    onResized: vi.fn(async (listener: typeof resizeListener) => {
      resizeListener = listener;
      return () => {};
    }),
    emitResize: (width: number, height: number) => resizeListener?.({ payload: { width, height } }),
  };
});
const diagnostics = vi.hoisted(() => ({ logError: vi.fn(), logPerf: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => win }));
vi.mock("../state/diagnostics", () => diagnostics);

describe("useReadyShow", () => {
  it("prepaints, runs beforeShow, then shows once after first layout commit", async () => {
    Object.defineProperty(window, "__TAURI_INTERNALS__", { value: {}, configurable: true });
    document.documentElement.style.setProperty("--reader-surface", "#F7F3EC");
    document.body.innerHTML =
      '<section data-testid="html-pane" data-vr-pane-state="active"><iframe data-vr-html-surface="rgb(16, 16, 16)"></iframe></section><section data-testid="markdown-pane" data-vr-pane-state="inactive"></section>';
    const { useReadyShow } = await import("./useReadyShow");
    const beforeShow = vi.fn(async () => {});
    function Root() {
      useReadyShow(beforeShow);
      return null;
    }

    render(<Root />);
    await vi.waitFor(() => expect(win.show).toHaveBeenCalledOnce());
    expect(win.setBackgroundColor).toHaveBeenCalledWith([16, 16, 16, 255]);
    expect(win.setBackgroundColor).toHaveBeenCalledBefore(beforeShow);
    expect(beforeShow).toHaveBeenCalledBefore(win.show);
    expect(win.onResized).toHaveBeenCalledOnce();
    win.emitResize(1920, 1080);
    await new Promise((resolve) => window.setTimeout(resolve, 160));
    expect(diagnostics.logPerf).toHaveBeenCalledWith(
      "window:resize",
      expect.any(Number),
      "1920x1080",
    );
    document.querySelector("iframe")!.dataset.vrHtmlSurface = "rgba(32, 32, 32, 1)";
    await vi.waitFor(() =>
      expect(win.setBackgroundColor).toHaveBeenLastCalledWith([32, 32, 32, 255]),
    );
    document
      .querySelector("[data-testid=html-pane]")!
      .setAttribute("data-vr-pane-state", "inactive");
    document
      .querySelector("[data-testid=markdown-pane]")!
      .setAttribute("data-vr-pane-state", "active");
    document.documentElement.style.setProperty("--reader-surface", "#303030");
    await vi.waitFor(() => expect(win.setBackgroundColor).toHaveBeenLastCalledWith("#303030"));
    document.documentElement.style.removeProperty("--reader-surface");
    document.body.innerHTML = "";
    delete (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });
});
