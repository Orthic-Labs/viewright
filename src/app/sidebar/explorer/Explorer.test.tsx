// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExplorerSections } from "./ExplorerSections";
import { resetExplorerPersistedForTests } from "./explorerState";
import { Sidebar } from "../../Sidebar";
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

function listCalls(dir: string) {
  return explorerListDirMock.mock.calls.filter((c) => c[0] === dir);
}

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

describe("ExplorerSections", () => {
  it("finds supported files from browsed locations & opens their broker path", async () => {
    const onOpenPath = vi.fn();
    renderSections({ searchQuery: "NOTES", activePath: "/docs/Sub/current.md", onOpenPath });
    fireEvent.click(await screen.findByRole("button", { name: "notes.md" }));
    expect(onOpenPath).toHaveBeenCalledWith("/docs/notes.md");
    expect(screen.queryByText("setup.msi")).toBeNull();
  });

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

  it("shows the Pinned section only while it has entries", async () => {
    renderSections();
    // Wait for hydration (Locations renders) — no Pinned header should exist with no pins.
    await screen.findByRole("button", { name: /^Locations/ });
    expect(screen.queryByRole("button", { name: /^Pinned/ })).toBeNull();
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

  it("highlights the Recent occurrence and marks the Locations duplicate with the dot", async () => {
    renderSections({
      recents: [{ token: "/docs/notes.md", displayName: "notes.md", format: "md" }],
      activePath: "/docs/notes.md",
      openPaths: new Set(["/docs/notes.md"]),
    });

    const recentSection = (await screen.findByRole("button", { name: /^Recent/ })).closest(
      ".vr-x-sec",
    )!;
    const recentRow = recentSection.querySelector('[data-vr-recent-path="/docs/notes.md"]');
    expect(recentRow).toHaveAttribute("aria-current", "true");

    const locationsTree = await screen.findByRole("tree", { name: /^Locations/ });
    const dup = await within(locationsTree).findByRole("treeitem", { name: "notes.md" });
    expect(dup).toHaveAttribute("aria-selected", "false");
    expect(dup.querySelector(".vr-x-open")).not.toBeNull();
  });

  it("lazy-lists a dir once across expand → collapse → re-expand", async () => {
    renderSections();

    const docs = await screen.findByRole("treeitem", { name: "Documents" });
    fireEvent.click(docs);
    await screen.findByRole("treeitem", { name: "notes.md" });
    expect(listCalls("/docs")).toHaveLength(1);
    expect(explorerWatchDirMock).toHaveBeenCalledWith("/docs");

    fireEvent.click(docs); // collapse
    expect(screen.queryByRole("treeitem", { name: "notes.md" })).toBeNull();
    await waitFor(() => expect(explorerUnwatchDirMock).toHaveBeenCalledWith("/docs"));

    fireEvent.click(docs); // re-expand — cached listing, no second list call
    await screen.findByRole("treeitem", { name: "notes.md" });
    expect(listCalls("/docs")).toHaveLength(1);
  });

  it("renders exactly the entries the bridge returns (hidden filtering is the bridge's job)", async () => {
    renderSections();
    fireEvent.click(await screen.findByRole("treeitem", { name: "Documents" }));
    await screen.findByRole("treeitem", { name: "notes.md" });

    const tree = screen.getByRole("tree", { name: /^Locations/ });
    // 2 roots (Documents, Home) + the 3 listed children of /docs.
    expect(tree.querySelectorAll('[role="treeitem"]')).toHaveLength(2 + DIRS["/docs"].length);
    expect(screen.getByRole("treeitem", { name: "Sub" })).toBeInTheDocument();
    expect(screen.getByRole("treeitem", { name: "setup.msi" })).toBeInTheDocument();
    expect(screen.queryByText(".DS_Store")).toBeNull();
  });

  it("opens supported files via onOpenPath but never opens 'other' rows", async () => {
    const onOpenPath = vi.fn();
    const onActivate = vi.fn();
    renderSections({ onOpenPath, onActivate });

    fireEvent.click(await screen.findByRole("treeitem", { name: "Documents" }));
    fireEvent.click(await screen.findByRole("treeitem", { name: "notes.md" }));
    expect(onOpenPath).toHaveBeenCalledWith("/docs/notes.md");

    const other = await screen.findByRole("treeitem", { name: "setup.msi" });
    expect(other).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(other);
    fireEvent.keyDown(other, { key: "Enter" });
    expect(onOpenPath).toHaveBeenCalledTimes(1);
    expect(onOpenPath).not.toHaveBeenCalledWith("/docs/setup.msi");
    expect(onActivate).not.toHaveBeenCalled();
  });

  it("hides Pin (and Open) in the context menu for 'other' files, keeps them for supported files", async () => {
    renderSections();
    fireEvent.click(await screen.findByRole("treeitem", { name: "Documents" }));

    const other = await screen.findByRole("treeitem", { name: "setup.msi" });
    fireEvent.contextMenu(other);
    expect(
      await screen.findByRole("menuitem", { name: /Reveal in (Finder|File Explorer)/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Copy Path" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Pin" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Open" })).toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    fireEvent.contextMenu(screen.getByRole("treeitem", { name: "notes.md" }));
    expect(await screen.findByRole("menuitem", { name: "Pin" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Open" })).toBeInTheDocument();
  });

  it("expands a dir row with the Right arrow (ARIA tree keyboard nav)", async () => {
    renderSections();
    const docs = await screen.findByRole("treeitem", { name: "Documents" });
    (docs as HTMLElement).focus();
    expect(docs).toHaveAttribute("aria-expanded", "false");

    fireEvent.keyDown(docs, { key: "ArrowRight" });
    await screen.findByRole("treeitem", { name: "notes.md" });
    expect(docs).toHaveAttribute("aria-expanded", "true");
    expect(listCalls("/docs")).toHaveLength(1);

    // Right again moves into the first child.
    fireEvent.keyDown(docs, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("treeitem", { name: "Sub" }));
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

  it("reveals the active file: expands ancestors and marks the row selected", async () => {
    renderSections({ activePath: "/docs/notes.md" });
    const row = await screen.findByRole("treeitem", { name: "notes.md" });
    expect(row).toHaveAttribute("aria-selected", "true");
    expect(listCalls("/docs")).toHaveLength(1);
  });

  it("lets the user collapse the folder holding the active file (reveal doesn't re-open it)", async () => {
    renderSections({ activePath: "/docs/notes.md" });
    await screen.findByRole("treeitem", { name: "notes.md" });
    const docs = screen.getByRole("treeitem", { name: "Documents" });

    fireEvent.click(docs); // collapse

    await waitFor(() => expect(docs).toHaveAttribute("aria-expanded", "false"));
    expect(screen.queryByRole("treeitem", { name: "notes.md" })).toBeNull();
  });
});

describe("Sidebar shell", () => {
  const sidebarProps = () => ({
    activePath: null,
    openPaths: new Set<string>(),
    recents: [],
    pinnedPaths: new Set<string>(),
    pinnedEntries: [],
    onActivate: vi.fn(),
    onOpenRecent: vi.fn(),
    onOpenPath: vi.fn(),
    onTogglePin: vi.fn(),
    onTogglePinDir: vi.fn(),
    onClearRecents: vi.fn(),
    onOpenDialog: vi.fn(),
    onOpenUrl: vi.fn(),
    onOpenClipboard: vi.fn(),
    onNew: vi.fn(),
    onOpenSettings: vi.fn(),
    onCollapsedChange: vi.fn(),
  });

  it("shows the rail, not the explorer, when collapsed", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    const { container } = render(<Sidebar {...sidebarProps()} />);
    expect(container.querySelector('[data-vr-sidebar="expanded"]')).toBeNull();
    expect(container.querySelector('[data-vr-sidebar="rail"]')).not.toBeNull();
  });

  it("still toggles via the viewright:toggle-sidebar window event", async () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    const onCollapsedChange = vi.fn();
    const { container } = render(
      <Sidebar {...sidebarProps()} onCollapsedChange={onCollapsedChange} />,
    );
    expect(container.querySelector('[data-vr-sidebar="expanded"]')).toBeNull();
    expect(container.querySelector('[data-vr-sidebar="rail"]')).not.toBeNull();
    fireEvent(window, new Event("viewright:toggle-sidebar"));
    await waitFor(() =>
      expect(container.querySelector('[data-vr-sidebar="expanded"]')).not.toBeNull(),
    );
    expect(localStorage.getItem("vr.sidebar.pinned")).toBe("1");
  });
});
