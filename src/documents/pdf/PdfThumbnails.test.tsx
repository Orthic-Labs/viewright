// @vitest-environment happy-dom

import { act, fireEvent, render, waitFor } from "@testing-library/react";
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

  it("drops a late raster from a superseded rotation generation", async () => {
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
    const renders: Array<{ resolve: () => void; cancel: ReturnType<typeof vi.fn> }> = [];
    const page = {
      rotate: 0,
      getViewport: ({ rotation }: { rotation: number }) => ({ width: 100, height: 200, rotation }),
      render: vi.fn(
        ({ canvas, viewport }: { canvas: HTMLCanvasElement; viewport: { rotation: number } }) => {
          canvas.dataset.rotation = String(viewport.rotation);
          let resolve!: () => void;
          const promise = new Promise<void>((done) => {
            resolve = done;
          });
          const cancel = vi.fn();
          renders.push({ resolve, cancel });
          return { promise, cancel };
        },
      ),
    };
    const pdf = { getPage: vi.fn(async () => page) };
    const view = render(
      <PdfThumbnails pdf={pdf as never} numPages={1} current={1} rotation={0} onSelect={vi.fn()} />,
    );
    await waitFor(() => expect(renders).toHaveLength(1));

    view.rerender(
      <PdfThumbnails
        pdf={pdf as never}
        numPages={1}
        current={1}
        rotation={90}
        onSelect={vi.fn()}
      />,
    );
    await waitFor(() => expect(renders).toHaveLength(2));
    await act(async () => {
      renders[1].resolve();
      await Promise.resolve();
    });
    await act(async () => {
      renders[0].resolve();
      await Promise.resolve();
    });
    expect(view.container.querySelector("canvas")?.dataset.rotation).toBe("90");
    expect(renders[0].cancel).toHaveBeenCalledTimes(1);
  });

  it("keeps a replacement retry marker when an old render fails late", async () => {
    const observerCallbacks: ObserverCallback[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (this: unknown, callback: ObserverCallback) {
        observerCallbacks.push(callback);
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
    const renders: Array<{
      reject: (reason?: unknown) => void;
      resolve: () => void;
      cancel: ReturnType<typeof vi.fn>;
    }> = [];
    const page = {
      rotate: 0,
      getViewport: ({ rotation }: { rotation: number }) => ({ width: 100, height: 200, rotation }),
      render: vi.fn(({ canvas }: { canvas: HTMLCanvasElement }) => {
        let resolve!: () => void;
        let reject!: (reason?: unknown) => void;
        const promise = new Promise<void>((done, fail) => {
          resolve = done;
          reject = fail;
        });
        const cancel = vi.fn();
        renders.push({ reject, resolve, cancel });
        canvas.dataset.render = String(renders.length);
        return { promise, cancel };
      }),
    };
    const pdf = { getPage: vi.fn(async () => page) };
    const view = render(
      <PdfThumbnails pdf={pdf as never} numPages={1} current={1} rotation={0} onSelect={vi.fn()} />,
    );
    await waitFor(() => expect(renders).toHaveLength(1));

    view.rerender(
      <PdfThumbnails
        pdf={pdf as never}
        numPages={1}
        current={1}
        rotation={90}
        onSelect={vi.fn()}
      />,
    );
    await waitFor(() => expect(renders).toHaveLength(2));
    await act(async () => {
      renders[0].reject(new Error("superseded"));
      await Promise.resolve();
    });
    await act(async () => {
      renders[1].resolve();
      await Promise.resolve();
    });

    const slot = view.container.querySelector('[data-page="1"]') as HTMLElement;
    await act(async () => {
      observerCallbacks[1]?.([{ target: slot, isIntersecting: true } as IntersectionObserverEntry]);
      await Promise.resolve();
    });
    expect(renders).toHaveLength(2);
  });
});
