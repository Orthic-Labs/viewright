// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../../documents/types";
import { TabStrip, type TabStripProps } from "./TabStrip";

vi.mock("../../state/tauriBridge", () => ({
  inTauri: () => true,
  revealInFileExplorer: vi.fn(async () => {}),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function doc(path: string, format: LoadedDocument["format"] = "md"): LoadedDocument {
  return { path, displayName: path.split("/").pop() ?? path, format, content: "" };
}

const docs = [doc("/docs/a.md"), doc("/docs/b.txt", "txt"), doc("/docs/c.pdf", "pdf")];

function props(overrides: Partial<TabStripProps> = {}): TabStripProps {
  return {
    docs,
    activePath: "/docs/b.txt",
    sidebarCollapsed: false,
    onToggleSidebar: vi.fn(),
    onActivate: vi.fn(),
    onRequestClose: vi.fn(),
    onCloseAll: vi.fn(),
    onCloseOthers: vi.fn(),
    onCloseRight: vi.fn(),
    onClosePaths: vi.fn(),
    onReorderTabs: vi.fn(),
    onNewDocument: vi.fn(),
    onTogglePin: vi.fn(),
    pinnedPaths: new Set(),
    openLocalPaths: docs.map((d) => d.path),
    titleFor: (d) => d.displayName,
    isDirty: () => false,
    dirtyPaths: new Set(),
    subscribeDirty: () => () => {},
    subscribeEdits: () => () => {},
    getEditSnapshot: () => undefined,
    computeTitle: (d) => d.displayName,
    overviewOpen: false,
    onOverviewOpenChange: vi.fn(),
    ...overrides,
  };
}

// Overview focus/filter/activation/bulk-close coverage lives in scripts/qa-tab-overview.mjs.
// Retain isolated strip keyboard contracts & dirty-close warning until E2E covers those outcomes.
describe("TabStrip", () => {
  it("renders a tablist with one tab per doc and the selected tab flagged", () => {
    render(<TabStrip {...props()} />);

    const list = screen.getByRole("tablist", { name: "Open documents" });
    expect(list).toBeInTheDocument();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    expect(tabs[0]).toHaveAttribute("aria-selected", "false");
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    expect(tabs[2]).toHaveAttribute("aria-selected", "false");
    expect(tabs[1]).toHaveAttribute("aria-controls", "vr-doc-pane");
    expect(tabs[0]).toHaveAttribute("id", "vr-tab-0");
    expect(tabs[2]).toHaveAttribute("id", "vr-tab-2");
  });

  it("activates a tab on click", () => {
    const onActivate = vi.fn();
    render(<TabStrip {...props({ onActivate })} />);

    fireEvent.click(screen.getAllByRole("tab")[2]);
    expect(onActivate).toHaveBeenCalledWith("/docs/c.pdf");
  });

  it("closes a tab on middle-click without activating it", () => {
    const onRequestClose = vi.fn();
    const onActivate = vi.fn();
    render(<TabStrip {...props({ onRequestClose, onActivate })} />);

    fireEvent(
      screen.getAllByRole("tab")[0],
      new MouseEvent("auxclick", { bubbles: true, button: 1 }),
    );
    expect(onRequestClose).toHaveBeenCalledWith("/docs/a.md");
    expect(onActivate).not.toHaveBeenCalled();
  });

  it("closes via the tab's × button through the same close flow", () => {
    const onRequestClose = vi.fn();
    render(<TabStrip {...props({ onRequestClose })} />);

    fireEvent.click(screen.getByRole("button", { name: "Close b.txt" }));
    expect(onRequestClose).toHaveBeenCalledWith("/docs/b.txt");
  });

  it("keeps sidebar actions out of the strip (the sidebar and its rail own Show sidebar and New)", () => {
    render(<TabStrip {...props({ sidebarCollapsed: true })} />);
    expect(screen.queryByRole("button", { name: "New document" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Show sidebar" })).toBeNull();
  });

  it("puts the tab overview before the tabs", () => {
    render(<TabStrip {...props()} />);
    const overview = screen.getByRole("button", { name: "Show all tabs" });
    const tablist = screen.getByRole("tablist");
    expect(
      overview.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("roves tabindex on the selected tab", () => {
    render(<TabStrip {...props()} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs[0].tabIndex).toBe(-1);
    expect(tabs[1].tabIndex).toBe(0);
    expect(tabs[2].tabIndex).toBe(-1);
  });

  it("ArrowRight/ArrowLeft move focus and activate (wrapping)", () => {
    const onActivate = vi.fn();
    render(<TabStrip {...props({ onActivate })} />);
    const tabs = screen.getAllByRole("tab");

    tabs[1].focus();
    fireEvent.keyDown(tabs[1], { key: "ArrowRight" });
    expect(onActivate).toHaveBeenLastCalledWith("/docs/c.pdf");
    expect(document.activeElement).toBe(tabs[2]);

    fireEvent.keyDown(tabs[2], { key: "ArrowRight" }); // wraps to first
    expect(onActivate).toHaveBeenLastCalledWith("/docs/a.md");
    expect(document.activeElement).toBe(tabs[0]);

    fireEvent.keyDown(tabs[0], { key: "ArrowLeft" }); // wraps backwards to last
    expect(onActivate).toHaveBeenLastCalledWith("/docs/c.pdf");
    expect(document.activeElement).toBe(tabs[2]);
  });

  it("Home/End jump to the ends of the strip", () => {
    const onActivate = vi.fn();
    render(<TabStrip {...props({ onActivate })} />);
    const tabs = screen.getAllByRole("tab");

    tabs[1].focus();
    fireEvent.keyDown(tabs[1], { key: "End" });
    expect(onActivate).toHaveBeenLastCalledWith("/docs/c.pdf");
    fireEvent.keyDown(tabs[2], { key: "Home" });
    expect(onActivate).toHaveBeenLastCalledWith("/docs/a.md");
  });

  it("still renders (and keeps the overview) with zero open docs", () => {
    render(<TabStrip {...props({ docs: [], activePath: null, sidebarCollapsed: true })} />);
    expect(screen.getByRole("tablist")).toBeInTheDocument();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Show all tabs" })).toBeInTheDocument();
  });

  it("overview close label appends the unsaved hint when matches are dirty", () => {
    render(
      <TabStrip
        {...props({
          overviewOpen: true,
          dirtyPaths: new Set(["/docs/c.pdf"]),
        })}
      />,
    );
    fireEvent.change(screen.getByLabelText("Search open tabs"), {
      target: { value: "c.pdf" },
    });
    expect(
      screen.getByRole("button", { name: "Close 1 tab · 1 unsaved, will ask" }),
    ).toBeInTheDocument();
  });
});
