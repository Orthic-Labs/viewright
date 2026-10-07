// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "./Sidebar";
import type { PinEntry } from "../state/library";
import type { ComponentProps } from "react";

// Shell, search and explorer behaviour is covered end to end in scripts/qa-chrome-e2e.mjs. The
// cases below remain only because browser QA cannot seed pinned entries, more than five recents or
// recents whose opaque token differs from their display path (see the L4-chrome ledger).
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
  it("renders the Pinned, Recent and Locations sections (Pinned only while populated)", async () => {
    renderSidebar({
      pinnedEntries: [{ path: "/docs/a.md", displayName: "a.md", format: "md", kind: "file" }],
      pinnedPaths: new Set(["/docs/a.md"]),
    });
    expect(await screen.findByRole("button", { name: /^Pinned/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Recent/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Locations/ })).toBeInTheDocument();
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

  it("renders pinned entries in the Pinned section", async () => {
    const pinnedEntries: PinEntry[] = [
      { path: "/docs/Projects", displayName: "Projects", format: "dir", kind: "dir" },
      { path: "/docs/a.md", displayName: "a.md", format: "md", kind: "file" },
    ];
    renderSidebar({ pinnedEntries, pinnedPaths: new Set(pinnedEntries.map((p) => p.path)) });
    expect(await screen.findByText("Projects")).toBeInTheDocument();
    expect(screen.getByText("a.md")).toBeInTheDocument();
  });
});
