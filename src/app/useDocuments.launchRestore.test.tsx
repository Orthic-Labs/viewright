// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useDocumentTabs } from "./useDocumentTabs";
import { useViewState } from "./useViewState";
import { useLibrary } from "./useLibrary";
import { useDocuments } from "./useDocuments";
import { SettingsProvider } from "../settings/settings";
import { getInitialOpenPaths, loadSession } from "../state/tauriBridge";

// End-to-end launch flow through the real useDocuments composition (loader + runtime effects):
// a file launched via the OS that fails to open must keep its error visible while the saved
// session restores behind it.
const LAUNCHED = "D:\\inbox\\broken.md";
const SESSION: Array<[string, boolean]> = [
  ["D:\\notes\\a.md", false],
  ["D:\\notes\\b.md", true],
  ["D:\\notes\\c.md", false],
];

vi.mock("../state/tauriBridge", () => ({
  inTauri: () => false,
  installExternalLinkGuard: vi.fn(),
  openFileDialog: vi.fn(async () => null),
  saveFileDialog: vi.fn(async () => null),
  readDocument: vi.fn(async (path: string) => {
    if (path.includes("broken")) throw new Error("Access is denied.");
    // Session reads finish after the launched open has already failed.
    await new Promise((resolve) => setTimeout(resolve, 10));
    return {
      path,
      displayName: path.split(/[\\/]/).pop(),
      format: "md",
      content: "# restored",
    };
  }),
  writeDocument: vi.fn(async () => "UTF-8"),
  writeDocumentBytes: vi.fn(async () => {}),
  deleteSecureUpdateLicense: vi.fn(async () => false),
  watchFile: vi.fn(async () => {}),
  watchFiles: vi.fn(async () => {}),
  revokePath: vi.fn(async () => {}),
  fileFingerprint: vi.fn(async () => null),
  getOrCreateSecureDeviceId: vi.fn(async () => null),
  getSecureUpdateLicense: vi.fn(async () => null),
  grantKnownFileToken: vi.fn(async (t: string) => t),
  openLinkedDocument: vi.fn(async (target: string) => target),
  regrantSavedTarget: vi.fn(async (p: string) => p),
  readClipboardContent: vi.fn(async () => ({ kind: "empty" })),
  getInitialOpenPaths: vi.fn(async () => ["D:\\inbox\\broken.md"]),
  onAppEvent: vi.fn(async () => () => {}),
  openExternal: vi.fn(),
  editImageExternal: vi.fn(async () => {}),
  printCurrentWebview: vi.fn(async () => true),
  setSecureUpdateLicense: vi.fn(async () => false),
  setWindowCollapsed: vi.fn(async () => {}),
  saveSession: vi.fn(async () => {}),
  loadSession: vi.fn(async () => [
    ["D:\\notes\\a.md", false],
    ["D:\\notes\\b.md", true],
    ["D:\\notes\\c.md", false],
  ]),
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

describe("file launch with a saved session", () => {
  it("shows a later successful launch when the first file fails and no session exists", async () => {
    vi.mocked(getInitialOpenPaths).mockResolvedValueOnce([LAUNCHED, "D:\\inbox\\good.md"]);
    vi.mocked(loadSession).mockResolvedValueOnce([]);
    const { result } = renderHook(() => useHarness(), { wrapper });

    await waitFor(() => expect(result.current.tabs.activePath).toBe("D:\\inbox\\good.md"));
    await waitFor(() => expect(result.current.docs.restoringSession).toBe(false));
    expect(result.current.tabs.openDocs.map((d) => d.path)).toEqual(["D:\\inbox\\good.md"]);
    expect(result.current.docs.error).toContain("Access is denied.");
  });

  it("keeps a failed launched file's error visible after the background restore completes", async () => {
    const { result } = renderHook(() => useHarness(), { wrapper });

    await waitFor(() => expect(result.current.docs.error).toContain("Access is denied."));
    // Restore finishes behind it: every session tab opens and the session's active tab takes over
    // (the launch produced no tab to keep active).
    await waitFor(
      () => {
        expect(result.current.docs.restoringSession).toBe(false);
        expect(result.current.tabs.openDocs.map((d) => d.path)).toEqual(
          SESSION.map(([path]) => path),
        );
      },
      { timeout: 3000 },
    );
    expect(result.current.tabs.activePath).toBe("D:\\notes\\b.md");
    expect(result.current.docs.error).toContain("Access is denied.");
    expect(result.current.tabs.openDocs.map((d) => d.path)).not.toContain(LAUNCHED);
  });
});
