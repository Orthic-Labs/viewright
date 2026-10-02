// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const printCurrentWebview = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../state/tauriBridge", () => ({ printCurrentWebview }));
const openPrintPreviewWindow = vi.hoisted(() => vi.fn(async () => false));
vi.mock("./nativePrintPreview", () => ({ openPrintPreviewWindow }));
vi.mock("../platform", () => ({ isWindows: () => true }));

const getDocument = vi.hoisted(() => vi.fn());
const GlobalWorkerOptions = vi.hoisted(() => ({ workerSrc: "" }));
vi.mock("pdfjs-dist", () => ({ getDocument, GlobalWorkerOptions }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "worker-url" }));

import {
  printDocumentContent,
  printHtmlMarkup,
  printImageDataUrl,
  printIsolatedHtmlMarkup,
  printPdf,
  printPdfDocument,
} from "./documentPrinting";

function flushMicrotasks() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// jsdom's HTMLImageElement has no `decode()` at all — define it once so individual tests can
// override its behavior with vi.spyOn (which requires the property to already exist).
if (!("decode" in HTMLImageElement.prototype)) {
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    writable: true,
    value: () => Promise.resolve(),
  });
}

describe("documentPrinting", () => {
  beforeEach(() => {
    window.dispatchEvent(new Event("afterprint"));
    printCurrentWebview.mockReset();
    printCurrentWebview.mockResolvedValue(true);
    openPrintPreviewWindow.mockReset();
    openPrintPreviewWindow.mockResolvedValue(false);
    getDocument.mockReset();
    document.body.innerHTML = "";
    document.body.removeAttribute("data-vr-print-active");
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("printHtmlMarkup", () => {
    it("mounts the markup in a print-only host and calls the native print command", async () => {
      const printed = await printHtmlMarkup("<p data-testid='x'>hello</p>");
      expect(printed).toBe(true);
      expect(printCurrentWebview).toHaveBeenCalledTimes(1);
      // Host stays mounted after printCurrentWebview resolves (cleanup is deferred to `afterprint`,
      // not immediate) — this is the fix for the native print pipeline capturing content AFTER
      // cleanup already tore it down.
      const host = document.body.querySelector("[data-vr-print-host]");
      expect(host).not.toBeNull();
      expect(host?.innerHTML).toContain("hello");
      expect(document.body.hasAttribute("data-vr-print-active")).toBe(true);
    });

    it("removes the host and clears the active attribute once `afterprint` fires", async () => {
      await printHtmlMarkup("<p>hello</p>");
      expect(document.body.querySelector("[data-vr-print-host]")).not.toBeNull();
      window.dispatchEvent(new Event("afterprint"));
      expect(document.body.querySelector("[data-vr-print-host]")).toBeNull();
      expect(document.body.hasAttribute("data-vr-print-active")).toBe(false);
    });

    it("cleans up immediately if printCurrentWebview rejects", async () => {
      printCurrentWebview.mockRejectedValueOnce(new Error("boom"));
      await expect(printHtmlMarkup("<p>hello</p>")).rejects.toThrow("boom");
      expect(document.body.querySelector("[data-vr-print-host]")).toBeNull();
      expect(document.body.hasAttribute("data-vr-print-active")).toBe(false);
    });

    it("replaces stale content before the next format prints when Windows omits `afterprint`", async () => {
      await printHtmlMarkup("<p>old html</p>");
      await printDocumentContent({ kind: "plain-text", text: "current markdown" });

      const hosts = document.body.querySelectorAll("[data-vr-print-host]");
      expect(hosts).toHaveLength(1);
      expect(hosts[0].textContent).toContain("current markdown");
      expect(hosts[0].textContent).not.toContain("old html");
      expect(printCurrentWebview).toHaveBeenCalledTimes(2);
      expect(document.body.hasAttribute("data-vr-print-active")).toBe(true);
    });

    it("opens an owned modal preview without coupling native geometry to DOM coordinates", async () => {
      openPrintPreviewWindow.mockResolvedValueOnce(true);
      const contentPlane = document.createElement("div");
      contentPlane.setAttribute("data-vr-content-plane", "");
      contentPlane.getBoundingClientRect = () =>
        ({
          x: 256,
          y: 40,
          left: 256,
          top: 40,
          right: 1536,
          bottom: 800,
          width: 1280,
          height: 760,
          toJSON: () => ({}),
        }) as DOMRect;
      document.body.appendChild(contentPlane);

      const printed = await printHtmlMarkup("<p>owned preview</p>");

      expect(printed).toBe(true);
      expect(openPrintPreviewWindow).toHaveBeenCalledWith({
        html: expect.stringContaining("owned preview"),
        shadowHtml: null,
      });
      expect(printCurrentWebview).not.toHaveBeenCalled();
      expect(document.body.querySelector("[data-vr-print-host]")).toBeNull();
      expect(document.body.hasAttribute("data-vr-print-active")).toBe(false);
    });
  });

  describe("document-content snapshots", () => {
    it("prints a clean rich-text clone without editor state or scroll containers", async () => {
      const printing = await import("./documentPrinting");
      expect("printDocumentContent" in printing).toBe(true);
      if (!("printDocumentContent" in printing)) return;
      const printDocumentContent = printing.printDocumentContent as unknown as (input: {
        kind: "rich-text";
        element: HTMLElement;
      }) => Promise<boolean>;
      const source = document.createElement("article");
      source.className = "vr-pm-markdown-doc";
      source.contentEditable = "true";
      source.innerHTML = "<h1>Heading</h1><pre style='overflow:auto'>wide code</pre>";

      const printed = await printDocumentContent({ kind: "rich-text", element: source });

      expect(printed).toBe(true);
      const sheet = document.body.querySelector('[data-vr-print-document="rich-text"]');
      expect(sheet?.querySelector("h1")?.textContent).toBe("Heading");
      expect(sheet?.querySelector("[contenteditable]")).toBeNull();
      expect(sheet?.querySelector("pre")?.style.overflow).toBe("");
      expect(sheet?.previousElementSibling?.textContent).toContain("@page { margin: 0; }");
      expect(sheet?.previousElementSibling?.textContent).toContain("overflow: visible !important");
      expect(sheet?.previousElementSibling?.textContent).toContain("box-decoration-break: clone");
      expect(document.body.querySelector("[data-vr-print-page-guard]")?.textContent).toBe(
        "@page { margin: 0 !important; }",
      );
    });

    it("prints full plain text as escaped, wrapping content instead of cloned CodeMirror DOM", async () => {
      const printing = await import("./documentPrinting");
      expect("printDocumentContent" in printing).toBe(true);
      if (!("printDocumentContent" in printing)) return;
      const printDocumentContent = printing.printDocumentContent as unknown as (input: {
        kind: "plain-text";
        text: string;
      }) => Promise<boolean>;
      const text = "<not html>\nA very long line";

      const printed = await printDocumentContent({ kind: "plain-text", text });

      expect(printed).toBe(true);
      const sheet = document.body.querySelector('[data-vr-print-document="plain-text"]');
      expect(sheet?.querySelector("pre")?.textContent).toBe(text);
      expect(sheet?.innerHTML).toContain("&lt;not html&gt;");
      expect(sheet?.querySelector(".cm-scroller")).toBeNull();
    });
  });

  describe("printIsolatedHtmlMarkup", () => {
    it("keeps document styles inside a shadow print tree while preserving exact colors", async () => {
      const printed = await printIsolatedHtmlMarkup(
        "<style>.app-shell { color: red; }</style><p>hello</p>",
      );
      expect(printed).toBe(true);
      const host = document.body.querySelector("[data-vr-print-host]") as HTMLDivElement | null;
      expect(host?.shadowRoot?.textContent).toContain("hello");
      expect(host?.shadowRoot?.querySelector("style")?.textContent).toContain(
        "print-color-adjust: exact",
      );
      expect(host?.shadowRoot?.querySelector("style")?.textContent).toContain(
        "overflow: visible !important",
      );
      expect(host?.querySelector("style")?.textContent).toContain("@page { margin: 0; }");
      expect(host?.shadowRoot?.querySelectorAll("style")).toHaveLength(2);
    });
  });

  describe("printImageDataUrl", () => {
    it("mounts an <img> with the given data URI and prints", async () => {
      const decodeSpy = vi.spyOn(HTMLImageElement.prototype, "decode").mockResolvedValue(undefined);
      const printed = await printImageDataUrl("data:image/png;base64,AAAA");
      expect(printed).toBe(true);
      expect(printCurrentWebview).toHaveBeenCalledTimes(1);
      const img = document.body.querySelector(
        "[data-vr-print-host] img",
      ) as HTMLImageElement | null;
      expect(img).not.toBeNull();
      expect(img?.src).toBe("data:image/png;base64,AAAA");
      decodeSpy.mockRestore();
    });

    it("falls back to onload/onerror when decode() is unsupported", async () => {
      const decodeSpy = vi
        .spyOn(HTMLImageElement.prototype, "decode")
        .mockRejectedValue(new Error("no decode"));
      const printPromise = printImageDataUrl("data:image/png;base64,AAAA");
      await flushMicrotasks();
      const img = document.body.querySelector("[data-vr-print-host] img") as HTMLImageElement;
      img.onload?.(new Event("load"));
      const printed = await printPromise;
      expect(printed).toBe(true);
      decodeSpy.mockRestore();
    });

    it("bounds image decode/load fallback when both never settle", async () => {
      vi.useFakeTimers();
      try {
        vi.spyOn(HTMLImageElement.prototype, "decode").mockRejectedValue(
          new Error("decode failed"),
        );
        const pending = printImageDataUrl("data:image/png;base64,AAAA");
        const rejection = expect(pending).rejects.toThrow("Print image load timed out");
        await vi.advanceTimersByTimeAsync(30_000);
        await rejection;
        expect(document.body.querySelector("[data-vr-print-host]")).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("rejects failed image loading before opening print & releases its timer", async () => {
      vi.useFakeTimers();
      try {
        vi.spyOn(HTMLImageElement.prototype, "decode").mockRejectedValue(
          new Error("decode failed"),
        );
        const pending = printImageDataUrl("data:image/png;base64,BROKEN");
        const rejection = expect(pending).rejects.toThrow("Print image failed to load");
        await vi.advanceTimersByTimeAsync(0);
        const img = document.body.querySelector("[data-vr-print-host] img") as HTMLImageElement;
        img.onerror?.(new Event("error"));
        await rejection;
        expect(printCurrentWebview).not.toHaveBeenCalled();
        expect(document.body.querySelector("[data-vr-print-host]")).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("printPdf", () => {
    function makePage() {
      return {
        getViewport: () => ({ width: 100, height: 200 }),
        render: () => ({ promise: Promise.resolve() }),
        cleanup: vi.fn(),
      };
    }

    function mockPdfDoc(numPages: number) {
      const destroy = vi.fn();
      const doc = {
        numPages,
        getPage: vi.fn(() => Promise.resolve(makePage())),
        getData: vi.fn(async () => new Uint8Array([1, 2, 3, 4])),
      };
      getDocument.mockReturnValue({ promise: Promise.resolve(doc), destroy });
      return { doc, destroy };
    }

    function stubCanvas() {
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
        (() => ({}) as unknown as CanvasRenderingContext2D) as never,
      );
      vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
        "data:image/png;base64,PAGE",
      );
      vi.spyOn(HTMLImageElement.prototype, "decode").mockResolvedValue(undefined);
    }

    it("rasterizes every page into the host as flat images and prints", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(8) })),
      );
      stubCanvas();
      const { destroy } = mockPdfDoc(3);

      const printed = await printPdf("asset://fake.pdf");

      expect(printed).toBe(true);
      expect(printCurrentWebview).toHaveBeenCalledTimes(1);
      // Flat <img> elements, NOT <canvas>: canvas backing stores do not survive WKWebView's print pass.
      const imgs = document.body.querySelectorAll("[data-vr-print-host] img");
      expect(imgs.length).toBe(3);
      expect(document.body.querySelectorAll("[data-vr-print-host] canvas").length).toBe(0);
      const pageSize = document.body.querySelector("[data-vr-print-host] > style");
      expect(pageSize?.textContent).toContain("@page { size: 50pt 100pt; margin: 0; }");
      expect(document.body.querySelectorAll("[data-vr-print-host] > div")).toHaveLength(0);
      expect(
        Array.from(imgs).every((img) =>
          (img as HTMLElement).style.cssText.includes("width: 99.5%"),
        ),
      ).toBe(true);
      expect(
        Array.from(imgs).every((img) =>
          (img as HTMLElement).style.cssText.includes("margin: 0px auto"),
        ),
      ).toBe(true);
      expect(
        Array.from(imgs).every((img) =>
          (img as HTMLElement).style.cssText.includes("page-break-inside: avoid"),
        ),
      ).toBe(true);
      expect(
        Array.from(imgs).every(
          (img) => !(img as HTMLElement).style.cssText.includes("page-break-after"),
        ),
      ).toBe(true);
      expect(destroy).toHaveBeenCalledTimes(1);
    });

    it("propagates a fetch failure instead of failing silently", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          throw new Error("network down");
        }),
      );
      await expect(printPdf("asset://fake.pdf")).rejects.toThrow("network down");
      expect(getDocument).not.toHaveBeenCalled();
      expect(printCurrentWebview).not.toHaveBeenCalled();
    });
  });

  describe("printPdfDocument", () => {
    it("prints the viewer's open document via getData without re-fetching the stream URL", async () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal("fetch", fetchSpy);
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
        (() => ({}) as unknown as CanvasRenderingContext2D) as never,
      );
      vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
        "data:image/png;base64,PAGE",
      );
      vi.spyOn(HTMLImageElement.prototype, "decode").mockResolvedValue(undefined);

      // The isolated document pdf.js loads from those bytes — deliberately NOT the viewer's own proxy.
      getDocument.mockReturnValue({
        promise: Promise.resolve({
          numPages: 2,
          getPage: vi.fn(() =>
            Promise.resolve({
              getViewport: () => ({ width: 10, height: 20 }),
              render: () => ({ promise: Promise.resolve() }),
              cleanup: vi.fn(),
            }),
          ),
        }),
        destroy: vi.fn(),
      });

      const viewerDoc = { getData: vi.fn(async () => new Uint8Array([9, 9, 9])) };
      const printed = await printPdfDocument(viewerDoc as never);

      expect(printed).toBe(true);
      expect(viewerDoc.getData).toHaveBeenCalledTimes(1);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(getDocument).toHaveBeenCalledTimes(1);
      expect(document.body.querySelectorAll("[data-vr-print-host] img").length).toBe(2);
    });
  });
});
