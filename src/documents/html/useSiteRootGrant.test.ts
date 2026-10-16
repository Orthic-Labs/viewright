import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({
  grantSiteRoot: vi.fn(),
  chooseSiteRoot: vi.fn(),
  revokeSiteRoot: vi.fn(async () => {}),
}));
vi.mock("../../state/tauriBridge", () => bridge);

import { useSiteRootGrant } from "./useSiteRootGrant";

describe("useSiteRootGrant notice -> choose -> re-grant", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bridge.grantSiteRoot.mockResolvedValue({ token: "t1", root: "/a/site", markerFound: false });
  });

  it("surfaces markerFound=false, swaps the grant on choose, and revokes the old token", async () => {
    bridge.chooseSiteRoot.mockResolvedValue({ token: "t2", root: "/a", markerFound: true });
    const { result } = renderHook(() => useSiteRootGrant("/a/site/index.html"));
    await waitFor(() => expect(result.current.siteRoot?.token).toBe("t1"));
    expect(result.current.siteRoot?.markerFound).toBe(false);

    await act(async () => {
      await result.current.chooseRoot();
    });
    expect(bridge.chooseSiteRoot).toHaveBeenCalledWith("/a/site/index.html");
    expect(result.current.siteRoot).toEqual({ token: "t2", root: "/a", markerFound: true });
    expect(bridge.revokeSiteRoot).toHaveBeenCalledWith("t1");
  });

  it("keeps the current grant when the pick is cancelled or refused", async () => {
    bridge.chooseSiteRoot.mockResolvedValue(null);
    const { result } = renderHook(() => useSiteRootGrant("/a/site/index.html"));
    await waitFor(() => expect(result.current.siteRoot?.token).toBe("t1"));
    await act(async () => {
      await result.current.chooseRoot();
    });
    expect(result.current.siteRoot?.token).toBe("t1");
    expect(bridge.revokeSiteRoot).not.toHaveBeenCalled();
  });

  it("revokes the live (chosen) token on unmount", async () => {
    bridge.chooseSiteRoot.mockResolvedValue({ token: "t2", root: "/a", markerFound: true });
    const { result, unmount } = renderHook(() => useSiteRootGrant("/a/site/index.html"));
    await waitFor(() => expect(result.current.siteRoot?.token).toBe("t1"));
    await act(async () => {
      await result.current.chooseRoot();
    });
    bridge.revokeSiteRoot.mockClear();
    unmount();
    expect(bridge.revokeSiteRoot).toHaveBeenCalledWith("t2");
  });
});
