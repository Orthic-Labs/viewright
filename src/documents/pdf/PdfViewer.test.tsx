// @vitest-environment happy-dom

import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("provides bundled pdf.js wasm decoders for scanned-image pages", async () => {
    getDocument.mockReturnValue({
      promise: Promise.resolve(makePdfDoc()),
      destroy: vi.fn(),
      onPassword: null,
    });

    render(<PdfViewer url="viewright-stream://localhost/pdf-token" />);

    await waitFor(() => expect(getDocument).toHaveBeenCalled());
    expect(getDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "viewright-stream://localhost/pdf-token",
        wasmUrl: expect.stringContaining("/"),
        useWorkerFetch: false,
        isOffscreenCanvasSupported: false,
        isImageDecoderSupported: false,
      }),
    );
  });
});
