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

  // Regression: a loopback link clicked in a disk HTML preview must open as a VR web tab (in-app),
  // NOT the OS browser — matching the URL-preview behavior. (It was going to openExternal → browser.)
  it("loopback URL → opens a VR web tab via viewright:open-url-tab, not the browser", async () => {
    const { result } = renderHook(() => useNav());
    const opened: string[] = [];
    const on = (e: Event) => opened.push((e as CustomEvent<string>).detail);
    window.addEventListener("viewright:open-url-tab", on);
    await act(async () => {
      await result.current.handleHref("http://localhost:8799/");
    });
    window.removeEventListener("viewright:open-url-tab", on);
    expect(opened.length).toBe(1);
    expect(bridge.openExternal).not.toHaveBeenCalled();
  });

  it("real external URL → opens a VR web tab, not the OS browser", async () => {
    const { result } = renderHook(() => useNav());
    const opened: string[] = [];
    const on = (e: Event) => opened.push((e as CustomEvent<string>).detail);
    window.addEventListener("viewright:open-url-tab", on);
    await act(async () => {
      await result.current.handleHref("https://example.com/");
    });
    window.removeEventListener("viewright:open-url-tab", on);
    expect(opened).toEqual(["https://example.com/"]);
    expect(bridge.openExternal).not.toHaveBeenCalled();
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

