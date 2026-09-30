import { describe, expect, it, vi } from "vitest";
import { invalidatePdfPreview, withPdfRevisionCacheBust } from "./usePdfSavePlan";

describe("withPdfRevisionCacheBust", () => {
  it("binds native stream URL to committed revision", () => {
    expect(withPdfRevisionCacheBust("viewright-stream://localhost/pdf-token", "sha/next")).toBe(
      "viewright-stream://localhost/pdf-token?vr_revision=sha%2Fnext",
    );
  });

  it("preserves existing query and fragment", () => {
    expect(withPdfRevisionCacheBust("viewright-stream://localhost/pdf?mode=display#page=2", "next")).toBe(
      "viewright-stream://localhost/pdf?mode=display&vr_revision=next#page=2",
    );
  });
});

it("invalidates published preview and retires its loading task", async () => {
  const destroy = vi.fn(async () => undefined);
  const task = { destroyed: false, destroy } as never;
  const loading = { current: task };
  const doc = { current: {} as never };
  const pages = { current: new Set([1, 2]) };
  const seq = { current: 4 };

  invalidatePdfPreview(seq, loading, doc, pages);

  expect(seq.current).toBe(5);
  expect(loading.current).toBeNull();
  expect(doc.current).toBeNull();
  expect(pages.current).toEqual(new Set());
  expect(destroy).toHaveBeenCalledOnce();
});
