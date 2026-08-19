// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { useRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({
  openExternal: vi.fn(async () => {}),
  grantRelativeFile: vi.fn(async (): Promise<string | null> => null),
  openFileDialog: vi.fn(async () => null),
}));
vi.mock("../../state/tauriBridge", () => bridge);

import { useHtmlNavigation } from "./useHtmlNavigation";

function useNav(onOpenPath?: (path: string, opts?: { background?: boolean }) => void) {
  const scrollYRef = useRef(0);
  return useHtmlNavigation({ entryPath: "D:\\site\\index.html", scrollYRef, onOpenPath });
}

describe("useHtmlNavigation · handleHref link routing", () => {
  beforeEach(() => vi.clearAllMocks());

  // An http(s) link followed FROM a document goes to the OS browser. The in-app web tab cannot
  // render most real sites — they refuse framing (X-Frame-Options / frame-ancestors CSP) and come
  // up blank — so the browser is the correct target. The explicit Open-URL dialog still uses the
  // in-app web preview; that path does not go through handleHref.
  it("loopback URL → opens the OS browser, not an in-app web tab", async () => {
    const { result } = renderHook(() => useNav());
    const opened: string[] = [];
    const on = (e: Event) => opened.push((e as CustomEvent<string>).detail);
    window.addEventListener("viewright:open-url-tab", on);
    await act(async () => {
      await result.current.handleHref("http://localhost:8799/");
    });
    window.removeEventListener("viewright:open-url-tab", on);
    expect(opened).toEqual([]);
    expect(bridge.openExternal).toHaveBeenCalledWith("http://localhost:8799/");
  });

  it("real external URL → opens the OS browser, not an in-app web tab", async () => {
    const { result } = renderHook(() => useNav());
    const opened: string[] = [];
    const on = (e: Event) => opened.push((e as CustomEvent<string>).detail);
    window.addEventListener("viewright:open-url-tab", on);
    await act(async () => {
      await result.current.handleHref("https://example.com/");
    });
    window.removeEventListener("viewright:open-url-tab", on);
    expect(opened).toEqual([]);
    expect(bridge.openExternal).toHaveBeenCalledWith("https://example.com/");
  });

  it("relative local link → never goes to the browser (resolves in-app)", async () => {
    const { result } = renderHook(() => useNav());
    await act(async () => {
      await result.current.handleHref("page2.html");
    });
    expect(bridge.openExternal).not.toHaveBeenCalled();
    expect(bridge.grantRelativeFile).toHaveBeenCalled();
  });

  // Ctrl/middle-click new-tab: a local HTML link must open as its OWN document tab (onOpenPath) in the
  // BACKGROUND (don't switch away — keeps the current doc's scroll), not navigate the preview in place.
  it("newTab on a local HTML link opens it as a background document tab, not in-place", async () => {
    bridge.grantRelativeFile.mockResolvedValueOnce("D:\\site\\page2.html");
    const opened: Array<{ path: string; opts?: { background?: boolean } }> = [];
    const { result } = renderHook(() => useNav((path, opts) => opened.push({ path, opts })));
    await act(async () => {
      await result.current.handleHref("page2.html", true);
    });
    expect(opened).toEqual([{ path: "D:\\site\\page2.html", opts: { background: true } }]);
    expect(bridge.openExternal).not.toHaveBeenCalled();
  });

  it("a normal (non-newTab) relative link does NOT open a background tab (navigates in place)", async () => {
    bridge.grantRelativeFile.mockResolvedValueOnce("D:\\site\\page2.html");
    const opened: Array<{ path: string; opts?: { background?: boolean } }> = [];
    const { result } = renderHook(() => useNav((path, opts) => opened.push({ path, opts })));
    await act(async () => {
      await result.current.handleHref("page2.html"); // normal click → in-place nav, not onOpenPath
    });
    expect(opened).toEqual([]); // html in-place navigation doesn't call onOpenPath
  });
});
