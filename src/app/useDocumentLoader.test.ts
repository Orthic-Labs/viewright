// @vitest-environment jsdom
import { renderHook, act, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { LoadedDocument, ViewMeta, ViewMode } from "../documents/types";
import { useDocumentLoader } from "./useDocumentLoader";
import { readDocument } from "../state/tauriBridge";

const FILE = "D:\\docs\\note.md";

vi.mock("../state/tauriBridge", () => ({
  openFileDialog: vi.fn(async () => FILE),
  readDocument: vi.fn(async (path: string) => ({
    path,
    displayName: "note.md",
    format: "md" as const,
    content: "# hello",
    fingerprint: { mtimeMs: 1, size: 7 },
  })),
  grantKnownFileToken: vi.fn(async (token: string) => `D:\\granted\\${token}`),
}));

vi.mock("../state/library", () => ({
  recordRecent: vi.fn(async () => {}),
}));

function useHarness(overrides?: { refreshLibrary?: () => Promise<void> }) {
  const [openDocs, setOpenDocs] = useState<LoadedDocument[]>([]);
  const [views, setViews] = useState<Record<string, ViewMode>>({});
  const viewsRef = useRef<Record<string, ViewMode>>({});
  const viewMetaRef = useRef<Record<string, ViewMeta>>({});
  const [activePath, setActivePath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openingPath, setOpeningPath] = useState<string | null>(null);
  const fingerprints = useRef<Map<string, { mtimeMs: number; size: number }>>(new Map());
  const writeEdits = vi.fn();
  const refreshLibrary = vi.fn(overrides?.refreshLibrary ?? (async () => {}));
  const syncPinned = vi.fn(async () => {});
  const isDirty = vi.fn(() => false);
  const clearImageDirty = vi.fn();
  const withTabKey = <T extends LoadedDocument>(doc: T, existingKey?: string): T => ({
    ...doc,
    tabKey: existingKey ?? doc.tabKey ?? "tab:1",
  });

  const loader = useDocumentLoader({
    openDocs,
    setOpenDocs,
    setViews,
    viewsRef,
    viewMetaRef,
    writeEdits,
    setError,
    setOpeningPath,
    setActivePath,
    fingerprints,
    refreshLibrary,
    syncPinned,
    isDirty,
    clearImageDirty,
    withTabKey,
  });

  return { loader, openDocs, activePath, views, error, openingPath, fingerprints };
}

describe("useDocumentLoader", () => {
  it("open() reads the document, adds a tab, activates it, and stores its fingerprint", async () => {
    const { result } = renderHook(() => useHarness());
    await act(async () => {
      await result.current.loader.open(FILE);
    });
    expect(result.current.openDocs).toHaveLength(1);
    expect(result.current.openDocs[0].path).toBe(FILE);
    expect(result.current.activePath).toBe(FILE);
    expect(result.current.views[FILE]).toBe("preview");
    expect(result.current.fingerprints.current.get(FILE)).toEqual({ mtimeMs: 1, size: 7 });
  });

  it("open({ background: true }) adds the tab without activating it", async () => {
    const { result } = renderHook(() => useHarness());
    await act(async () => {
      await result.current.loader.open(FILE, { background: true });
    });
    expect(result.current.openDocs).toHaveLength(1);
    expect(result.current.activePath).toBeNull();
  });

  it("reports an indeterminate opening state until the bridge read settles", async () => {
    let resolveRead!: (value: Awaited<ReturnType<typeof readDocument>>) => void;
    vi.mocked(readDocument).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve;
        }),
    );
    const { result } = renderHook(() => useHarness());
    let opening!: Promise<void>;
    act(() => {
      opening = result.current.loader.open(FILE);
    });
    expect(result.current.openingPath).toBe(FILE);

    await act(async () => {
      resolveRead({ path: FILE, displayName: "note.md", format: "md", content: "# hello" });
      await opening;
    });
    expect(result.current.openingPath).toBeNull();
  });

  it("releases the opening indicator before library bookkeeping settles", async () => {
    // The tab is on screen and the spinner is gone while refreshLibrary is still in flight — the
    // recents query must never sit on the critical path of an interactive open.
    let releaseLibrary!: () => void;
    const { result } = renderHook(() =>
      useHarness({
        refreshLibrary: () =>
          new Promise<void>((resolve) => {
            releaseLibrary = resolve;
          }),
      }),
    );
    let opening!: Promise<void>;
    act(() => {
      opening = result.current.loader.open(FILE);
    });

    await waitFor(() => expect(result.current.openingPath).toBeNull());
    expect(result.current.openDocs).toHaveLength(1);
    expect(result.current.activePath).toBe(FILE);

    await act(async () => {
      releaseLibrary();
      await opening;
    });
  });

  it("open() rejects unsupported binary formats without reading the file", async () => {
    const { result } = renderHook(() => useHarness());
    await act(async () => {
      await result.current.loader.open("D:\\docs\\archive.zip");
    });
    expect(result.current.openDocs).toHaveLength(0);
    expect(result.current.error).toMatch(/ZIP files yet/);
  });

  it("onOpenDialog() opens the path returned by the file dialog", async () => {
    const { result } = renderHook(() => useHarness());
    await act(async () => {
      await result.current.loader.onOpenDialog();
    });
    expect(result.current.openDocs).toHaveLength(1);
    expect(result.current.openDocs[0].path).toBe(FILE);
  });

  it("openRecent() grants the token then opens the resolved path", async () => {
    const { result } = renderHook(() => useHarness());
    await act(async () => {
      await result.current.loader.openRecent({ token: "abc" } as never);
    });
    expect(result.current.openDocs).toHaveLength(1);
    expect(result.current.openDocs[0].path).toBe("D:\\granted\\abc");
  });

  it("open({ keepError: true }) leaves an existing error alone; a plain open clears it", async () => {
    const { result } = renderHook(() => useHarness());
    await act(async () => {
      await result.current.loader.open("D:\\docs\\legacy.doc");
    });
    const unsupported = result.current.error;
    expect(unsupported).toContain("DOC");

    await act(async () => {
      await result.current.loader.open(FILE, { background: true, keepError: true });
    });
    expect(result.current.openDocs).toHaveLength(1);
    expect(result.current.error).toBe(unsupported);

    await act(async () => {
      await result.current.loader.open(FILE);
    });
    expect(result.current.error).toBeNull();
  });

  it("open({ arrange }) places the new tab in the same update that adds it", async () => {
    const { result } = renderHook(() => useHarness());
    await act(async () => {
      await result.current.loader.open("D:\\docs\\b.md", { background: true });
    });
    await act(async () => {
      await result.current.loader.open("D:\\docs\\a.md", {
        background: true,
        arrange: (docs) => [...docs].sort((x, y) => x.path.localeCompare(y.path)),
      });
    });
    expect(result.current.openDocs.map((d) => d.path)).toEqual([
      "D:\\docs\\a.md",
      "D:\\docs\\b.md",
    ]);
  });
});
