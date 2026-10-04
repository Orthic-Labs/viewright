// @vitest-environment jsdom
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { memo, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../documents/types";
import { DocumentRouterTable } from "./DocumentRouterTable";
import { useViewState } from "./useViewState";

const saveViewState = vi.fn(async () => {});
vi.mock("../state/library", () => ({
  saveViewState: (...args: unknown[]) => saveViewState(...(args as [])),
  listPins: vi.fn(async () => []),
}));

const renders = new Map<string, number>();

// Real memo comparator, counting stub viewer: proves which routers React actually re-renders.
vi.mock("../documents/DocumentRouter", async () => {
  const actual = await vi.importActual<typeof import("../documents/DocumentRouter")>(
    "../documents/DocumentRouter",
  );
  function CountingRouter({ doc }: { doc: { path: string } }) {
    renders.set(doc.path, (renders.get(doc.path) ?? 0) + 1);
    return <div data-testid={doc.path} />;
  }
  return {
    ...actual,
    DocumentRouter: memo(CountingRouter, actual.documentRouterPropsEqual),
  };
});

const docs: LoadedDocument[] = ["/one.md", "/two.md", "/three.md"].map((path) => ({
  path,
  displayName: path.slice(1),
  format: "md",
  content: path,
}));

const noop = () => {};
const stableProps = {
  mountedDocs: docs,
  livePaths: new Set(docs.map((d) => d.path)),
  renderedPaths: new Set(docs.map((d) => d.path)),
  views: {},
  contentScrollRef: { current: null },
  onContentScroll: noop,
  onDocumentWheel: noop,
  subscribeEdits: () => noop,
  getEditSnapshot: () => undefined,
  sourceViewStateRef: { current: {} },
  onTxtChange: noop,
  onSave: noop,
  onDocxSaveAs: noop,
  onDocxSave: noop,
  onDocxChange: noop,
  docxSaver: { current: null },
  imageSaver: { current: null },
  docxSaversRef: { current: new Map() },
  pdfSaversRef: { current: new Map() },
  pdfSavePlansRef: { current: new Map() },
  imageSaversRef: { current: new Map() },
  setDocxMenu: noop,
  setPdfPrint: noop,
  setMarkdownExport: noop,
  onImageChange: noop,
  onPdfDirtyChange: noop,
  openImageSibling: noop,
  registerSearchProviderFor: () => noop,
  onPdfViewState: noop,
  findBarEl: null,
  canReplaceSearch: false,
  toggleFind: noop,
  closeFind: noop,
  onOpenPath: noop,
  trackMdxGrant: noop,
  htmlPropsFor: () => undefined,
};

afterEach(() => {
  cleanup();
  renders.clear();
  saveViewState.mockClear();
});

describe("useViewState", () => {
  it("keeps requestViewChange identity stable across tab switches", () => {
    const { result, rerender } = renderHook(({ path }) => useViewState(path, docs), {
      initialProps: { path: "/one.md" as string | null },
    });
    const first = result.current.requestViewChange;
    rerender({ path: "/two.md" });
    expect(result.current.requestViewChange).toBe(first);
    rerender({ path: null });
    expect(result.current.requestViewChange).toBe(first);
  });

  it("applies a view change to the tab that is active at call time", async () => {
    const { result, rerender } = renderHook(({ path }) => useViewState(path, docs), {
      initialProps: { path: "/one.md" },
    });
    const request = result.current.requestViewChange;
    rerender({ path: "/two.md" });
    await act(async () => {
      await request("source");
    });
    expect(result.current.views).toEqual({ "/two.md": "source" });
    expect(saveViewState).toHaveBeenCalledWith("/two.md", "source", undefined);
  });

  it("does not re-render an uninvolved live router when switching tabs", () => {
    let switchTo: (path: string) => void = noop;
    function Harness() {
      const [activePath, setActivePath] = useState("/one.md");
      switchTo = setActivePath;
      const { requestViewChange } = useViewState(activePath, docs);
      return (
        <DocumentRouterTable
          {...stableProps}
          activePath={activePath}
          onChangeView={requestViewChange}
        />
      );
    }
    render(<Harness />);
    const before = renders.get("/three.md");
    expect(before).toBeGreaterThan(0);
    const oneBefore = renders.get("/one.md") ?? 0;
    const twoBefore = renders.get("/two.md") ?? 0;

    act(() => switchTo("/two.md"));

    // The two panes whose `active` flipped re-render; the third live pane must not.
    expect(renders.get("/one.md")).toBeGreaterThan(oneBefore);
    expect(renders.get("/two.md")).toBeGreaterThan(twoBefore);
    expect(renders.get("/three.md")).toBe(before);
  });
});
