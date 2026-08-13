// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HtmlSessionPages } from "../documents/html/sessionTypes";
import { useDocumentTabs } from "./useDocumentTabs";

afterEach(() => {
  vi.useRealTimers();
});

// editsRef + the per-path pub/sub ARE the unsaved-text store. A keystroke (writeEditsLive) mutates the
// ref and notifies ONLY that path's subscribers — no React state, so the reducer does NOT fire. An
// external write (writeEdits) bumps the reducer so App re-renders once and the controlled editor
// re-syncs. (Component-level proof that App itself doesn't re-render on a keystroke lives in
// App.test.tsx — the active pane's render counter staying flat.) A bug here = saving stale text, a
// dirty check that misses edits, or a stranded editor.
describe("useDocumentTabs", () => {
  it("a keystroke (writeEditsLive) mutates the ref + debounces subscribers without firing the reducer", () => {
    vi.useFakeTimers();
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useDocumentTabs();
    });
    const base = renders;
    const calls: string[] = [];
    let unsub = () => {};
    act(() => {
      unsub = result.current.subscribeEdits("a", () => calls.push("a"));
    });

    act(() => {
      result.current.writeEditsLive("a", "hello");
    });
    expect(result.current.editsRef.current.a).toBe("hello");
    expect(result.current.getEditSnapshot("a")).toBe("hello");
    expect(calls).toEqual([]); // live chrome waits for the burst to settle
    expect(renders).toBe(base); // the store hook did not re-render (no setState/reducer on a keystroke)
    act(() => {
      vi.advanceTimersByTime(90);
    });
    expect(calls).toEqual(["a"]); // subscriber fired once

    act(() => {
      unsub();
      result.current.writeEditsLive("a", "world");
      vi.advanceTimersByTime(90);
    });
    expect(calls).toEqual(["a"]); // unsubscribed → no further notify
    expect(result.current.editsRef.current.a).toBe("world");
    expect(renders).toBe(base); // still no reducer fire
    vi.useRealTimers();
  });

  it("an external write (writeEdits) updates the ref, notifies changed paths, and re-renders App once", () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useDocumentTabs();
    });
    const calls: string[] = [];
    act(() => {
      result.current.subscribeEdits("a", () => calls.push("a"));
    });
    const base = renders;
    act(() => {
      result.current.writeEdits((e) => ({ ...e, a: "external" }));
    });
    expect(result.current.editsRef.current.a).toBe("external");
    expect(result.current.getEditSnapshot("a")).toBe("external");
    expect(calls).toEqual(["a"]); // changed path notified so the bottom bar / tab title re-evaluate
    expect(renders).toBe(base + 1); // exactly one App re-render so the controlled editor re-syncs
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

  it("keeps image dirty paths in the tab-owned dirty store", () => {
    const { result } = renderHook(() => useDocumentTabs());
    act(() => result.current.setImageDirty((paths) => new Set(paths).add("photo.png")));
    expect(result.current.imageDirtyRef.current.has("photo.png")).toBe(true);
    expect(result.current.imageDirty.has("photo.png")).toBe(true);
  });

  it("writeHtmlPages updates ref + state immediately (no debounce — sub-page edits must be instantly visible to the quit guard)", () => {
    const { result } = renderHook(() => useDocumentTabs());
    const pages = {
      "D:\\site\\index.html": { "D:\\site\\index.html": { original: "a", edited: "b" } },
    } as unknown as HtmlSessionPages;
    act(() => {
      result.current.writeHtmlPages(() => pages);
    });
    expect(result.current.htmlPagesRef.current).toBe(pages);
    expect(result.current.htmlPages).toBe(pages);
  });

  it("writeHtmlPages notifies the entry-path subscriber so the bottom bar's html dirty re-evaluates live", () => {
    const { result } = renderHook(() => useDocumentTabs());
    const entry = "D:\\site\\index.html";
    let fired = 0;
    act(() => {
      result.current.subscribeEdits(entry, () => {
        fired += 1;
      });
    });
    act(() => {
      result.current.writeHtmlPages(
        () =>
          ({ [entry]: { [entry]: { original: "a", edited: "b" } } }) as unknown as HtmlSessionPages,
      );
    });
    expect(fired).toBe(1);
  });
});
