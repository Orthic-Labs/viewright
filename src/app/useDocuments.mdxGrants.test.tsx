// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { renderHook, act } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useDocumentTabs } from "./useDocumentTabs";
import { useViewState } from "./useViewState";
import { useLibrary } from "./useLibrary";
import { useDocuments } from "./useDocuments";
import { SettingsProvider } from "../settings/settings";

// MDX component-import grants (mdxResolver.ts + MdxPreviewFrame.tsx) are reported up to the owning
// tab via trackMdxGrant and must be revoked exactly like HTML sub-page grants when that tab closes —
// otherwise the broker's authorized set only shrinks on app exit (the leak this lane fixes). Exercise
// the real useDocumentTabs + useDocuments composition (not a stub) so the teardownDoc revocation path
// is proven end-to-end at the hook level.
//
// `vi.mock` factories are hoisted above top-level const declarations, so the shared spy must be
// created via vi.hoisted (mirrors App.test.tsx's `h`/`updater` pattern) rather than a plain const.
const h = vi.hoisted(() => ({ revokePath: vi.fn(async () => {}) }));
const revokePath = h.revokePath;

vi.mock("../state/tauriBridge", () => ({
  inTauri: () => false,
  installExternalLinkGuard: vi.fn(),
  openFileDialog: vi.fn(async () => null),
  saveFileDialog: vi.fn(async () => null),
  readDocument: vi.fn(async (path: string) => ({
    path,
    displayName: path.split(/[\\/]/).pop(),
    format: path.endsWith(".mdx") ? "mdx" : "txt",
    content: "",
  })),
  writeDocument: vi.fn(async () => "UTF-8"),
  writeDocumentBytes: vi.fn(async () => {}),
  deleteSecureUpdateLicense: vi.fn(async () => false),
  watchFile: vi.fn(async () => {}),
  watchFiles: vi.fn(async () => {}),
  revokePath: h.revokePath,
  fileFingerprint: vi.fn(async () => null),
  getOrCreateSecureDeviceId: vi.fn(async () => null),
  getSecureUpdateLicense: vi.fn(async () => null),
  grantKnownFileToken: vi.fn(async (t: string) => t),
  openLinkedDocument: vi.fn(async (target: string) => target),
  regrantSavedTarget: vi.fn(async (p: string) => p),
  readClipboardContent: vi.fn(async () => ({ kind: "empty" })),
  getInitialOpenPaths: vi.fn(async () => []),
  onAppEvent: vi.fn(async () => () => {}),
  openExternal: vi.fn(),
  editImageExternal: vi.fn(async () => {}),
  printCurrentWebview: vi.fn(async () => true),
  setSecureUpdateLicense: vi.fn(async () => false),
  setWindowCollapsed: vi.fn(async () => {}),
  saveSession: vi.fn(async () => {}),
  loadSession: vi.fn(async () => []),
  clearSession: vi.fn(async () => {}),
  saveSetupRecovery: vi.fn(async () => {}),
  loadSetupRecovery: vi.fn(async () => null),
  clearSetupRecovery: vi.fn(async () => {}),
  getSettingsMirror: vi.fn(async () => null),
  isBrowserQaMode: vi.fn(() => false),
  setSettingsMirror: vi.fn(async () => {}),
}));

vi.mock("../state/library", () => ({
  listRecent: vi.fn(async () => []),
  listPins: vi.fn(async () => []),
  togglePin: vi.fn(async () => true),
  togglePinDir: vi.fn(async () => true),
  recordRecent: vi.fn(async () => {}),
  saveViewState: vi.fn(async () => {}),
  isPinnedPath: vi.fn(async () => false),
}));

vi.mock("./documentPrinting", () => ({
  printPdf: vi.fn(async () => {}),
}));

const ENTRY = "D:\\notes\\article.mdx";
const IMPORTED_A = "D:\\notes\\Chart.jsx";
const IMPORTED_B = "D:\\notes\\Footer.jsx";

function useHarness() {
  const tabs = useDocumentTabs();
  const viewState = useViewState(tabs.activePath, tabs.openDocs);
  const library = useLibrary(tabs.openDocs);
  const docs = useDocuments({ tabs, viewState, library });
  return { tabs, docs };
}

function wrapper({ children }: { children: React.ReactNode }) {
  return <SettingsProvider>{children}</SettingsProvider>;
}

describe("MDX import grant tracking + revocation (V-D)", () => {
  it("revokes every tracked MDX import grant when the owning tab closes", async () => {
    const { result } = renderHook(() => useHarness(), { wrapper });

    act(() => {
      result.current.tabs.setOpenDocs([
        { path: ENTRY, displayName: "article.mdx", format: "mdx", content: "" },
      ]);
      result.current.tabs.setActivePath(ENTRY);
    });

    // Simulate the resolver/preview-frame reporting two successful grants for this document (one
    // compile-time import, one in-preview link click) — same call the wired onImportGranted makes.
    act(() => {
      result.current.docs.trackMdxGrant(ENTRY, IMPORTED_A);
      result.current.docs.trackMdxGrant(ENTRY, IMPORTED_B);
    });
    expect(result.current.tabs.mdxGrantsRef.current[ENTRY]).toEqual(
      new Set([IMPORTED_A, IMPORTED_B]),
    );

    revokePath.mockClear();
    await act(async () => {
      result.current.docs.requestClose(ENTRY);
    });

    expect(revokePath).toHaveBeenCalledWith(IMPORTED_A);
    expect(revokePath).toHaveBeenCalledWith(IMPORTED_B);
    expect(revokePath).not.toHaveBeenCalledWith(ENTRY); // the entry itself is never in its own grant set
    // The tracking map entry is torn down with the tab — no stale reference retained after close.
    expect(result.current.tabs.mdxGrantsRef.current[ENTRY]).toBeUndefined();
  });

  it("re-resolving the same import within a session does not double-track (Set semantics)", () => {
    const { result } = renderHook(() => useHarness(), { wrapper });
    act(() => {
      result.current.tabs.setOpenDocs([
        { path: ENTRY, displayName: "article.mdx", format: "mdx", content: "" },
      ]);
    });
    act(() => {
      result.current.docs.trackMdxGrant(ENTRY, IMPORTED_A);
      result.current.docs.trackMdxGrant(ENTRY, IMPORTED_A); // HMR-style re-resolve of the same path
    });
    expect(result.current.tabs.mdxGrantsRef.current[ENTRY].size).toBe(1);
  });

  it("closing an mdx tab with no tracked grants is a no-op (never revokes the entry path itself)", async () => {
    const { result } = renderHook(() => useHarness(), { wrapper });
    act(() => {
      result.current.tabs.setOpenDocs([
        { path: ENTRY, displayName: "article.mdx", format: "mdx", content: "" },
      ]);
      result.current.tabs.setActivePath(ENTRY);
    });
    revokePath.mockClear();
    await act(async () => {
      result.current.docs.requestClose(ENTRY);
    });
    expect(revokePath).not.toHaveBeenCalled();
  });
});
