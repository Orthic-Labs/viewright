// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";
import { readPdfPageText, usePdfSearch } from "./usePdfSearch";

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
  const hook = renderHook(() =>
    usePdfSearch({
      url: "file:///test.pdf",
      pdfRef: { current: pdf } as never,
      slotRefs: { current: new Map() } as never,
      scrollRef: { current: null } as never,
      goToPage: vi.fn(),
      registerSearchProvider: (next) => {
        provider = next;
      },
    }),
  );
  return { ...hook, provider: () => provider as SearchProvider };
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
});
