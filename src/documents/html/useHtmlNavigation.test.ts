// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { useRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({
  openExternal: vi.fn(async () => {}),
  grantRelativeFile: vi.fn(async () => null),
  openFileDialog: vi.fn(async () => null),
}));
vi.mock("../../state/bridge", () => bridge);

import { useHtmlNavigation } from "./useHtmlNavigation";

function useNav() {
  const scrollYRef = useRef(0);
  return useHtmlNavigation({ entryPath: "D:\\site\\index.html", scrollYRef });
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

  it("real external URL → opens in the OS browser (openExternal)", async () => {
    const { result } = renderHook(() => useNav());
    await act(async () => {
      await result.current.handleHref("https://example.com/");
    });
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
});
