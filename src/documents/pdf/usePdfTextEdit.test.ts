// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePdfTextEdit } from "./usePdfTextEdit";
import { editPdfText } from "../../state/tauriBridge";

vi.mock("../../state/tauriBridge", () => ({
  editPdfText: vi.fn(),
}));

const PATH = "D:\\docs\\sample.pdf";

describe("usePdfTextEdit", () => {
  beforeEach(() => {
    vi.mocked(editPdfText).mockReset();
  });

  it("defaults to inactive with no selection (view-first invariant)", () => {
    const { result } = renderHook(() => usePdfTextEdit({ documentPath: PATH }));
    expect(result.current.active).toBe(false);
    expect(result.current.selection).toBeNull();
  });

  it("clears selection and status when activation is toggled", () => {
    const { result } = renderHook(() => usePdfTextEdit({ documentPath: PATH }));
    act(() => result.current.selectSpan({ page: 1, original: "Hello" }));
    expect(result.current.selection).toEqual({ page: 1, original: "Hello" });
    act(() => result.current.setActive(false));
    expect(result.current.selection).toBeNull();
  });

  it("reports success when the backend applies the edit", async () => {
    vi.mocked(editPdfText).mockResolvedValueOnce({
      editsApplied: 1,
      editsSkipped: [],
      editsNotFound: [],
    });
    const { result } = renderHook(() => usePdfTextEdit({ documentPath: PATH }));
    act(() => result.current.selectSpan({ page: 1, original: "Hello" }));
    await act(async () => {
      await result.current.applyEdit("Hi");
    });
    expect(editPdfText).toHaveBeenCalledWith(PATH, [
      { target: "Hello", replacement: "Hi", location: undefined },
    ]);
    expect(result.current.status).toEqual({ kind: "applied", message: "Text updated." });
    expect(result.current.selection).toBeNull();
  });

  it("passes the selected span's page + occurrence index as the edit's exact location", async () => {
    vi.mocked(editPdfText).mockResolvedValueOnce({
      editsApplied: 1,
      editsSkipped: [],
      editsNotFound: [],
    });
    const { result } = renderHook(() => usePdfTextEdit({ documentPath: PATH }));
    act(() => result.current.selectSpan({ page: 3, original: "Total", occurrenceIndex: 1 }));
    await act(async () => {
      await result.current.applyEdit("Sum");
    });
    expect(editPdfText).toHaveBeenCalledWith(PATH, [
      {
        target: "Total",
        replacement: "Sum",
        location: { page: 3, occurrenceIndex: 1 },
      },
    ]);
  });

  it("reports a glyph-coverage skip honestly instead of claiming success", async () => {
    vi.mocked(editPdfText).mockResolvedValueOnce({
      editsApplied: 0,
      editsSkipped: [
        {
          target: "Café",
          replacement: "Cafe™",
          fontName: "Subset+Helvetica",
          missingChars: ["™"],
        },
      ],
      editsNotFound: [],
    });
    const { result } = renderHook(() => usePdfTextEdit({ documentPath: PATH }));
    act(() => result.current.selectSpan({ page: 1, original: "Café" }));
    await act(async () => {
      await result.current.applyEdit("Cafe™");
    });
    expect(result.current.status?.kind).toBe("skipped");
    expect(result.current.status?.message).toContain("Subset+Helvetica");
  });

  it("reports not-found when the target text disappeared", async () => {
    vi.mocked(editPdfText).mockResolvedValueOnce({
      editsApplied: 0,
      editsSkipped: [],
      editsNotFound: ["Hello"],
    });
    const { result } = renderHook(() => usePdfTextEdit({ documentPath: PATH }));
    act(() => result.current.selectSpan({ page: 1, original: "Hello" }));
    await act(async () => {
      await result.current.applyEdit("Hi");
    });
    expect(result.current.status?.kind).toBe("not-found");
  });

  it("is a no-op when the replacement is identical to the original", async () => {
    const { result } = renderHook(() => usePdfTextEdit({ documentPath: PATH }));
    act(() => result.current.selectSpan({ page: 1, original: "Hello" }));
    await act(async () => {
      await result.current.applyEdit("Hello");
    });
    expect(editPdfText).not.toHaveBeenCalled();
    expect(result.current.selection).toBeNull();
  });
});
