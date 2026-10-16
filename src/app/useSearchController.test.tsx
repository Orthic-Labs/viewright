// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SearchProvider } from "../documents/types";
import { useSearchController } from "./useSearchController";

function fakeProvider(): SearchProvider {
  return { close: vi.fn() } as unknown as SearchProvider;
}

describe("useSearchController callback identity", () => {
  it("keeps find callbacks stable across a find session", () => {
    const { result, rerender } = renderHook(
      ({ path }: { path: string | null }) => useSearchController(path, null),
      { initialProps: { path: "a.txt" as string | null } },
    );
    const first = {
      register: result.current.registerSearchProvider,
      openFind: result.current.openFind,
      openFindAll: result.current.openFindAll,
      closeFind: result.current.closeFind,
      toggleFind: result.current.toggleFind,
    };

    const provider = fakeProvider();
    act(() => result.current.registerSearchProvider("a.txt", provider));
    act(() => result.current.openFind(false));
    rerender({ path: "a.txt" });
    act(() => result.current.toggleFind(true));
    rerender({ path: "a.txt" });
    act(() => result.current.toggleFind(true));
    rerender({ path: "a.txt" });

    expect(result.current.registerSearchProvider).toBe(first.register);
    expect(result.current.openFind).toBe(first.openFind);
    expect(result.current.openFindAll).toBe(first.openFindAll);
    expect(result.current.closeFind).toBe(first.closeFind);
    expect(result.current.toggleFind).toBe(first.toggleFind);
  });

  it("closes the live provider when toggling the same find mode off", () => {
    const { result } = renderHook(() => useSearchController("a.txt", null));
    const provider = fakeProvider();
    act(() => result.current.registerSearchProvider("a.txt", provider));
    act(() => result.current.openFind(false));
    act(() => result.current.toggleFind(false));
    expect(provider.close).toHaveBeenCalledTimes(1);
    expect(result.current.findOpen).toBe(false);
  });
});
