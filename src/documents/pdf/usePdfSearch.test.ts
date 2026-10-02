// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";
import { PDF_SEARCH_CACHE_MAX_BYTES, readPdfPageText, usePdfSearch } from "./usePdfSearch";

const OPTIONS: SearchOptions = { matchCase: false, wholeWord: false };

function mockPage(text: string) {
  return {
    streamTextContent: () =>
      new ReadableStream({
        start(controller) {
          controller.enqueue({ items: text ? [{ str: text }] : [] });
          controller.close();
        },
      }),
  } as never;
}

function setup(pdf: unknown) {
  let provider: SearchProvider | null = null;
  const slotRefs = { current: new Map<number, HTMLDivElement>() };
  const hook = renderHook(() =>
    usePdfSearch({
      url: "file:///test.pdf",
      pdfRef: { current: pdf } as never,
      slotRefs,
      scrollRef: { current: null } as never,
      goToPage: vi.fn(),
      registerSearchProvider: (next) => {
        provider = next;
      },
    }),
  );
  return { ...hook, slotRefs, provider: () => provider as SearchProvider };
}

function ocrSlot(text?: string): HTMLDivElement {
  const slot = document.createElement("div");
  const layer = document.createElement("div");
  layer.className = "pdfOcrLayer";
  if (text !== undefined) {
    const span = document.createElement("span");
    span.textContent = text;
    layer.appendChild(span);
  }
  slot.appendChild(layer);
  return slot;
}

async function find(provider: SearchProvider, query: string): Promise<SearchResult> {
  let result!: SearchResult;
  await act(async () => {
    result = await provider.find(query, OPTIONS);
  });
  return result;
}

describe("readPdfPageText", () => {
  it("collects text from stream chunks, including native WKWebView text-layer output", async () => {
    const page = {
      streamTextContent: () =>
        new ReadableStream({
          start(controller) {
            controller.enqueue({
              items: [{ str: "Benchmark page 1" }, { type: "beginMarkedContent" }],
            });
            controller.enqueue({ items: [{ str: "of 40" }] });
            controller.close();
          },
        }),
    } as never;

    await expect(readPdfPageText(page)).resolves.toBe("Benchmark page 1 of 40");
  });
});

describe("usePdfSearch page text cache", () => {
  it("finds text injected for a scanned page whose PDF text layer is empty", async () => {
    const getPage = vi.fn(async () => mockPage(""));
    const { result, provider } = setup({ numPages: 1, getPage });

    act(() => result.current.setPageText(1, "OCR Invoice Number"));
    await expect(find(provider(), "invoice")).resolves.toMatchObject({ count: 1, activeIndex: 0 });
    expect(getPage).not.toHaveBeenCalled();
  });

  it("recounts an injected page while a query is already committed", async () => {
    const getPage = vi.fn(async () => mockPage(""));
    const { result, provider } = setup({ numPages: 1, getPage });

    await expect(find(provider(), "invoice")).resolves.toMatchObject({ count: 0, activeIndex: -1 });
    act(() => result.current.setPageText(1, "OCR Invoice Number"));

    await waitFor(() => expect(provider().next().count).toBe(1));
    expect(getPage).toHaveBeenCalledTimes(1);
  });

  it("notifies subscribers when OCR injection changes a committed result, but not FindBar actions", async () => {
    const getPage = vi.fn(async () => mockPage(""));
    const state = setup({ numPages: 1, getPage });
    const updates: Array<{ query: string; result: SearchResult }> = [];
    state.provider().subscribe?.((query, result) => updates.push({ query, result }));

    await expect(find(state.provider(), "invoice")).resolves.toMatchObject({ count: 0 });
    expect(updates).toHaveLength(0);

    act(() => state.result.current.setPageText(1, "OCR Invoice Number"));
    await waitFor(() =>
      expect(updates).toEqual([{ query: "invoice", result: { count: 1, activeIndex: 0 } }]),
    );

    await expect(find(state.provider(), "invoice")).resolves.toMatchObject({ count: 1 });
    expect(state.provider().next()).toEqual({ count: 1, activeIndex: 0 });
    expect(state.provider().prev()).toEqual({ count: 1, activeIndex: 0 });
    expect(updates).toHaveLength(1);
  });

  it("stops notifying an unsubscribed listener", async () => {
    const getPage = vi.fn(async () => mockPage(""));
    const state = setup({ numPages: 1, getPage });
    await find(state.provider(), "invoice");
    const updates: SearchResult[] = [];
    const unsubscribe = state.provider().subscribe?.((_query, result) => updates.push(result));

    act(() => state.result.current.setPageText(1, "OCR Invoice Number"));
    await waitFor(() => expect(updates).toEqual([{ count: 1, activeIndex: 0 }]));
    unsubscribe?.();

    act(() => state.result.current.setPageText(1, "No matching text"));
    await waitFor(() => expect(state.provider().next().count).toBe(0));
    expect(updates).toHaveLength(1);
  });

  it("drops search result listeners when the provider closes", async () => {
    const getPage = vi.fn(async () => mockPage(""));
    const state = setup({ numPages: 1, getPage });
    await find(state.provider(), "invoice");
    const updates: SearchResult[] = [];
    state.provider().subscribe?.((_query, result) => updates.push(result));

    act(() => state.provider().close());
    await find(state.provider(), "invoice");
    act(() => state.result.current.setPageText(1, "OCR Invoice Number"));
    await waitFor(() => expect(state.provider().next().count).toBe(1));
    expect(updates).toHaveLength(0);
  });

  it("preserves injected OCR text when Find closes and reopens", async () => {
    const getPage = vi.fn(async () => mockPage(""));
    const state = setup({ numPages: 1, getPage });

    act(() => state.result.current.setPageText(1, "OCR Invoice Number"));
    await expect(find(state.provider(), "invoice")).resolves.toEqual({ count: 1, activeIndex: 0 });

    act(() => state.provider().close());

    await expect(find(state.provider(), "invoice")).resolves.toEqual({ count: 1, activeIndex: 0 });
    expect(getPage).not.toHaveBeenCalled();
  });

  it("highlights OCR text when recognition lands before search", async () => {
    const getPage = vi.fn(async () => mockPage(""));
    const state = setup({ numPages: 1, getPage });
    const slot = ocrSlot("OCR Invoice Number");
    state.slotRefs.current.set(1, slot);

    act(() => state.result.current.setPageText(1, "OCR Invoice Number"));
    await expect(find(state.provider(), "invoice")).resolves.toMatchObject({ count: 1 });

    expect(slot.querySelectorAll(".pdfOcrLayer mark")).toHaveLength(1);
    expect(slot.querySelector(".pdfOcrLayer mark")?.textContent).toBe("Invoice");
  });

  it("re-highlights OCR text that mounts after search without retyping", async () => {
    const getPage = vi.fn(async () => mockPage(""));
    const state = setup({ numPages: 1, getPage });
    const slot = ocrSlot();
    state.slotRefs.current.set(1, slot);

    await expect(find(state.provider(), "invoice")).resolves.toMatchObject({ count: 0 });
    const span = document.createElement("span");
    span.textContent = "OCR Invoice Number";
    slot.querySelector(".pdfOcrLayer")?.appendChild(span);

    act(() => {
      state.result.current.setPageText(1, "OCR Invoice Number");
      state.result.current.rehighlight();
    });
    await waitFor(() => expect(state.provider().next().count).toBe(1));

    expect(slot.querySelectorAll(".pdfOcrLayer mark")).toHaveLength(1);
  });

  it("flattens stale marks in the OCR layer", async () => {
    const getPage = vi.fn(async () => mockPage("OCR Invoice Number"));
    const state = setup({ numPages: 1, getPage });
    const slot = ocrSlot("OCR Invoice Number");
    state.slotRefs.current.set(1, slot);

    await expect(find(state.provider(), "invoice")).resolves.toMatchObject({ count: 1 });
    expect(slot.querySelectorAll(".pdfOcrLayer mark")).toHaveLength(1);

    await expect(find(state.provider(), "missing")).resolves.toMatchObject({ count: 0 });
    expect(slot.querySelectorAll(".pdfOcrLayer mark")).toHaveLength(0);
    expect(slot.querySelector(".pdfOcrLayer span")?.textContent).toBe("OCR Invoice Number");
  });

  it("re-extracts invalidated page text on the next search", async () => {
    const getPage = vi
      .fn()
      .mockResolvedValueOnce(mockPage("old text"))
      .mockResolvedValueOnce(mockPage("new text"));
    const { result, provider } = setup({ numPages: 1, getPage });

    await expect(find(provider(), "old")).resolves.toMatchObject({ count: 1, activeIndex: 0 });
    act(() => result.current.invalidatePageText(1));
    await expect(find(provider(), "new")).resolves.toMatchObject({ count: 1, activeIndex: 0 });

    expect(getPage).toHaveBeenCalledTimes(2);
  });

  it("preserves ordinary PDF text page search behavior", async () => {
    const getPage = vi.fn(async () => mockPage("Needle ordinary needle"));
    const { provider } = setup({ numPages: 1, getPage });

    await expect(find(provider(), "needle")).resolves.toMatchObject({ count: 2, activeIndex: 0 });
    expect(getPage).toHaveBeenCalledTimes(1);
  });

  it("evicts oldest extracted pages once text cache reaches its byte bound", async () => {
    const pageText = "needle " + "x".repeat(Math.ceil(PDF_SEARCH_CACHE_MAX_BYTES / 2));
    const getPage = vi.fn(async (page: number) => mockPage(`${pageText} ${page}`));
    const { provider } = setup({ numPages: 3, getPage });

    await expect(find(provider(), "needle")).resolves.toMatchObject({ count: 3 });
    await expect(find(provider(), "needle")).resolves.toMatchObject({ count: 3 });

    // These page strings exceed bound individually, so they are not retained and are extracted again.
    expect(getPage.mock.calls.length).toBeGreaterThan(3);
    expect(getPage.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it("cancels a pending text stream when Find closes", async () => {
    let finishRead!: (result: { done: boolean; value?: { items: unknown[] } }) => void;
    const readPromise = new Promise<{ done: boolean; value?: { items: unknown[] } }>((resolve) => {
      finishRead = resolve;
    });
    const cancel = vi.fn(() => {
      finishRead({ done: true });
      return Promise.resolve();
    });
    const page = {
      streamTextContent: () => ({
        getReader: () => ({
          read: () => readPromise,
          cancel,
          releaseLock: vi.fn(),
        }),
      }),
    } as never;
    const getPage = vi.fn(async () => page);
    const state = setup({ numPages: 1, getPage });
    const pending = find(state.provider(), "needle");
    await waitFor(() => expect(getPage).toHaveBeenCalled());
    act(() => state.provider().close());
    await pending;
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
