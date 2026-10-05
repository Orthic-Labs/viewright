// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("shows + beside Show sidebar only while the sidebar is collapsed (its New button covers it otherwise)", () => {
    const onNewDocument = vi.fn();
    const { rerender } = render(<TabStrip {...props({ onNewDocument })} />);
    expect(screen.queryByRole("button", { name: "New document" })).toBeNull();

    rerender(<TabStrip {...props({ onNewDocument, sidebarCollapsed: true })} />);
    const plus = screen.getByRole("button", { name: "New document" });
    fireEvent.click(plus);
    expect(onNewDocument).toHaveBeenCalledTimes(1);
    // Grouped with the sidebar control at the strip's start, not after the tabs.
    expect(plus.previousElementSibling).toBe(screen.getByRole("button", { name: "Show sidebar" }));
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

  it("still renders (and keeps the overview and +) with zero open docs", () => {
    render(<TabStrip {...props({ docs: [], activePath: null, sidebarCollapsed: true })} />);
    expect(screen.getByRole("tablist")).toBeInTheDocument();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "New document" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show all tabs" })).toBeInTheDocument();
  });

  it("shows the sidebar button only while the sidebar is collapsed", () => {
    const onToggleSidebar = vi.fn();
    const { rerender } = render(
      <TabStrip {...props({ sidebarCollapsed: true, onToggleSidebar })} />,
    );
    const btn = screen.getByRole("button", { name: "Show sidebar" });
    fireEvent.click(btn);
    expect(onToggleSidebar).toHaveBeenCalledTimes(1);

    rerender(<TabStrip {...props({ sidebarCollapsed: false, onToggleSidebar })} />);
    expect(screen.queryByRole("button", { name: "Show sidebar" })).toBeNull();
  });

  it("renders the overview popover with a focused search field when overviewOpen", () => {
    render(<TabStrip {...props({ overviewOpen: true })} />);
    const input = screen.getByLabelText("Search open tabs");
    expect(input).toBeInTheDocument();
    expect(document.activeElement).toBe(input);
    // All 3 docs listed, footer shows the count, no bulk Close without a filter.
    expect(screen.getByRole("button", { name: "a.md" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "b.txt" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "c.pdf" })).toBeInTheDocument();
    expect(screen.getByText("3 of 3 tabs")).toBeInTheDocument();
    // Bulk Close only appears under a filter/search — per-tab "Close <name>" × buttons
    // don't start with a digit, so /^Close \d/ targets the footer action only.
    expect(screen.queryByRole("button", { name: /^Close \d/ })).toBeNull();
  });

  it("overview shows type chips with counts and hides zero-count groups", () => {
    render(<TabStrip {...props({ overviewOpen: true })} />);
    expect(screen.getByRole("button", { name: "All 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Markdown 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Text 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PDF 1" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Word/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Images/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^HTML/ })).toBeNull();
  });

  it("overview search narrows the list by filename (case-insensitive)", () => {
    render(<TabStrip {...props({ overviewOpen: true })} />);
    fireEvent.change(screen.getByLabelText("Search open tabs"), {
      target: { value: "C.PDF" },
    });
    expect(screen.getByRole("button", { name: "c.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "a.md" })).toBeNull();
    expect(screen.getByText("1 of 3 tabs")).toBeInTheDocument();
  });

  it("overview type chip narrows within its format group", () => {
    render(<TabStrip {...props({ overviewOpen: true })} />);
    fireEvent.click(screen.getByRole("button", { name: "PDF 1" }));
    expect(screen.getByRole("button", { name: "c.pdf" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "a.md" })).toBeNull();
    expect(screen.queryByRole("button", { name: "b.txt" })).toBeNull();
    expect(screen.getByText("1 of 3 tabs")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close 1 PDF" })).toBeInTheDocument();
  });

  it("Enter in the overview search field activates the first match and closes", () => {
    const onActivate = vi.fn();
    const onOverviewOpenChange = vi.fn();
    render(<TabStrip {...props({ overviewOpen: true, onActivate, onOverviewOpenChange })} />);
    fireEvent.change(screen.getByLabelText("Search open tabs"), {
      target: { value: "b" },
    });
    fireEvent.keyDown(screen.getByLabelText("Search open tabs"), { key: "Enter" });
    expect(onActivate).toHaveBeenCalledWith("/docs/b.txt");
    expect(onOverviewOpenChange).toHaveBeenCalledWith(false);
  });

  it("overview bulk Close sends the filtered paths to onClosePaths", () => {
    const onClosePaths = vi.fn();
    render(<TabStrip {...props({ overviewOpen: true, onClosePaths })} />);
    fireEvent.change(screen.getByLabelText("Search open tabs"), {
      target: { value: ".pdf" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Close 1 tab" }));
    expect(onClosePaths).toHaveBeenCalledWith(["/docs/c.pdf"]);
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

  it("overview row click activates and closes", () => {
    const onActivate = vi.fn();
    const onOverviewOpenChange = vi.fn();
    render(<TabStrip {...props({ overviewOpen: true, onActivate, onOverviewOpenChange })} />);
    fireEvent.click(screen.getByRole("button", { name: "a.md" }));
    expect(onActivate).toHaveBeenCalledWith("/docs/a.md");
    expect(onOverviewOpenChange).toHaveBeenCalledWith(false);
  });

  it("overview Escape closes via the shared popover dismiss", async () => {
    const onOverviewOpenChange = vi.fn();
    render(<TabStrip {...props({ overviewOpen: true, onOverviewOpenChange })} />);
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(onOverviewOpenChange).toHaveBeenCalledWith(false));
  });
});
