// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({
  invoke: vi.fn(),
  convertFileSrc: vi.fn((path: string, protocol?: string) => `${protocol ?? "asset"}://${path}`),
}));

vi.mock("@tauri-apps/api/core", () => core);

import {
  commitPdfSave,
  composePdfPreview,
  copyDocument,
  deleteSecureUpdateLicense,
  getLicenseLifecycleSnapshot,
  getSecureUpdateLicense,
  getOrCreateSecureDeviceId,
  inspectPdfPage,
  listPdfFonts,
  ocrAvailable,
  ocrPage,
  listSystemFonts,
  parseViewRightError,
  preparePdfSave,
  printCurrentWebview,
  readDocument,
  writeDocument,
  refreshAndReanchorLicense,
  setSecureUpdateLicense,
} from "./tauriBridge";
import type {
  PdfPageGraph,
  PdfSourceLocator,
  PdfTextAppearance,
} from "../documents/pdf/pdfEditModel";
import { qaOcrLines } from "./browserQa";

describe("readDocument binary stream URLs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      configurable: true,
      value: {},
    });
  });

  it("uses the opaque stream token instead of the file path for binary asset URLs", async () => {
    core.invoke.mockResolvedValueOnce({
      path: "D:\\docs\\sample.pdf",
      content: "",
      stream_token: "stream-1",
      mtime_ms: 1,
      size: 10,
    });

    const doc = await readDocument("D:\\docs\\sample.pdf");

    expect(core.convertFileSrc).toHaveBeenCalledWith("stream-1", "viewright-stream");
    expect(core.convertFileSrc).not.toHaveBeenCalledWith("D:\\docs\\sample.pdf");
    expect(doc.assetUrl).toMatch(/^viewright-stream:\/\/stream-1\?t=/);
  });

  it("does not retain an image data URI after the brokered stream URL is available", async () => {
    core.invoke.mockResolvedValueOnce({
      path: "D:\\images\\sample.png",
      content: "data:image/png;base64,stale-open-payload",
      stream_token: "image-stream-1",
      mtime_ms: 1,
      size: 10,
    });

    const doc = await readDocument("D:\\images\\sample.png");

    expect(doc.assetUrl).toMatch(/^viewright-stream:\/\/image-stream-1\?t=/);
    expect(doc.content).toBe("");
  });

  it("loads system fonts through the desktop bridge", async () => {
    core.invoke.mockResolvedValueOnce(["Arial", "Cooper Black"]);

    await expect(listSystemFonts()).resolves.toEqual(["Arial", "Cooper Black"]);

    expect(core.invoke).toHaveBeenCalledWith("list_system_fonts", undefined);
  });

  it("prints through the native desktop bridge when available", async () => {
    core.invoke.mockResolvedValueOnce(undefined);

    await expect(printCurrentWebview()).resolves.toBe(true);

    expect(core.invoke).toHaveBeenCalledWith("print_current_webview", undefined);
  });

  it("falls back when native desktop printing is unavailable", async () => {
    core.invoke.mockRejectedValueOnce(new Error("unsupported"));

    await expect(printCurrentWebview()).resolves.toBe(false);
  });
});

describe("copyDocument", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      configurable: true,
      value: {},
    });
  });

  it("delegates exact-copy authorization to the desktop broker", async () => {
    core.invoke.mockResolvedValueOnce(undefined);

    await copyDocument("D:\\docs\\signed.pdf", "D:\\exports\\signed-copy.pdf");

    expect(core.invoke).toHaveBeenCalledWith("copy_document", {
      sourcePath: "D:\\docs\\signed.pdf",
      targetPath: "D:\\exports\\signed-copy.pdf",
    });
  });
});

describe("writeDocument source identity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      configurable: true,
      value: {},
    });
  });

  it("forwards expected source SHA for guarded in-place saves", async () => {
    core.invoke.mockResolvedValueOnce({ encoding: "UTF-8", source_sha256: "next" });

    await expect(writeDocument("D:\\docs\\note.txt", "edited", "UTF-8", "before")).resolves.toEqual({
      encoding: "UTF-8",
      sourceSha256: "next",
    });
    expect(core.invoke).toHaveBeenCalledWith("write_document", {
      path: "D:\\docs\\note.txt",
      content: "edited",
      encoding: "UTF-8",
      expectedSourceSha256: "before",
    });
  });
});

describe("parseViewRightError", () => {
  it("passes through an already-classified {code, message} rejection", () => {
    expect(
      parseViewRightError({ code: "stale_source", message: "PDF changed since edit started" }),
    ).toEqual({
      code: "stale_source",
      message: "PDF changed since edit started",
    });
  });

  it("classifies a bare string rejection as unknown", () => {
    expect(parseViewRightError("boom")).toEqual({ code: "unknown", message: "boom" });
  });

  it("classifies a thrown Error as unknown", () => {
    expect(parseViewRightError(new Error("kaboom"))).toEqual({
      code: "unknown",
      message: "kaboom",
    });
  });
});

const appearance: PdfTextAppearance = {
  fontId: "source-serif-4",
  family: "Source Serif 4",
  sizePt: 34,
  color: { r: 0, g: 0, b: 0, alpha: 1 },
};

const locator: PdfSourceLocator = {
  documentSha256: "a".repeat(64),
  page: 1,
  islandDigest: "digest-1",
  spans: [
    {
      streamRef: [5, 0],
      contentsIndex: 0,
      operatorIndex: 2,
      operandIndex: 0,
      glyphStart: 0,
      glyphEnd: 5,
      expectedText: "Hello",
      expectedDigest: "expected-digest",
    },
  ],
};

describe("inspectPdfPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  });

  it("invokes inspect_pdf_page with path and page, returning the page graph", async () => {
    const graph: PdfPageGraph = {
      page: 1,
      mediaBox: [0, 0, 612, 792],
      cropBox: [0, 0, 612, 792],
      rotation: 0,
      islands: [
        {
          id: "island-1",
          text: "Hello",
          quads: [[0, 0, 10, 0, 10, 10, 0, 10]],
          baseline: [0, 0, 10, 0],
          appearance,
          locator,
          editable: true,
          rejection: null,
        },
      ],
    };
    core.invoke.mockResolvedValueOnce(graph);

    const result = await inspectPdfPage("D:\\docs\\sample.pdf", 1);

    expect(core.invoke).toHaveBeenCalledWith("inspect_pdf_page", {
      path: "D:\\docs\\sample.pdf",
      page: 1,
    });
    expect(result).toEqual(graph);
  });

  it("propagates a typed PdfEditError rejection unmodified", async () => {
    core.invoke.mockRejectedValueOnce({
      code: "malformed_content",
      message: "PDF content stream is malformed",
    });

    await expect(inspectPdfPage("D:\\docs\\bad.pdf", 1)).rejects.toEqual({
      code: "malformed_content",
      message: "PDF content stream is malformed",
    });
  });
});

describe("listPdfFonts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  });

  it("invokes list_pdf_fonts with no arguments and returns the catalog", async () => {
    core.invoke.mockResolvedValueOnce([
      {
        id: "source-serif-4",
        family: "Source Serif 4",
        postscriptName: "SourceSerif4-Regular",
        styles: ["Regular"],
        embeddable: true,
        subsettable: true,
        source: "bundled",
      },
    ]);

    const result = await listPdfFonts();

    expect(core.invoke).toHaveBeenCalledWith("list_pdf_fonts", undefined);
    expect(result).toEqual([
      {
        id: "source-serif-4",
        family: "Source Serif 4",
        postscriptName: "SourceSerif4-Regular",
        styles: ["Regular"],
        embeddable: true,
        subsettable: true,
        source: "bundled",
      },
    ]);
  });

  it("propagates a rejection from the catalog command", async () => {
    core.invoke.mockRejectedValueOnce({
      code: "font_embedding_denied",
      message: "font license forbids embedding",
    });

    await expect(listPdfFonts()).rejects.toEqual({
      code: "font_embedding_denied",
      message: "font license forbids embedding",
    });
  });
});

describe("OCR bridge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/");
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  });

  it("returns the deterministic fixture in browser QA without invoking IPC", async () => {
    window.history.replaceState({}, "", "/?qa");
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;

    await expect(ocrAvailable()).resolves.toBe(true);
    await expect(ocrPage(new Uint8Array([1, 2, 3]))).resolves.toEqual(qaOcrLines());

    const lines = qaOcrLines();
    expect(lines.some((line) => line.text.includes("Requerimento"))).toBe(true);
    expect(lines.some((line) => line.confidence === null)).toBe(true);
    for (const line of lines) {
      expect(line.rect.x).toBeGreaterThanOrEqual(0);
      expect(line.rect.y).toBeGreaterThanOrEqual(0);
      expect(line.rect.x + line.rect.width).toBeLessThanOrEqual(1);
      expect(line.rect.y + line.rect.height).toBeLessThanOrEqual(1);
    }
    for (let i = 0; i < lines.length; i++) {
      for (let j = i + 1; j < lines.length; j++) {
        const a = lines[i].rect;
        const b = lines[j].rect;
        expect(
          a.x < b.x + b.width &&
            a.x + a.width > b.x &&
            a.y < b.y + b.height &&
            a.y + a.height > b.y,
        ).toBe(false);
      }
    }
    expect(core.invoke).not.toHaveBeenCalled();
  });

  it("invokes ocr_page with PNG bytes as the raw second argument", async () => {
    const png = new Uint8Array([1, 2, 3]);
    const lines = [{ text: "scan", rect: { x: 0, y: 0, width: 1, height: 1 }, confidence: null }];
    core.invoke.mockResolvedValueOnce(lines);

    await expect(ocrPage(png)).resolves.toEqual(lines);

    expect(core.invoke).toHaveBeenCalledWith("ocr_page", png);
  });

  it("rejects ocr_page outside Tauri with a classified error", async () => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;

    await expect(ocrPage(new Uint8Array([1]))).rejects.toEqual({
      code: "unsupported_outside_tauri",
      message: "ocr_page requires the native app",
    });
    expect(core.invoke).not.toHaveBeenCalled();
  });

  it("reports OCR unavailable outside Tauri without invoking", async () => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;

    await expect(ocrAvailable()).resolves.toBe(false);
    expect(core.invoke).not.toHaveBeenCalled();
  });

  it("forwards the native OCR availability value in Tauri", async () => {
    core.invoke.mockResolvedValueOnce(true);

    await expect(ocrAvailable()).resolves.toBe(true);
    expect(core.invoke).toHaveBeenCalledWith("ocr_available", undefined);
  });

  it("shares one in-flight probe across concurrent callers", async () => {
    vi.resetModules();
    const bridge = await import("./tauriBridge");
    let release!: (value: boolean) => void;
    core.invoke.mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (release = resolve)),
    );

    const first = bridge.ocrAvailable();
    const second = bridge.ocrAvailable();
    // `invoke()` resolves `@tauri-apps/api/core` via dynamic import, so the mocked call lands a
    // macrotask after `ocrAvailable()` returns — flush it before asserting the count.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(core.invoke).toHaveBeenCalledTimes(1);

    release(true);
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
  });

  it("treats a rejected probe as transient: the next call retries instead of caching false", async () => {
    vi.resetModules();
    const bridge = await import("./tauriBridge");
    core.invoke.mockRejectedValueOnce(new Error("OCR availability probe exceeded the 90s bound"));

    await expect(bridge.ocrAvailable()).resolves.toBe(false);

    core.invoke.mockResolvedValueOnce(true);
    await expect(bridge.ocrAvailable()).resolves.toBe(true);
    expect(core.invoke).toHaveBeenCalledTimes(2);
  });
});

describe("composePdfPreview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  });

  it("sends source path/sha/commands and derives affectedPages from the request's own commands", async () => {
    const candidateBytes = [1, 2, 3, 4];
    core.invoke.mockResolvedValueOnce(candidateBytes);

    const request = {
      sourcePath: "D:\\docs\\ação.pdf",
      expectedSourceSha256: "a".repeat(64),
      sourceCommands: [
        {
          kind: "replaceSourceText" as const,
          id: "edit-1",
          locator,
          before: { text: "Hello", appearance },
          after: { text: "Howdy", appearance },
          availableBounds: { x: 0, y: 0, width: 100, height: 20 },
        },
        {
          kind: "addText" as const,
          id: "add-1",
          page: 3,
          anchor: { x: 10, y: 10 },
          text: "Note",
          appearance,
        },
      ],
    };

    const result = await composePdfPreview(request);

    expect(core.invoke).toHaveBeenCalledWith("compose_pdf_preview", {
      request: {
        sourcePath: request.sourcePath,
        expectedSourceSha256: request.expectedSourceSha256,
        sourceCommands: request.sourceCommands,
      },
    });
    expect(result.candidateBytes).toEqual(new Uint8Array([1, 2, 3, 4]));
    // page 1 from the replaceSourceText locator, page 3 from the addText command, sorted.
    expect(result.affectedPages).toEqual([1, 3]);
  });

  it("propagates a StaleSource rejection unmodified", async () => {
    core.invoke.mockRejectedValueOnce({
      code: "stale_source",
      message: "PDF changed since edit started",
    });

    await expect(
      composePdfPreview({
        sourcePath: "D:\\docs\\sample.pdf",
        expectedSourceSha256: "a".repeat(64),
        sourceCommands: [],
      }),
    ).rejects.toEqual({ code: "stale_source", message: "PDF changed since edit started" });
  });
});

describe("preparePdfSave", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  });

  it("sends base64 annotation bytes and returns JSON candidate bytes", async () => {
    core.invoke.mockResolvedValueOnce({
      token: "token-123",
      candidateSha256: "b".repeat(64),
      candidateBytes: [9, 9, 9],
      affectedPages: [1],
      expectedText: [{ page: 1, text: "Howdy" }],
    });
    const annotationPdfBytes = new Uint8Array([1, 2, 3]);
    const request = {
      sourcePath: "D:\\docs\\sample.pdf",
      expectedSourceSha256: "a".repeat(64),
      annotationPdfBytes,
      sourceCommands: [],
    };

    const result = await preparePdfSave(request);

    expect(core.invoke).toHaveBeenNthCalledWith(1, "prepare_pdf_save", {
      request: {
        sourcePath: request.sourcePath,
        expectedSourceSha256: request.expectedSourceSha256,
        annotationPdfBase64: "AQID",
        sourceCommands: request.sourceCommands,
      },
    });
    expect(core.invoke).toHaveBeenCalledTimes(1);

    expect(result).toEqual({
      token: "token-123",
      candidateSha256: "b".repeat(64),
      candidateBytes: new Uint8Array([9, 9, 9]),
      affectedPages: [1],
      expectedText: [{ page: 1, islandId: "", expectedText: "Howdy" }],
    });
  });

  it("propagates a rejection from prepare_pdf_save without a follow-up invoke", async () => {
    core.invoke.mockRejectedValueOnce({
      code: "verification_failed",
      message: "candidate verification failed",
    });

    await expect(
      preparePdfSave({
        sourcePath: "D:\\docs\\sample.pdf",
        expectedSourceSha256: "a".repeat(64),
        annotationPdfBytes: new Uint8Array([1]),
        sourceCommands: [],
      }),
    ).rejects.toEqual({ code: "verification_failed", message: "candidate verification failed" });

    expect(core.invoke).toHaveBeenCalledTimes(1);
  });
});

describe("commitPdfSave", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  });

  it("invokes commit_pdf_save with token and targetPath, mapping the backend result", async () => {
    core.invoke.mockResolvedValueOnce({
      targetPath: "D:\\docs\\sample.pdf",
      documentSha256: "c".repeat(64),
    });

    const result = await commitPdfSave("token-123", "D:\\docs\\sample.pdf");

    expect(core.invoke).toHaveBeenCalledWith("commit_pdf_save", {
      token: "token-123",
      targetPath: "D:\\docs\\sample.pdf",
    });
    expect(result).toEqual({
      committedPath: "D:\\docs\\sample.pdf",
      committedSha256: "c".repeat(64),
      affectedPages: [],
      revision: { documentSha256: "c".repeat(64), pageCount: 0, pages: [] },
    });
  });

  it("passes null targetPath for a same-path Save", async () => {
    core.invoke.mockResolvedValueOnce({
      targetPath: "D:\\docs\\sample.pdf",
      documentSha256: "c".repeat(64),
    });

    await commitPdfSave("token-123");

    expect(core.invoke).toHaveBeenCalledWith("commit_pdf_save", {
      token: "token-123",
      targetPath: null,
    });
  });

  it("propagates a WriteConflict rejection (expired/replayed/mismatched token) unmodified", async () => {
    core.invoke.mockRejectedValueOnce({
      code: "write_conflict",
      message: "target changed before save",
    });

    await expect(commitPdfSave("stale-token")).rejects.toEqual({
      code: "write_conflict",
      message: "target changed before save",
    });
  });
});

describe("license bridge smoke coverage (unchanged pre-existing exports)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  });

  it("still exports the pre-existing license bridge functions", () => {
    expect(typeof getSecureUpdateLicense).toBe("function");
    expect(typeof setSecureUpdateLicense).toBe("function");
    expect(typeof deleteSecureUpdateLicense).toBe("function");
    expect(typeof getLicenseLifecycleSnapshot).toBe("function");
    expect(typeof refreshAndReanchorLicense).toBe("function");
    expect(typeof getOrCreateSecureDeviceId).toBe("function");
  });
});
