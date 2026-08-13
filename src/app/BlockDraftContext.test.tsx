// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, renderHook } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { BlockDraftProvider, useBlockDrafts, useOptionalBlockDrafts } from "./BlockDraftContext";
import { createBlockDraftRegistry } from "./blockDrafts";
import { useDocuments } from "./useDocuments";

vi.mock("../settings/settings", () => ({
  useSettings: () => ({ settings: { autoSave: false, restoreSession: false } }),
}));
vi.mock("./useDocumentLoader", () => ({
  useDocumentLoader: () => ({
    activate: vi.fn(async () => {}),
    open: vi.fn(async () => {}),
    openLiveUrl: vi.fn(async () => {}),
    openRecent: vi.fn(async () => {}),
    onOpenDialog: vi.fn(),
    openImageSibling: vi.fn(async () => {}),
  }),
}));
vi.mock("./useFormatDirtyState", () => ({
  useFormatDirtyState: () => ({
    docxSaver: { current: null },
    imageSaver: { current: null },
    docxSaversRef: { current: new Map() },
    imageSaversRef: { current: new Map() },
    onDocxSave: vi.fn(async () => {}),
    onDocxChange: vi.fn(),
    onImageChange: vi.fn(),
    clearImageDirty: vi.fn(),
    restoreImageDirty: vi.fn(),
    writeImagePayload: vi.fn(async () => {}),
  }),
}));
vi.mock("./useDocumentSaver", () => ({
  useDocumentSaver: () => ({
    onSave: vi.fn(async () => null),
    onSaveAs: vi.fn(async () => null),
    onDocxSaveAs: vi.fn(async () => null),
    markSelfSaved: vi.fn(),
    refreshFingerprint: vi.fn(),
    selfSaved: { current: new Set() },
  }),
}));
vi.mock("./useHtmlSession", () => ({
  useHtmlSession: () => ({
    reloadHtmlSubpage: vi.fn(),
    saveAllHtmlPages: vi.fn(async () => {}),
    htmlDirtyPages: vi.fn(() => []),
    ensureHtmlPage: vi.fn(),
    setHtmlPageEdited: vi.fn(),
    setHtmlActive: vi.fn(),
    saveHtmlPage: vi.fn(async () => {}),
    discardHtmlPage: vi.fn(),
    onHtmlSaveShortcut: vi.fn(),
    htmlConfirm: null,
    htmlConflict: null,
  }),
}));
vi.mock("./useDocumentWatcher", () => ({
  pickNextActive: vi.fn(),
  useDocumentWatcher: () => ({
    doClose: vi.fn(),
    reopenLastClosed: vi.fn(),
    requestClose: vi.fn(),
    closeAll: vi.fn(),
    confirmSave: vi.fn(),
    confirmDontSave: vi.fn(),
    applyReload: vi.fn(),
    reload: vi.fn(),
  }),
}));
vi.mock("./useDocumentRuntimeEffects", () => ({ useDocumentRuntimeEffects: vi.fn() }));
vi.mock("./documentPrinting", () => ({ printPdf: vi.fn(), printHtmlMarkup: vi.fn() }));

function Probe() {
  const registry = useBlockDrafts();
  return <output data-testid="registry">{String(registry)}</output>;
}

describe("BlockDraftProvider", () => {
  it("throws when the hook is used without a provider", () => {
    expect(() => renderHook(() => useBlockDrafts())).toThrow(
      "useBlockDrafts must be used within BlockDraftProvider",
    );
  });

  it("lets optional consumers render outside provider", () => {
    const { result } = renderHook(() => useOptionalBlockDrafts());
    expect(result.current).toBeNull();
  });

  it("returns the supplied registry instance", () => {
    const registry = createBlockDraftRegistry();
    const { result } = renderHook(() => useBlockDrafts(), {
      wrapper: ({ children }) => (
        <BlockDraftProvider registry={registry}>{children}</BlockDraftProvider>
      ),
    });
    expect(result.current).toBe(registry);
  });

  it("keeps the supplied registry identity across provider rerenders", () => {
    const registry = createBlockDraftRegistry();
    const { rerender } = render(
      <BlockDraftProvider registry={registry}>
        <Probe />
      </BlockDraftProvider>,
    );
    expect(document.querySelector("[data-testid=registry]")).toHaveTextContent(String(registry));
    rerender(
      <BlockDraftProvider registry={registry}>
        <Probe />
      </BlockDraftProvider>,
    );
    expect(document.querySelector("[data-testid=registry]")).toHaveTextContent(String(registry));
  });

  it("keeps useDocuments-owned registry stable across rerenders", () => {
    const { result, rerender } = renderHook(() => {
      const [openDocs, setOpenDocs] = useState([]);
      const [activePath, setActivePath] = useState<string | null>(null);
      const [views, setViews] = useState<Record<string, "preview">>({});
      const editsRef = useRef<Record<string, string>>({});
      const htmlPagesRef = useRef({});
      const tabs = {
        openDocs,
        setOpenDocs,
        activePath,
        setActivePath,
        editsRef,
        writeEdits: vi.fn(),
        writeEditsLive: vi.fn(),
        docxDirtyRef: useRef(new Set<string>()),
        setDocxDirty: vi.fn(),
        imageDirtyRef: useRef(new Set<string>()),
        setImageDirty: vi.fn(),
        htmlPagesRef,
        writeHtmlPages: vi.fn(),
        htmlActivePage: {},
        setHtmlActivePage: vi.fn(),
        setHtmlApplyNonce: vi.fn(),
        mdxGrantsRef: useRef(new Map()),
        trackMdxGrant: vi.fn(),
      } as never;
      const viewState = {
        setViews,
        viewsRef: useRef(views),
        viewMetaRef: useRef({}),
        dropViewState: vi.fn(),
      } as never;
      const library = { refreshLibrary: vi.fn(async () => {}), syncPinned: vi.fn(async () => {}) };
      return useDocuments({ tabs, viewState, library });
    });
    const registry = result.current.blockDrafts;
    rerender();
    expect(result.current.blockDrafts).toBe(registry);
  });
});
