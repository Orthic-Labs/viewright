// @vitest-environment happy-dom

import { fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PdfThumbnails } from "./PdfThumbnails";

type ObserverCallback = (entries: IntersectionObserverEntry[]) => void;

describe("PdfThumbnails", () => {
  const observedPages: number[] = [];
  let clientHeightDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    observedPages.length = 0;
    clientHeightDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => 600,
    });
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (this: unknown, _callback: ObserverCallback) {
        return {
          observe: (target: Element) =>
            observedPages.push(Number((target as HTMLElement).dataset.page)),
          disconnect: vi.fn(),
          unobserve: vi.fn(),
          takeRecords: vi.fn(() => []),
          root: null,
          rootMargin: "",
          thresholds: [],
        };
      }),
    );
    vi.stubGlobal(
      "ResizeObserver",
      vi.fn(function (this: unknown) {
        return { observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn() };
      }),
    );
  });

  afterEach(() => {
    if (clientHeightDescriptor)
      Object.defineProperty(HTMLElement.prototype, "clientHeight", clientHeightDescriptor);
    vi.unstubAllGlobals();
  });

  it("observes newly mounted thumbnail slots after the rail window scrolls", async () => {
    const { container } = render(
      <PdfThumbnails
        pdf={{} as never}
        numPages={100}
        current={1}
        rotation={0}
        onSelect={vi.fn()}
      />,
    );

    const rail = container.firstElementChild as HTMLDivElement;
    fireEvent.scroll(rail, { target: { scrollTop: 1_500 } });

    await waitFor(() => expect(observedPages).toContain(10));
  });

  it(
    "renders under the print rendering intent, not display — the main pane's page.render() runs " +
      "under display on the SAME cached PDFPageProxy (pdf.js caches proxies per document), and pdf.js " +
      "keys concurrent render state by intent; two display renders on one page proxy collide and one " +
      "comes back blank",
    async () => {
      // Real IntersectionObserver behavior for this test: observing a slot immediately reports it visible.
      vi.stubGlobal(
        "IntersectionObserver",
        vi.fn(function (this: unknown, callback: ObserverCallback) {
          return {
            observe: (target: Element) =>
              callback([{ target, isIntersecting: true } as IntersectionObserverEntry]),
            disconnect: vi.fn(),
            unobserve: vi.fn(),
            takeRecords: vi.fn(() => []),
            root: null,
            rootMargin: "",
            thresholds: [],
          };
        }),
      );

      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
        {} as CanvasRenderingContext2D,
      );
      const renderCalls: Array<{ intent?: string }> = [];
      const page = {
        rotate: 0,
        getViewport: () => ({ width: 100, height: 200 }),
        render: vi.fn((opts: { intent?: string }) => {
          renderCalls.push(opts);
          return { promise: Promise.resolve() };
        }),
      };
      const pdf = { getPage: vi.fn(async () => page) };

      render(
        <PdfThumbnails
          pdf={pdf as never}
          numPages={1}
          current={1}
          rotation={0}
          onSelect={vi.fn()}
        />,
      );

      await waitFor(() => expect(page.render).toHaveBeenCalled());
      expect(renderCalls[0]?.intent).toBe("print");
    },
  );
});
