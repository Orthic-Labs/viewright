// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePendingSavePaths } from "./usePendingSavePaths";

const FILE = "D:\\docs\\note.docx";

describe("usePendingSavePaths", () => {
  it("publishes DOCX pending path before deferred persistence starts", async () => {
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const persistDocx = vi.fn(async () => {
      await blocked;
    });
    const { result } = renderHook(() =>
      usePendingSavePaths({
        persistDocx,
        saverPendingSavePaths: new Set(),
      }),
    );
    let savePromise: Promise<void> | undefined;
    act(() => {
      savePromise = result.current.onDocxSave(FILE, new ArrayBuffer(0));
    });
    expect(result.current.pendingSavePathsRef.current.has(FILE)).toBe(true);
    release();
    await act(async () => {
      await savePromise;
    });
    expect(result.current.pendingSavePathsRef.current.has(FILE)).toBe(false);
  });

  it("tracks HTML save activity synchronously", () => {
    const { result } = renderHook(() =>
      usePendingSavePaths({
        persistDocx: vi.fn(async () => {}),
        saverPendingSavePaths: new Set(),
      }),
    );
    act(() => result.current.onHtmlSaveActivity(FILE, 1));
    expect(result.current.pendingSavePathsRef.current.has(FILE)).toBe(true);
    act(() => result.current.onHtmlSaveActivity(FILE, -1));
    expect(result.current.pendingSavePathsRef.current.has(FILE)).toBe(false);
  });
});
