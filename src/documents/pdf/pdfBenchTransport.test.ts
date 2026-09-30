import { beforeEach, describe, expect, it, vi } from "vitest";

const pdfjsMock = vi.hoisted(() => {
  class MockRangeTransport {
    length: number;
    initialData: Uint8Array | null;
    onDataRange = vi.fn();
    constructor(length: number, initialData: Uint8Array | null) {
      this.length = length;
      this.initialData = initialData;
    }
  }
  return { getDocument: vi.fn(), PDFDataRangeTransport: MockRangeTransport };
});

vi.mock("pdfjs-dist", () => pdfjsMock);

import {
  formatPdfRangeHeader,
  parseContentRangeTotal,
  preparePdfLoading,
} from "./pdfBenchTransport";

function response(
  status: number,
  body: Uint8Array = new Uint8Array(),
  headers: Record<string, string> = {},
): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    statusText: "status",
    headers: new Headers(headers),
    arrayBuffer: async () => body.slice().buffer,
  } as Response;
}

function taskFixture() {
  let rejectTask!: (error: unknown) => void;
  const task = {
    promise: new Promise<never>((_, reject) => {
      rejectTask = reject;
    }),
    destroy: vi.fn(() => {
      rejectTask(new Error("destroyed"));
      return Promise.resolve();
    }),
  };
  pdfjsMock.getDocument.mockReturnValue(task);
  return task;
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  pdfjsMock.getDocument.mockReset();
});

describe("PDF benchmark range helpers", () => {
  it("formats PDF.js end-exclusive byte ranges as HTTP inclusive ranges", () => {
    expect(formatPdfRangeHeader(0, 65_536)).toBe("bytes=0-65535");
    expect(formatPdfRangeHeader(65_536, 131_072)).toBe("bytes=65536-131071");
  });

  it("rejects invalid ranges", () => {
    expect(() => formatPdfRangeHeader(10, 10)).toThrow();
    expect(() => formatPdfRangeHeader(-1, 10)).toThrow();
  });

  it("parses a total PDF length from Content-Range", () => {
    expect(parseContentRangeTotal("bytes 0-0/104857600")).toBe(104_857_600);
    expect(parseContentRangeTotal("bytes 0-65535/104857600")).toBe(104_857_600);
    expect(parseContentRangeTotal("bytes */104857600")).toBeNull();
    expect(parseContentRangeTotal(null)).toBeNull();
  });

  it("uses one full fetch for buffer mode & disposes its PDF task", async () => {
    const task = taskFixture();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(response(200, new Uint8Array([1, 2, 3])));
    const controller = new AbortController();
    const loading = await preparePdfLoading({
      url: "file:///sample.pdf",
      mode: "buffer",
      signal: controller.signal,
      wasmUrl: "wasm.js",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(pdfjsMock.getDocument).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.any(Uint8Array) }),
    );
    loading.dispose();
    loading.dispose();
    expect(task.destroy).toHaveBeenCalledOnce();
    await expect(loading.promise).rejects.toThrow("destroyed");
  });

  it("passes URL-native range/stream options without a duplicate fetch", async () => {
    const task = taskFixture();
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const loading = await preparePdfLoading({
      url: "https://example.test/sample.pdf",
      mode: "url-native",
      signal: new AbortController().signal,
      wasmUrl: "wasm.js",
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(pdfjsMock.getDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://example.test/sample.pdf",
        rangeChunkSize: 65_536,
      }),
    );
    loading.dispose();
    expect(task.destroy).toHaveBeenCalledOnce();
    await expect(loading.promise).rejects.toThrow("destroyed");
  });

  it("keeps PDF.js OffscreenCanvas support available for image-stamp saves", async () => {
    const task = taskFixture();
    vi.stubGlobal("OffscreenCanvas", class OffscreenCanvasStub {});
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response(200, new Uint8Array([1, 2, 3])));

    const loading = await preparePdfLoading({
      url: "file:///stamp.pdf",
      mode: "buffer",
      signal: new AbortController().signal,
      wasmUrl: "wasm.js",
    });

    expect(pdfjsMock.getDocument.mock.calls[0][0]).toMatchObject({
      isOffscreenCanvasSupported: true,
    });
    loading.dispose();
    expect(task.destroy).toHaveBeenCalledOnce();
    await expect(loading.promise).rejects.toThrow("destroyed");
  });

  it("validates 206 Content-Range & delivers exact custom ranges", async () => {
    taskFixture();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(response(405))
      .mockResolvedValueOnce(response(206, new Uint8Array([0]), { "content-range": "bytes 0-0/8" }))
      .mockResolvedValueOnce(
        response(206, new Uint8Array([1, 2]), { "content-range": "bytes 1-2/8" }),
      );
    const loading = await preparePdfLoading({
      url: "file:///sample.pdf",
      mode: "custom-range",
      signal: new AbortController().signal,
      wasmUrl: "wasm.js",
    });
    const options = pdfjsMock.getDocument.mock.calls[0][0] as {
      range: { requestDataRange: (begin: number, end: number) => void };
    };
    options.range.requestDataRange(1, 3);
    await vi.waitFor(() => expect(options.range).toBeDefined());
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[2][1]).toEqual(
      expect.objectContaining({ headers: { Range: "bytes=1-2" } }),
    );
    loading.dispose();
    await expect(loading.promise).rejects.toThrow("destroyed");
  });

  it("surfaces custom transport failures & aborts pending work on dispose", async () => {
    const task = taskFixture();
    let rejectFetch!: (error: unknown) => void;
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(response(405))
      .mockResolvedValueOnce(response(206, new Uint8Array([0]), { "content-range": "bytes 0-0/8" }))
      .mockImplementationOnce(
        (_input, init) =>
          new Promise((_resolve, reject) => {
            rejectFetch = reject;
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      );
    const controller = new AbortController();
    const loading = await preparePdfLoading({
      url: "file:///sample.pdf",
      mode: "custom-range",
      signal: controller.signal,
      wasmUrl: "wasm.js",
    });
    const options = pdfjsMock.getDocument.mock.calls[0][0] as {
      range: { requestDataRange: (begin: number, end: number) => void };
    };
    options.range.requestDataRange(1, 3);
    await vi.waitFor(() => expect(rejectFetch).toBeTypeOf("function"));
    loading.dispose();
    expect(task.destroy).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[2][1]?.signal?.aborted).toBe(true);
    await expect(loading.promise).rejects.toThrow("destroyed");
  });

  it("returns the transport error when a custom range response is not 206", async () => {
    const task = taskFixture();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(response(405))
      .mockResolvedValueOnce(response(206, new Uint8Array([0]), { "content-range": "bytes 0-0/8" }))
      .mockResolvedValueOnce(response(200, new Uint8Array([1, 2])));
    const loading = await preparePdfLoading({
      url: "file:///sample.pdf",
      mode: "custom-range",
      signal: new AbortController().signal,
      wasmUrl: "wasm.js",
    });
    const options = pdfjsMock.getDocument.mock.calls[0][0] as {
      range: { requestDataRange: (begin: number, end: number) => void };
    };
    options.range.requestDataRange(1, 3);
    await expect(loading.promise).rejects.toThrow("expected 206, got 200");
    expect(task.destroy).toHaveBeenCalledOnce();
  });

  it("rejects a range whose resource total changed after probing", async () => {
    const task = taskFixture();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(response(405))
      .mockResolvedValueOnce(response(206, new Uint8Array([0]), { "content-range": "bytes 0-0/8" }))
      .mockResolvedValueOnce(
        response(206, new Uint8Array([1, 2]), { "content-range": "bytes 1-2/9" }),
      );
    const loading = await preparePdfLoading({
      url: "file:///sample.pdf",
      mode: "custom-range",
      signal: new AbortController().signal,
      wasmUrl: "wasm.js",
    });
    const options = pdfjsMock.getDocument.mock.calls[0][0] as {
      range: { requestDataRange: (begin: number, end: number) => void };
    };
    options.range.requestDataRange(1, 3);
    await expect(loading.promise).rejects.toThrow("invalid Content-Range");
    expect(task.destroy).toHaveBeenCalledOnce();
  });
});
