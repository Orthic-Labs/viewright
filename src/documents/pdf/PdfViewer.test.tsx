// @vitest-environment happy-dom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PdfViewer } from "./PdfViewer";

const { getDocument } = vi.hoisted(() => ({ getDocument: vi.fn() }));

vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument,
  TextLayer: vi.fn(),
}));

function makePdfDoc() {
  return {
    numPages: 1,
    getOutline: vi.fn().mockResolvedValue(null),
    getPage: vi.fn().mockResolvedValue({
      getViewport: vi.fn().mockReturnValue({ width: 612, height: 792 }),
    }),
  };
}

describe("PdfViewer", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: "OK",
        arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer,
      })),
    );
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads brokered PDF bytes and provides bundled decoders for scanned-image pages", async () => {
    getDocument.mockReturnValue({
      promise: Promise.resolve(makePdfDoc()),
      destroy: vi.fn(),
      onPassword: null,
    });

    render(<PdfViewer url="viewright-stream://localhost/pdf-token" />);

    await waitFor(() => expect(getDocument).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith("viewright-stream://localhost/pdf-token", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(getDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.any(Uint8Array),
        wasmUrl: expect.stringContaining("/"),
        useWorkerFetch: false,
        isOffscreenCanvasSupported: false,
        isImageDecoderSupported: false,
      }),
    );
  });

});
