// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../documents/types";
import { useDocumentTabs } from "./useDocumentTabs";
import { useHtmlSession, type HtmlConfirmState, type HtmlConflictState } from "./useHtmlSession";

// Sub-page edit loss is a real risk (audit 5.1): the dirty model decides whether the close chooser
// even appears. Test the PURE data-loss surfaces — dirty detection + discard — over the real
// useDocumentTabs refs, with I/O deps stubbed (no save path here).
vi.mock("../state/tauriBridge", () => ({
  fileFingerprint: vi.fn(async () => null),
  readDocument: vi.fn(async () => ({
    content: "",
    encoding: "UTF-8",
    fingerprint: null,
    sourceSha256: "fresh-source",
  })),
  writeDocument: vi.fn(async () => "UTF-8"),
}));

const ENTRY = "D:\\site\\index.html";
const SUB = "D:\\site\\page2.html";

function useHarness(onSaveActivity?: (entryPath: string, delta: 1 | -1) => void) {
  const tabs = useDocumentTabs();
  const [htmlConfirm, setHtmlConfirm] = useState<HtmlConfirmState>(null);
  const [htmlConflict, setHtmlConflict] = useState<HtmlConflictState>(null);
  const [, setError] = useState<string | null>(null);
  const session = useHtmlSession({
    openDocs: tabs.openDocs,
    editsRef: tabs.editsRef,
    writeEdits: tabs.writeEdits,
    htmlPagesRef: tabs.htmlPagesRef,
    writeHtmlPages: tabs.writeHtmlPages,
    htmlActivePage: tabs.htmlActivePage,
    setHtmlActivePage: tabs.setHtmlActivePage,
    setHtmlApplyNonce: tabs.setHtmlApplyNonce,
    htmlConfirm,
    setHtmlConfirm,
    htmlConflict,
    setHtmlConflict,
    onSave: vi.fn(async () => "UTF-8"),
    doClose: vi.fn(),
    markSelfSaved: vi.fn(),
    setError,
    onSaveActivity,
  });
  return { tabs, session, setHtmlConflict };
}

describe("useHtmlSession — sub-page dirty tracking + discard", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function seed(result: { current: ReturnType<typeof useHarness> }) {
    const entryDoc: LoadedDocument = {
      path: ENTRY,
      displayName: "index.html",
      format: "html",
      content: "<h1>home</h1>",
    };
    act(() => {
      result.current.tabs.setOpenDocs([entryDoc]);
      result.current.tabs.writeHtmlPages(() => ({
        [ENTRY]: {
          [SUB]: {
            original: "<h1>page2</h1>",
            edited: "<h1>page2</h1>",
            encoding: "UTF-8",
            fingerprint: null,
            sourceSha256: "old-source",
          },
        },
      }));
    });
  }

  it("reports no dirty pages for a freshly-seeded clean session", () => {
    const { result } = renderHook(() => useHarness());
    seed(result);
    expect(result.current.session.htmlDirtyPages(ENTRY)).toEqual([]);
  });

  it("marks a sub-page dirty after an edit, and clean again after discard", () => {
    const { result } = renderHook(() => useHarness());
    seed(result);
    act(() => result.current.session.setHtmlPageEdited(ENTRY, SUB, "<h1>changed</h1>"));
    const dirty = result.current.session.htmlDirtyPages(ENTRY);
    expect(dirty.map((p) => p.path)).toEqual([SUB]);
    expect(dirty[0].isEntry).toBe(false);

    act(() => result.current.session.discardHtmlPage(ENTRY, SUB));
    expect(result.current.session.htmlDirtyPages(ENTRY)).toEqual([]);
    // Buffer reverted to disk content.
    expect(result.current.tabs.htmlPagesRef.current[ENTRY][SUB].edited).toBe("<h1>page2</h1>");
  });

  it("marks the entry page dirty via shared edits, and clean again after discard", () => {
    const { result } = renderHook(() => useHarness());
    seed(result);
    act(() => result.current.tabs.writeEdits((e) => ({ ...e, [ENTRY]: "<h1>edited home</h1>" })));
    const dirty = result.current.session.htmlDirtyPages(ENTRY);
    expect(dirty.map((p) => p.path)).toEqual([ENTRY]);
    expect(dirty[0].isEntry).toBe(true);

    act(() => result.current.session.discardHtmlPage(ENTRY, ENTRY));
    expect(result.current.session.htmlDirtyPages(ENTRY)).toEqual([]);
    expect(result.current.tabs.editsRef.current[ENTRY]).toBeUndefined();
  });

  it("reports both entry and sub-page when both are dirty", () => {
    const { result } = renderHook(() => useHarness());
    seed(result);
    act(() => {
      result.current.tabs.writeEdits((e) => ({ ...e, [ENTRY]: "<h1>edited</h1>" }));
      result.current.session.setHtmlPageEdited(ENTRY, SUB, "<h1>also edited</h1>");
    });
    const paths = result.current.session
      .htmlDirtyPages(ENTRY)
      .map((p) => p.path)
      .sort();
    expect(paths).toEqual([ENTRY, SUB].sort());
  });

  it("protects the entry tab while a sub-page save is pending", async () => {
    const onSaveActivity = vi.fn();
    const { result } = renderHook(() => useHarness(onSaveActivity));
    seed(result);
    act(() => result.current.session.setHtmlPageEdited(ENTRY, SUB, "<h1>changed</h1>"));

    await act(() => result.current.session.saveHtmlPage(ENTRY, SUB));

    expect(onSaveActivity.mock.calls).toEqual([
      [ENTRY, 1],
      [ENTRY, -1],
    ]);
  });

  it("refreshes sub-page source identity while keeping edited HTML", async () => {
    const { result } = renderHook(() => useHarness());
    seed(result);
    act(() => result.current.session.setHtmlPageEdited(ENTRY, SUB, "<h1>local edit</h1>"));
    act(() => result.current.setHtmlConflict({ entryPath: ENTRY, pagePath: SUB }));

    await act(async () => result.current.session.htmlConflictKeep());

    const page = result.current.tabs.htmlPagesRef.current[ENTRY][SUB];
    expect(page.edited).toBe("<h1>local edit</h1>");
    expect(page.original).toBe("<h1>page2</h1>");
    expect(page.sourceSha256).toBe("fresh-source");
  });
});
