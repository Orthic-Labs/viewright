// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "./Sidebar";
import type { FileEntry, PinEntry } from "../state/library";
import type { ComponentProps } from "react";

// The explorer internals (lazy tree, watchers, persistence, active-file reveal, context menus)
// live in src/app/sidebar/explorer/Explorer.test.tsx. This file covers the SHELL contract: the
// collapsed state renders nothing, the titlebar row + action row + footer stay in place, and the
// width resizer persists.
vi.mock("../state/explorer", () => ({
  explorerLocations: vi.fn(async () => []),
  explorerListDir: vi.fn(async () => ({ entries: [], truncated: false })),
  explorerWatchDir: vi.fn(async () => {}),
  explorerUnwatchDir: vi.fn(async () => {}),
  explorerReveal: vi.fn(async () => {}),
  onExplorerChanged: vi.fn(async () => () => {}),
}));

vi.mock("../state/library", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../state/library")>();
  return {
    ...actual,
    listPins: vi.fn(async () => []),
    togglePinDir: vi.fn(async () => true),
  };
});

vi.mock("../state/tauriBridge", () => ({
  getSettingsMirror: vi.fn(async () => null),
  setSettingsMirror: vi.fn(async () => {}),
  inTauri: () => false,
  isBrowserQaMode: () => false,
  revealInFileExplorer: vi.fn(async () => {}),
  parseViewRightError: (e: unknown) => ({
    code: "unknown",
    message: e instanceof Error ? e.message : String(e),
  }),
}));

afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

type SidebarProps = ComponentProps<typeof Sidebar>;

function renderSidebar(overrides: Partial<SidebarProps> = {}) {
  return render(
    <Sidebar
      activePath={overrides.activePath ?? null}
      openPaths={overrides.openPaths ?? new Set<string>()}
      recents={overrides.recents ?? []}
      pinnedPaths={overrides.pinnedPaths ?? new Set<string>()}
      pinnedEntries={overrides.pinnedEntries ?? []}
      onActivate={overrides.onActivate ?? vi.fn()}
      onOpenRecent={overrides.onOpenRecent ?? vi.fn()}
      onOpenPath={overrides.onOpenPath ?? vi.fn()}
      onTogglePin={overrides.onTogglePin ?? vi.fn()}
      onTogglePinDir={overrides.onTogglePinDir ?? vi.fn()}
      onClearRecents={overrides.onClearRecents ?? vi.fn()}
      onOpenDialog={overrides.onOpenDialog ?? vi.fn()}
      onOpenUrl={overrides.onOpenUrl ?? vi.fn()}
      onOpenClipboard={overrides.onOpenClipboard ?? vi.fn()}
      onNew={overrides.onNew ?? vi.fn()}
      onOpenSettings={overrides.onOpenSettings ?? vi.fn()}
      onCollapsedChange={overrides.onCollapsedChange}
    />,
  );
}

describe("Sidebar", () => {
  it("shows the thin rail when collapsed — expand, New, Recent, Settings; no explorer", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    const { container } = renderSidebar();
    expect(container.querySelector('[data-vr-sidebar="rail"]')).not.toBeNull();
    expect(container.querySelector('[data-vr-sidebar="expanded"]')).toBeNull();
    expect(screen.getByRole("button", { name: /Show sidebar/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New document" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recent files" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
  });

  it("toggles open via the viewright:toggle-sidebar window event and persists the choice", async () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    const { container } = renderSidebar();
    expect(container.querySelector('[data-vr-sidebar="expanded"]')).toBeNull();

    fireEvent(window, new Event("viewright:toggle-sidebar"));
    await waitFor(() =>
      expect(container.querySelector('[data-vr-sidebar="expanded"]')).not.toBeNull(),
    );
    expect(localStorage.getItem("vr.sidebar.pinned")).toBe("1");
  });

  it("reports collapsed state through onCollapsedChange", async () => {
    const onCollapsedChange = vi.fn();
    renderSidebar({ onCollapsedChange });
    await waitFor(() => expect(onCollapsedChange).toHaveBeenCalledWith(false));
  });

  it("renders the Pinned, Recent and Locations sections (Pinned only while populated)", async () => {
    renderSidebar({
      pinnedEntries: [{ path: "/docs/a.md", displayName: "a.md", format: "md", kind: "file" }],
      pinnedPaths: new Set(["/docs/a.md"]),
    });
    expect(await screen.findByRole("button", { name: /^Pinned/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Recent/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Locations/ })).toBeInTheDocument();
  });

  it("shows no Pinned section when nothing is pinned", async () => {
    renderSidebar();
    await screen.findByRole("button", { name: /^Locations/ });
    expect(screen.queryByRole("button", { name: /^Pinned/ })).toBeNull();
  });

  it("expands filename search inline, opens matching recent & closes with Escape", async () => {
    const onOpenRecent = vi.fn();
    const notes = { token: "recent-notes", displayName: "Notes.md", format: "md" as const };
    renderSidebar({
      recents: [notes, { token: "other", displayName: "Other.pdf", format: "pdf" }],
      onOpenRecent,
    });
    fireEvent.click(screen.getByRole("button", { name: "Search documents" }));
    const input = screen.getByRole("textbox", { name: "Document name" });
    expect(document.activeElement).toBe(input);
    expect(screen.queryByLabelText("Find text")).toBeNull();
    fireEvent.change(input, { target: { value: "NOTES" } });
    expect(screen.queryByText("Other.pdf")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Notes.md" }));
    expect(onOpenRecent).toHaveBeenCalledWith(notes);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Document name" })).toBeNull();
    expect(screen.getByText("Other.pdf")).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Search documents" }));
  });

  it("searches every recent, deduplicates pins & activates already open files", () => {
    const onActivate = vi.fn();
    const onOpenPath = vi.fn();
    const recents = Array.from({ length: 8 }, (_, index) => ({
      token: `/docs/notes-${index}.md`,
      displayName: `notes-${index}.md`,
      format: "md" as const,
    }));
    renderSidebar({
      recents,
      pinnedEntries: [
        { path: recents[7].token, displayName: recents[7].displayName, format: "md", kind: "file" },
      ],
      openPaths: new Set([recents[7].token]),
      onActivate,
      onOpenPath,
    });
    fireEvent.click(screen.getByRole("button", { name: "Search documents" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Document name" }), {
      target: { value: "notes-6" },
    });
    expect(screen.getByRole("button", { name: "notes-6.md" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Document name" }), {
      target: { value: "notes-7" },
    });
    expect(screen.getAllByRole("button", { name: "notes-7.md" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "notes-7.md" }));
    expect(onActivate).toHaveBeenCalledWith(recents[7].token);
    expect(onOpenPath).not.toHaveBeenCalled();
  });

  it("deduplicates opaque recent tokens with open paths & keeps same-named distinct files", () => {
    const onActivate = vi.fn();
    renderSidebar({
      recents: [
        {
          token: "known:first",
          displayPath: "/one/notes.md",
          displayName: "notes.md",
          format: "md",
        },
        {
          token: "known:second",
          displayPath: "/two/notes.md",
          displayName: "notes.md",
          format: "md",
        },
      ],
      openPaths: new Set(["/one/notes.md"]),
      onActivate,
    });
    fireEvent.click(screen.getByRole("button", { name: "Search documents" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Document name" }), {
      target: { value: "notes" },
    });
    const results = screen.getAllByRole("button", { name: "notes.md" });
    expect(results).toHaveLength(2);
    fireEvent.click(results[0]);
    expect(onActivate).toHaveBeenCalledWith("/one/notes.md");
  });

  it("opens recents through onOpenRecent", async () => {
    const onOpenRecent = vi.fn();
    const recents: FileEntry[] = [{ token: "recent-token", displayName: "notes.md", format: "md" }];
    renderSidebar({ recents, onOpenRecent });
    fireEvent.click(await screen.findByText("notes.md"));
    expect(onOpenRecent).toHaveBeenCalledWith(recents[0]);
  });

  it("renders pinned entries in the Pinned section", async () => {
    const pinnedEntries: PinEntry[] = [
      { path: "/docs/Projects", displayName: "Projects", format: "dir", kind: "dir" },
      { path: "/docs/a.md", displayName: "a.md", format: "md", kind: "file" },
    ];
    renderSidebar({ pinnedEntries, pinnedPaths: new Set(pinnedEntries.map((p) => p.path)) });
    expect(await screen.findByText("Projects")).toBeInTheDocument();
    expect(screen.getByText("a.md")).toBeInTheDocument();
  });

  it("keeps the collapse button in the 52px titlebar row", async () => {
    const { container } = renderSidebar();
    const titlebar = container.querySelector("[data-vr-sidebar-titlebar]")!;
    expect(titlebar).toHaveClass("h-[52px]");
    expect(
      titlebar.contains(screen.getByRole("button", { name: "Collapse sidebar" })),
    ).toBeTruthy();
  });

  it("collapses via the titlebar button", async () => {
    const { container } = renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    await waitFor(() => expect(container.querySelector('[data-vr-sidebar="rail"]')).not.toBeNull());
    expect(localStorage.getItem("vr.sidebar.pinned")).toBe("0");
  });

  it("moves the ViewRight wordmark to the footer and keeps settings icon-only", () => {
    renderSidebar();
    const sidebar = screen.getByRole("complementary");
    const wordmark = sidebar.querySelector("[data-vr-sidebar-footer-brand]")!;
    expect(wordmark).toHaveTextContent("ViewRight");
    expect(sidebar.querySelector("[data-vr-sidebar-header-brand]")).toBeNull();
    expect(screen.getByRole("button", { name: "Settings" })).toHaveTextContent("");
  });

  it("does not draw a sidebar divider through the rounded content corner", () => {
    const { container } = renderSidebar();
    const sidebar = container.querySelector("aside")!;
    expect(sidebar).not.toHaveClass("border-r");
    expect(sidebar.querySelector("[data-vr-sidebar-divider]")).toBeNull();
  });

  it.each(["1", "0"])("restores URL & clipboard actions with sidebar expanded=%s", (expanded) => {
    localStorage.setItem("vr.sidebar.pinned", expanded);
    const onOpenUrl = vi.fn();
    const onOpenClipboard = vi.fn();
    renderSidebar({ onOpenUrl, onOpenClipboard });
    fireEvent.click(
      screen.getByRole("button", { name: expanded === "1" ? "New" : "New document" }),
    );
    fireEvent.click(screen.getByText("Open URL…"));
    expect(onOpenUrl).toHaveBeenCalledOnce();
    expect(screen.queryByText("From clipboard")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: expanded === "1" ? "New" : "New document" }),
    );
    fireEvent.click(screen.getByText("From clipboard"));
    expect(onOpenClipboard).toHaveBeenCalledOnce();
    expect(screen.queryByText("Open URL…")).toBeNull();
  });

  it("offers the New menu with document formats and Open file", async () => {
    const onNew = vi.fn();
    const onOpenDialog = vi.fn();
    renderSidebar({ onNew, onOpenDialog });
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    fireEvent.click(await screen.findByText("New Markdown"));
    expect(onNew).toHaveBeenCalledWith("md");
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    fireEvent.click(await screen.findByText(/Open file/));
    expect(onOpenDialog).toHaveBeenCalled();
  });

  it("uses a default expanded width, persists resized width, and collapses when dragged to the edge", async () => {
    const { container } = renderSidebar();
    const setItem = vi.spyOn(
      Object.hasOwn(window.localStorage, "setItem") ? window.localStorage : Storage.prototype,
      "setItem",
    );

    const sidebar = container.querySelector("aside")!;
    const resizer = screen.getByRole("separator", { name: "Resize sidebar" });
    expect(sidebar).toHaveStyle({ width: "256px" });
    expect(resizer).toHaveAttribute("aria-valuemin", "224");
    expect(resizer).toHaveAttribute("aria-valuemax", "420");

    fireEvent.pointerDown(resizer, { pointerId: 4, clientX: 256 });
    fireEvent.pointerMove(window, { pointerId: 4, clientX: 340 });
    fireEvent.pointerUp(window, { pointerId: 4, clientX: 340 });

    await waitFor(() => expect(sidebar).toHaveStyle({ width: "340px" }));
    expect(localStorage.getItem("vr.sidebar.width")).toBe("340");
    expect(setItem).toHaveBeenCalledWith("vr.sidebar.width", "340");

    // Dragging to the collapse threshold collapses the sidebar to its rail.
    fireEvent.pointerDown(resizer, { pointerId: 5, clientX: 340 });
    fireEvent.pointerMove(window, { pointerId: 5, clientX: 24 });
    await waitFor(() => expect(container.querySelector('[data-vr-sidebar="rail"]')).not.toBeNull());
  });
});
