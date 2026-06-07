// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HtmlSessionPages } from "../documents/html/sessionTypes";
import { useDocumentTabs } from "./useDocumentTabs";

// The subtle, data-loss-adjacent core: the synchronous *Ref mirrors (so a save/close in the same tick
// as a keystroke reads the latest text) vs the debounced React `edits` state. A bug here = saving
// stale content or a dirty check that misses unsaved edits.
describe("useDocumentTabs", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("writeEdits mirrors synchronously but debounces the edits state by 150ms", () => {
    const { result } = renderHook(() => useDocumentTabs());
    act(() => {
      result.current.writeEdits((e) => ({ ...e, a: "hello" }));
    });
    // The ref is the source of truth for save/dirty — readable immediately.
    expect(result.current.editsRef.current.a).toBe("hello");
    // The React state is still empty until the debounce fires.
    expect(result.current.edits.a).toBeUndefined();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(result.current.edits.a).toBe("hello");
  });

  it("coalesces rapid writes — only the latest value flushes once", () => {
    const { result } = renderHook(() => useDocumentTabs());
    act(() => {
      result.current.writeEdits((e) => ({ ...e, a: "1" }));
      result.current.writeEdits((e) => ({ ...e, a: "2" }));
      result.current.writeEdits((e) => ({ ...e, a: "3" }));
    });
    expect(result.current.editsRef.current.a).toBe("3");
    expect(result.current.edits.a).toBeUndefined(); // nothing flushed mid-burst
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(result.current.edits.a).toBe("3");
  });

  it("setDocxDirty updates the sync ref + state for both a direct value and an updater fn", () => {
    const { result } = renderHook(() => useDocumentTabs());
    act(() => {
      result.current.setDocxDirty(new Set(["x"]));
    });
    expect(result.current.docxDirtyRef.current.has("x")).toBe(true);
    expect(result.current.docxDirty.has("x")).toBe(true);
    act(() => {
      result.current.setDocxDirty((prev) => {
        const n = new Set(prev);
        n.add("y");
        return n;
      });
    });
    // The updater must see the prior value via the ref (the bug the audit flagged: an unsafe cast that
    // only works because every caller passes a function — verify both forms here).
    expect(result.current.docxDirtyRef.current.has("x")).toBe(true);
    expect(result.current.docxDirtyRef.current.has("y")).toBe(true);
    expect(result.current.docxDirty.has("y")).toBe(true);
  });

  it("writeHtmlPages updates ref + state immediately (no debounce — sub-page edits must be instantly visible to the quit guard)", () => {
    const { result } = renderHook(() => useDocumentTabs());
    const pages = { "D:\\site\\index.html": { "D:\\site\\index.html": { original: "a", edited: "b" } } } as unknown as HtmlSessionPages;
    act(() => {
      result.current.writeHtmlPages(() => pages);
    });
    expect(result.current.htmlPagesRef.current).toBe(pages);
    expect(result.current.htmlPages).toBe(pages);
  });
});
