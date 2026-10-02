// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { LoadedDocument, ViewMode } from "../documents/types";
import type { ImageSaveFunction } from "../documents/image/imageSave";
import type { PdfSavePlan } from "../documents/pdf/pdfEditModel";
import { useDocumentSaver } from "./useDocumentSaver";
import {
  copyDocument,
  fileFingerprint,
  saveFileDialog,
  writeDocument,
  writeDocumentBytes,
} from "../state/tauriBridge";

const FILE = "D:\\docs\\note.txt";

vi.mock("../state/tauriBridge", () => ({
  readDocument: vi.fn(async (path: string) => ({
    path,
    displayName: "note.txt",
    format: "txt" as const,
    content: "hello",
    encoding: "UTF-8",
    fingerprint: { mtimeMs: 2, size: 5 },
  })),
  writeDocument: vi.fn(async () => "UTF-8"),
  writeDocumentBytes: vi.fn(async () => {}),
  copyDocument: vi.fn(async () => {}),
  saveFileDialog: vi.fn(async () => "D:\\docs\\note-saved.txt"),
  regrantSavedTarget: vi.fn(async (target: string) => target),
  // refreshFingerprint() (called inside onSave/onSaveAs) invokes this; without it the mock returns
  // undefined and the save catch-block swallows the TypeError into a null result.
  fileFingerprint: vi.fn(async () => ({ mtimeMs: 2, size: 5 })),
  parseViewRightError: (error: unknown) =>
    error && typeof error === "object" && "code" in error
      ? { code: String((error as { code: unknown }).code), message: String(error) }
      : { code: "unknown", message: String(error) },
}));

vi.mock("../state/library", () => ({
  recordRecent: vi.fn(async () => {}),
}));

function useHarness() {
  const editsRef = useRef<Record<string, string>>({ [FILE]: "hello" });
  const writeEdits = vi.fn();
  const [, setDocxDirtyState] = useState<Set<string>>(new Set());
  const setDocxDirty = vi.fn((updater: unknown) => setDocxDirtyState(updater as never));
  const [, setPdfDirtyState] = useState<Set<string>>(new Set());
  const pdfDirtyRef = useRef<Set<string>>(new Set());
  // Mirrors useDocumentTabs.ts's real setPdfDirty: keeps the ref in sync alongside state so
  // useDocumentSaver's "was this doc already dirty before the attempt" read stays correct.
  const setPdfDirty = vi.fn((updater: unknown) => {
    setPdfDirtyState((prev) => {
      const next =
        typeof updater === "function"
          ? (updater as (p: Set<string>) => Set<string>)(prev)
          : (updater as Set<string>);
      pdfDirtyRef.current = next;
      return next;
    });
  });
  const [openDocs, setOpenDocs] = useState<LoadedDocument[]>([
    { path: FILE, displayName: "note.txt", format: "txt", content: "hello", encoding: "UTF-8" },
  ]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [views, setViews] = useState<Record<string, ViewMode>>({});
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const fingerprints = useRef<Map<string, { mtimeMs: number; size: number }>>(new Map());
  const refreshLibrary = vi.fn(async () => {});
  const imageSaver = useRef<((output: never) => Promise<{ buffer: ArrayBuffer } | null>) | null>(
    null,
  );
  const imageSaversRef = useRef<Map<string, ImageSaveFunction>>(new Map());
  const docxSaver = useRef<(() => Promise<ArrayBuffer | null>) | null>(null);
  const docxSaversRef = useRef<Map<string, () => Promise<ArrayBuffer | null>>>(new Map());
  const pdfSaversRef = useRef<Map<string, () => Promise<Uint8Array | null>>>(new Map());
  const pdfSavePlansRef = useRef<Map<string, () => Promise<PdfSavePlan>>>(new Map());
  const clearImageDirty = vi.fn();
  const writeImagePayload = vi.fn(async () => {});
  const releaseReplacedBackingPath = vi.fn();
  const withTabKey = <T extends LoadedDocument>(doc: T, existingKey?: string): T => ({
    ...doc,
    tabKey: existingKey ?? doc.tabKey ?? "tab:1",
  });

  const saver = useDocumentSaver({
    editsRef,
    writeEdits,
    setDocxDirty,
    setPdfDirty,
    pdfDirtyRef,
    setOpenDocs,
    setActivePath,
    setViews,
    setError,
    setConflict,
    fingerprints,
    refreshLibrary,
    imageSaver,
    imageSaversRef,
    docxSaver,
    docxSaversRef,
    pdfSaversRef,
    pdfSavePlansRef,
    clearImageDirty,
    writeImagePayload,
    releaseReplacedBackingPath,
    withTabKey,
  });

  return {
    saver,
    openDocs,
    activePath,
    views,
    error,
    conflict,
    imageSaversRef,
    docxSaversRef,
    pdfSaversRef,
    pdfSavePlansRef,
    pdfDirtyRef,
  };
}

describe("useDocumentSaver", () => {
  it("onSave() writes the live edited text and clears the draft", async () => {
    const { result } = renderHook(() => useHarness());
    const doc = result.current.openDocs[0];
    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSave(doc);
    });
    expect(saved).toBe(FILE);
  });

  it("routes a backend write conflict to the existing conflict state", async () => {
    vi.mocked(writeDocument).mockRejectedValueOnce({
      code: "write_conflict",
      message: "write conflict: file changed on disk before save",
    });
    const { result } = renderHook(() => useHarness());
    await act(async () => {
      await result.current.saver.onSave({
        ...result.current.openDocs[0],
        sourceSha256: "before",
      });
    });
    expect(result.current.conflict).toBe(FILE);
    expect(result.current.error).toBeNull();
    expect(result.current.saver.selfSaved.current.has(FILE)).toBe(false);
    expect(vi.mocked(writeDocument)).toHaveBeenLastCalledWith(FILE, "hello", "UTF-8", "before");
  });

  it("publishes pending path synchronously across a deferred write", async () => {
    let releaseWrite!: () => void;
    let releaseFingerprint!: () => void;
    const writeBlocked = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    const fingerprintBlocked = new Promise<void>((resolve) => {
      releaseFingerprint = resolve;
    });
    vi.mocked(writeDocument).mockImplementationOnce(async () => {
      await writeBlocked;
      return "UTF-8";
    });
    vi.mocked(fileFingerprint).mockImplementationOnce(async () => {
      await fingerprintBlocked;
      return { mtimeMs: 2, size: 5 };
    });
    const { result } = renderHook(() => useHarness());
    const doc = result.current.openDocs[0];
    let savePromise: Promise<string | null> | undefined;
    act(() => {
      savePromise = result.current.saver.onSave(doc);
    });
    expect(result.current.saver.pendingSavePathsRef.current.has(FILE)).toBe(true);
    releaseWrite();
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.saver.pendingSavePathsRef.current.has(FILE)).toBe(true);
    releaseFingerprint();
    await act(async () => {
      await savePromise;
    });
    expect(result.current.saver.pendingSavePathsRef.current.has(FILE)).toBe(false);
  });

  it("onSaveAs() writes to the chosen target and activates it", async () => {
    vi.mocked(writeDocument).mockClear();
    const { result } = renderHook(() => useHarness());
    const doc = result.current.openDocs[0];
    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSaveAs(doc);
    });
    expect(saved).toBe("D:\\docs\\note-saved.txt");
    expect(result.current.activePath).toBe("D:\\docs\\note-saved.txt");
    expect(vi.mocked(writeDocument)).toHaveBeenLastCalledWith(
      "D:\\docs\\note-saved.txt",
      "hello",
      "UTF-8",
    );
  });

  it("coalesces concurrent Save As requests for the same document", async () => {
    vi.mocked(saveFileDialog).mockClear();
    vi.mocked(writeDocument).mockClear();
    const { result } = renderHook(() => useHarness());
    const doc = result.current.openDocs[0];
    await act(async () => {
      await Promise.all([result.current.saver.onSaveAs(doc), result.current.saver.onSaveAs(doc)]);
    });
    expect(saveFileDialog).toHaveBeenCalledTimes(1);
    expect(writeDocument).toHaveBeenCalledTimes(1);
  });

  it("markSelfSaved() marks then auto-clears a path after the TTL", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useHarness());
    act(() => {
      result.current.saver.markSelfSaved(FILE);
    });
    expect(result.current.saver.selfSaved.current.has(FILE)).toBe(true);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.saver.selfSaved.current.has(FILE)).toBe(false);
    vi.useRealTimers();
  });

  it("saves a background image through its path-owned exporter", async () => {
    const { result } = renderHook(() => useHarness());
    const image = {
      path: "D:\\docs\\background.png",
      displayName: "background.png",
      format: "image" as const,
      content: "",
    };
    const exportImage = vi.fn(async () => ({
      buffer: new Uint8Array([1, 2, 3]).buffer,
      extension: "png" as const,
      mime: "image/png",
    }));
    result.current.imageSaversRef.current.set(image.path, exportImage);

    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSave(image);
    });

    expect(exportImage).toHaveBeenCalledWith("png");
    expect(saved).toBe(image.path);
  });

  it("serializes PDF annotations & writes them to original path", async () => {
    vi.mocked(writeDocumentBytes).mockClear();
    const { result } = renderHook(() => useHarness());
    const pdf = {
      path: "D:\\docs\\report.pdf",
      displayName: "report.pdf",
      format: "pdf" as const,
      content: "",
    };
    result.current.pdfSaversRef.current.set(pdf.path, async () => new Uint8Array([37, 80, 68, 70]));

    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSave(pdf);
    });

    expect(saved).toBe(pdf.path);
    expect(writeDocumentBytes).toHaveBeenCalledWith(pdf.path, expect.any(ArrayBuffer));
    expect(new Uint8Array(vi.mocked(writeDocumentBytes).mock.calls[0][1])).toEqual(
      new Uint8Array([37, 80, 68, 70]),
    );
  });

  it("treats clean PDF Save without a plan or serializer as a successful no-op", async () => {
    vi.mocked(writeDocumentBytes).mockClear();
    vi.mocked(copyDocument).mockClear();
    const { result } = renderHook(() => useHarness());
    const pdf = {
      path: "D:\\docs\\report.pdf",
      displayName: "report.pdf",
      format: "pdf" as const,
      content: "",
    };

    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSave(pdf);
    });

    expect(saved).toBe(pdf.path);
    expect(copyDocument).not.toHaveBeenCalled();
    expect(writeDocumentBytes).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
  });

  it("copies a clean PDF byte-for-byte on Save As without invoking a serializer", async () => {
    vi.mocked(copyDocument).mockClear();
    vi.mocked(writeDocumentBytes).mockClear();
    vi.mocked(saveFileDialog).mockResolvedValueOnce("D:\\docs\\report-copy.pdf");
    const { result } = renderHook(() => useHarness());
    const pdf = {
      path: "D:\\docs\\report.pdf",
      displayName: "report.pdf",
      format: "pdf" as const,
      content: "",
    };

    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSaveAs(pdf);
    });

    expect(saved).toBe("D:\\docs\\report-copy.pdf");
    expect(copyDocument).toHaveBeenCalledWith(pdf.path, "D:\\docs\\report-copy.pdf");
    expect(writeDocumentBytes).not.toHaveBeenCalled();
    expect(result.current.activePath).toBe("D:\\docs\\report-copy.pdf");
  });

  it("keeps dirty PDF edits when no serializer is registered", async () => {
    const { result } = renderHook(() => useHarness());
    const pdf = {
      path: "D:\\docs\\report.pdf",
      displayName: "report.pdf",
      format: "pdf" as const,
      content: "",
    };
    result.current.pdfDirtyRef.current = new Set([pdf.path]);

    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSave(pdf);
    });

    expect(saved).toBeNull();
    expect(result.current.pdfDirtyRef.current.has(pdf.path)).toBe(true);
    expect(result.current.error).toBe("PDF edits could not be serialized.");
  });

  it("prefers atomic PDF save plan for source or OCR edits", async () => {
    vi.mocked(writeDocumentBytes).mockClear();
    const { result } = renderHook(() => useHarness());
    const pdf = {
      path: "D:\\docs\\report.pdf",
      displayName: "report.pdf",
      format: "pdf" as const,
      content: "",
    };
    const didCommit = vi.fn(async () => {});
    const commit = vi.fn(async () => ({
      committedPath: pdf.path,
      committedSha256: "saved-sha",
      affectedPages: [1],
      revision: { documentSha256: "saved-sha", pageCount: 1, pages: [] },
    }));
    result.current.pdfSavePlansRef.current.set(pdf.path, async () => ({ commit, didCommit }));

    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSave(pdf);
    });

    expect(saved).toBe(pdf.path);
    expect(commit).toHaveBeenCalledWith();
    expect(didCommit).toHaveBeenCalledWith(
      expect.objectContaining({ committedSha256: "saved-sha" }),
    );
    expect(writeDocumentBytes).not.toHaveBeenCalled();
  });

  it("keeps newer PDF edits dirty & avoids Save As tab replacement", async () => {
    vi.mocked(saveFileDialog).mockResolvedValueOnce("D:\\docs\\report-copy.pdf");
    const { result } = renderHook(() => useHarness());
    const pdf = {
      path: "D:\\docs\\report.pdf",
      displayName: "report.pdf",
      format: "pdf" as const,
      content: "",
    };
    const commit = vi.fn(async () => ({
      committedPath: "D:\\docs\\report-copy.pdf",
      committedSha256: "saved-sha",
      affectedPages: [1],
      revision: { documentSha256: "saved-sha", pageCount: 1, pages: [] },
      preservedUnsavedEdits: true,
    }));
    result.current.pdfSavePlansRef.current.set(pdf.path, async () => ({
      commit,
      didCommit: vi.fn(async () => {}),
    }));

    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSaveAs(pdf);
    });

    expect(saved).toBeNull();
    expect(result.current.pdfDirtyRef.current.has(pdf.path)).toBe(true);
    expect(result.current.activePath).toBeNull();
    expect(result.current.openDocs.some((doc) => doc.path === "D:\\docs\\report-copy.pdf")).toBe(
      false,
    );
  });

  it.each(["save", "same-path-save-as"])(
    "suppresses watcher echo for preserved %s PDF commits",
    async (mode) => {
      vi.mocked(fileFingerprint).mockClear();
      const { result } = renderHook(() => useHarness());
      const pdf = {
        path: "D:\\docs\\report.pdf",
        displayName: "report.pdf",
        format: "pdf" as const,
        content: "",
      };
      result.current.pdfSavePlansRef.current.set(pdf.path, async () => ({
        commit: vi.fn(async () => ({
          committedPath: pdf.path,
          committedSha256: "saved-sha",
          affectedPages: [1],
          revision: { documentSha256: "saved-sha", pageCount: 1, pages: [] },
          preservedUnsavedEdits: true,
        })),
        didCommit: vi.fn(async () => {}),
      }));

      await act(async () => {
        if (mode === "same-path-save-as") {
          vi.mocked(saveFileDialog).mockResolvedValueOnce(pdf.path);
          await result.current.saver.onSaveAs(pdf);
        } else {
          await result.current.saver.onSave(pdf);
        }
      });

      expect(fileFingerprint).toHaveBeenCalledWith(pdf.path);
      expect(result.current.pdfDirtyRef.current.has(pdf.path)).toBe(true);
    },
  );

  it("a failed save on an already-clean PDF does not mark it dirty", async () => {
    const { result } = renderHook(() => useHarness());
    const pdf = {
      path: "D:\\docs\\report.pdf",
      displayName: "report.pdf",
      format: "pdf" as const,
      content: "",
    };
    result.current.pdfSavePlansRef.current.set(pdf.path, async () => ({
      commit: vi.fn(async () => {
        throw new Error("disk full");
      }),
      didCommit: vi.fn(async () => {}),
    }));
    expect(result.current.pdfDirtyRef.current.has(pdf.path)).toBe(false);

    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSave(pdf);
    });

    expect(saved).toBeNull();
    expect(result.current.pdfDirtyRef.current.has(pdf.path)).toBe(false);
  });

  it("a failed save on an already-dirty PDF keeps it dirty", async () => {
    const { result } = renderHook(() => useHarness());
    const pdf = {
      path: "D:\\docs\\report.pdf",
      displayName: "report.pdf",
      format: "pdf" as const,
      content: "",
    };
    result.current.pdfSavePlansRef.current.set(pdf.path, async () => ({
      commit: vi.fn(async () => {
        throw new Error("disk full");
      }),
      didCommit: vi.fn(async () => {}),
    }));
    result.current.pdfDirtyRef.current = new Set([pdf.path]);

    let saved: string | null = null;
    await act(async () => {
      saved = await result.current.saver.onSave(pdf);
    });

    expect(saved).toBeNull();
    expect(result.current.pdfDirtyRef.current.has(pdf.path)).toBe(true);
  });
});
