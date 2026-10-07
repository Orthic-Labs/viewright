// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExplorerSections } from "./ExplorerSections";
import { resetExplorerPersistedForTests } from "./explorerState";
import type { ExplorerEntry, ExplorerLocation } from "../../../state/explorer";

const {
  explorerLocationsMock,
  explorerListDirMock,
  explorerWatchDirMock,
  explorerUnwatchDirMock,
  explorerRevealMock,
  onExplorerChangedMock,
  getSettingsMirrorMock,
  setSettingsMirrorMock,
  toastMock,
} = vi.hoisted(() => ({
  explorerLocationsMock: vi.fn(),
  explorerListDirMock: vi.fn(),
  explorerWatchDirMock: vi.fn(async () => {}),
  explorerUnwatchDirMock: vi.fn(async () => {}),
  explorerRevealMock: vi.fn(async () => {}),
  onExplorerChangedMock: vi.fn(async () => () => {}),
  getSettingsMirrorMock: vi.fn(async () => null),
  setSettingsMirrorMock: vi.fn(async () => {}),
  toastMock: vi.fn(),
}));

vi.mock("../../../state/explorer", () => ({
  explorerLocations: (...args: unknown[]) => explorerLocationsMock(...args),
  explorerListDir: (...args: unknown[]) => explorerListDirMock(...args),
  explorerWatchDir: (...args: unknown[]) => explorerWatchDirMock(...args),
  explorerUnwatchDir: (...args: unknown[]) => explorerUnwatchDirMock(...args),
  explorerReveal: (...args: unknown[]) => explorerRevealMock(...args),
  onExplorerChanged: (...args: unknown[]) => onExplorerChangedMock(...args),
}));

vi.mock("../../../state/library", () => ({
  listPins: vi.fn(async () => []),
  togglePinDir: vi.fn(async () => true),
  togglePin: vi.fn(async () => true),
  isPinnedPath: vi.fn(async () => false),
}));

vi.mock("../../../state/tauriBridge", () => ({
  getSettingsMirror: (...args: unknown[]) => getSettingsMirrorMock(...args),
  setSettingsMirror: (...args: unknown[]) => setSettingsMirrorMock(...args),
  inTauri: () => false,
  isBrowserQaMode: () => false,
  parseViewRightError: (e: unknown) =>
    e !== null && typeof e === "object" && "message" in e
      ? {
          code: String((e as { code?: unknown }).code ?? "unknown"),
          message: String((e as { message?: unknown }).message),
        }
      : { code: "unknown", message: String(e) },
}));

vi.mock("../../../state/toastBus", () => ({
  toast: (...args: unknown[]) => toastMock(...args),
}));

const LOCATIONS: ExplorerLocation[] = [
  { id: "documents", label: "Documents", kind: "documents", dir: "/docs" },
  { id: "home", label: "Home", kind: "home", dir: "/home" },
];

const DIRS: Record<string, ExplorerEntry[]> = {
  "/docs": [
    { name: "Sub", kind: "dir", modified: null, size: null, path: "/docs/Sub" },
    { name: "notes.md", kind: "md", modified: 1, size: 10, path: "/docs/notes.md" },
    { name: "setup.msi", kind: "other", modified: 1, size: 10, path: "/docs/setup.msi" },
  ],
  "/docs/Sub": [],
  "/home": [],
};

function renderSections(overrides: Partial<Parameters<typeof ExplorerSections>[0]> = {}) {
  return render(
    <ExplorerSections
      searchQuery={overrides.searchQuery}
      activePath={overrides.activePath ?? null}
      openPaths={overrides.openPaths ?? new Set()}
      recents={overrides.recents ?? []}
      pinnedPaths={overrides.pinnedPaths ?? new Set()}
      pinnedEntries={overrides.pinnedEntries ?? []}
      onActivate={overrides.onActivate ?? vi.fn()}
      onOpenRecent={overrides.onOpenRecent ?? vi.fn()}
      onOpenPath={overrides.onOpenPath ?? vi.fn()}
      onTogglePin={overrides.onTogglePin ?? vi.fn()}
      onTogglePinDir={overrides.onTogglePinDir ?? vi.fn()}
      onClearRecents={overrides.onClearRecents ?? vi.fn()}
    />,
  );
}

afterEach(() => cleanup());
beforeEach(() => {
  localStorage.clear();
  resetExplorerPersistedForTests();
  explorerListDirMock.mockReset();
  explorerListDirMock.mockImplementation(async (dir: string) => ({
    entries: DIRS[dir] ?? [],
    truncated: false,
  }));
  explorerLocationsMock.mockReset();
  explorerLocationsMock.mockImplementation(async () => LOCATIONS);
  explorerWatchDirMock.mockClear();
  explorerUnwatchDirMock.mockClear();
  explorerRevealMock.mockClear();
  onExplorerChangedMock.mockClear();
  getSettingsMirrorMock.mockClear();
  setSettingsMirrorMock.mockClear();
});

// Browser QA covers the explorer in scripts/qa-chrome-e2e.mjs. These cases remain because browser QA
// cannot seed pinned entries, observe the SQLite settings mirror, or make a directory listing fail.
describe("ExplorerSections", () => {
  it("collapses a section via its header and persists the new state", async () => {
    renderSections({
      pinnedEntries: [
        { path: "/docs/notes.md", displayName: "notes.md", format: "md", kind: "file" },
      ],
      pinnedPaths: new Set(["/docs/notes.md"]),
    });

    const pinned = await screen.findByRole("button", { name: /^Pinned/ });
    expect(screen.getByRole("treeitem", { name: "notes.md" })).toBeInTheDocument();

    fireEvent.click(pinned);
    expect(pinned).toHaveAttribute("aria-expanded", "false");
    // The body stays mounted but is hidden via the `closed` class (display:none in explorer.css).
    expect(pinned.closest(".vr-x-sec")).toHaveClass("closed");

    await waitFor(() => expect(setSettingsMirrorMock).toHaveBeenCalled());
    expect(setSettingsMirrorMock).toHaveBeenCalledWith(
      "vr.explorer.v1",
      expect.stringContaining('"pinned":false'),
    );
  });

  it("keeps pinned files out of Recent and highlights only the pinned occurrence", async () => {
    renderSections({
      recents: [
        { token: "/docs/notes.md", displayName: "notes.md", format: "md" },
        { token: "/home/todo.txt", displayName: "todo.txt", format: "txt" },
      ],
      pinnedEntries: [
        { path: "/docs/notes.md", displayName: "notes.md", format: "md", kind: "file" },
      ],
      pinnedPaths: new Set(["/docs/notes.md"]),
      activePath: "/docs/notes.md",
      openPaths: new Set(["/docs/notes.md"]),
    });

    const pinnedRow = await screen.findByRole("treeitem", { name: "notes.md" });
    expect(pinnedRow).toHaveAttribute("aria-selected", "true");

    // The same file is not listed again under Recent; the other recent file stays.
    const recentSection = screen.getByRole("button", { name: /^Recent/ }).closest(".vr-x-sec")!;
    expect(recentSection.querySelector('[data-vr-recent-path="/docs/notes.md"]')).toBeNull();
    expect(within(recentSection as HTMLElement).getByText("todo.txt")).toBeInTheDocument();

    // The Locations duplicate keeps the open-tab dot instead of a second highlight.
    const locationsTree = await screen.findByRole("tree", { name: /^Locations/ });
    const dup = await within(locationsTree).findByRole("treeitem", { name: "notes.md" });
    expect(dup).toHaveAttribute("aria-selected", "false");
    expect(dup.querySelector(".vr-x-open")).not.toBeNull();
  });

  it("shows the typed error message inline when a dir can't be listed", async () => {
    explorerListDirMock.mockImplementation(async (dir: string) => {
      if (dir === "/docs") {
        throw {
          code: "permission_denied",
          message: "ViewRight needs access to Documents — allow in System Settings ▸ Privacy",
        };
      }
      return { entries: [], truncated: false };
    });
    renderSections();
    fireEvent.click(await screen.findByRole("treeitem", { name: "Documents" }));
    expect(await screen.findByText(/ViewRight needs access to Documents/)).toBeInTheDocument();
  });
});
