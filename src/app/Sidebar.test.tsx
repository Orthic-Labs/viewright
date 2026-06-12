// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "./Sidebar";
import type { LoadedDocument } from "../documents/types";

vi.mock("../state/bridge", () => ({
  revealInFileExplorer: vi.fn(async () => {}),
  setWindowCollapsed: vi.fn(async () => {}),
}));

afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

describe("Sidebar", () => {
  it("exposes Open URL from the plus menu", () => {
    render(
      <Sidebar
        openDocs={[]}
        activePath={null}
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onTogglePin={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "New / Open" }));
    expect(screen.getByText("Open URL…")).toBeInTheDocument();
  });

  it("aligns the collapsed New/Open popover with the plus button", () => {
    localStorage.setItem("rr.sidebar.pinned", "0");

    render(
      <Sidebar
        openDocs={[]}
        activePath={null}
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onTogglePin={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "New / Open" }));
    expect(screen.getByText("New text").parentElement).toHaveClass("top-11");
  });

  it("collapsed rail lists open documents and toggles open (no hover needed)", () => {
    localStorage.setItem("rr.sidebar.pinned", "0"); // start collapsed
    const onActivate = vi.fn();
    const docs = [
      { path: "/notes.md", displayName: "notes", format: "md", content: "" },
      { path: "/report.pdf", displayName: "report", format: "pdf", content: "" },
    ] as LoadedDocument[];
    render(
      <Sidebar
        openDocs={docs}
        activePath="/report.pdf"
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={onActivate}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onTogglePin={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    // Both open docs show as icon buttons in the collapsed rail, and clicking one activates it.
    expect(screen.getByRole("button", { name: "notes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "report" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "notes" }));
    expect(onActivate).toHaveBeenCalledWith("/notes.md");

    // No hover: the rail only expands via the explicit toggle.
    expect(screen.queryByText("Open")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open sidebar" }));
    expect(screen.getByText("Open")).toBeInTheDocument();
  });

  it("opens a document context menu with copy path actions", async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    const docs = [{ path: "D:\\Work\\notes.md", displayName: "notes", format: "md", content: "" }] as LoadedDocument[];

    render(
      <Sidebar
        openDocs={docs}
        activePath="D:\\Work\\notes.md"
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onTogglePin={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    fireEvent.contextMenu(screen.getByTitle("D:\\Work\\notes.md"));

    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy Path" }));

    expect(writeText).toHaveBeenCalledWith("D:\\Work\\notes.md");
  });

  it("keeps context menu hover text on the chrome foreground color", () => {
    const docs = [{ path: "D:\\Work\\notes.md", displayName: "notes", format: "md", content: "" }] as LoadedDocument[];

    render(
      <Sidebar
        openDocs={docs}
        activePath="D:\\Work\\notes.md"
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onTogglePin={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    fireEvent.contextMenu(screen.getByTitle("D:\\Work\\notes.md"));

    const copyPath = screen.getByRole("menuitem", { name: "Copy Path" });
    expect(copyPath).toHaveClass("hover:text-paper");
    expect(copyPath).not.toHaveClass("hover:text-copper-hi");
  });

  it("keeps collapsed rail settings hover text on the chrome foreground color", () => {
    localStorage.setItem("rr.sidebar.pinned", "0");

    render(
      <Sidebar
        openDocs={[]}
        activePath={null}
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onTogglePin={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    const settings = screen.getByRole("button", { name: "Settings" });
    expect(settings).toHaveClass("hover:text-paper");
    expect(settings).not.toHaveClass("hover:text-copper-hi");
  });

  it("emits a tab reorder when an open document is dropped on another tab", () => {
    const onReorderTabs = vi.fn();
    const docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
      { path: "/two.md", displayName: "two", format: "md", content: "" },
    ] as LoadedDocument[];

    render(
      <Sidebar
        openDocs={docs}
        activePath="/one.md"
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onCloseAll={vi.fn()}
        onTogglePin={vi.fn()}
        onReorderTabs={onReorderTabs}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    const one = screen.getByTitle("/one.md").closest("[draggable='true']")!;
    const two = screen.getByTitle("/two.md").closest("[draggable='true']")!;
    const data = new Map<string, string>();
    const dataTransfer = {
      types: ["application/x-viewright-tab"],
      effectAllowed: "",
      dropEffect: "",
      setData: vi.fn((key: string, value: string) => data.set(key, value)),
      getData: vi.fn((key: string) => data.get(key) ?? ""),
    };

    fireEvent.dragStart(one, { dataTransfer });
    fireEvent.dragOver(two, { dataTransfer });
    fireEvent.drop(two, { dataTransfer });

    expect(onReorderTabs).toHaveBeenCalledWith("/one.md", "/two.md");
  });

  it("accepts tab reorder drags when WebView exposes drag types as a DOMStringList", () => {
    const onReorderTabs = vi.fn();
    const docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
      { path: "/two.md", displayName: "two", format: "md", content: "" },
    ] as LoadedDocument[];

    render(
      <Sidebar
        openDocs={docs}
        activePath="/one.md"
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onCloseAll={vi.fn()}
        onTogglePin={vi.fn()}
        onReorderTabs={onReorderTabs}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    const one = screen.getByTitle("/one.md").closest("[draggable='true']")!;
    const two = screen.getByTitle("/two.md").closest("[draggable='true']")!;
    const data = new Map<string, string>();
    const dataTransfer = {
      types: {
        contains: (key: string) => key === "application/x-viewright-tab",
      },
      effectAllowed: "",
      dropEffect: "",
      setData: vi.fn((key: string, value: string) => data.set(key, value)),
      getData: vi.fn((key: string) => data.get(key) ?? ""),
    };

    fireEvent.dragStart(one, { dataTransfer });

    expect(() => fireEvent.dragOver(two, { dataTransfer })).not.toThrow();
    fireEvent.drop(two, { dataTransfer });

    expect(onReorderTabs).toHaveBeenCalledWith("/one.md", "/two.md");
  });

  it("keeps tab reorder drag-over events out of parent file-drop handlers", () => {
    const onReorderTabs = vi.fn();
    const onParentDragOver = vi.fn();
    const docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
      { path: "/two.md", displayName: "two", format: "md", content: "" },
    ] as LoadedDocument[];

    render(
      <div onDragOver={onParentDragOver}>
        <Sidebar
          openDocs={docs}
          activePath="/one.md"
          pinnedPaths={new Set()}
          recents={[]}
          onActivate={vi.fn()}
          onOpenRecent={vi.fn()}
          onClose={vi.fn()}
          onCloseAll={vi.fn()}
          onTogglePin={vi.fn()}
          onReorderTabs={onReorderTabs}
          onOpenDialog={vi.fn()}
          onOpenUrl={vi.fn()}
          onNew={vi.fn()}
          onOpenSettings={vi.fn()}
          titleFor={(doc) => doc.displayName}
        />
      </div>,
    );

    const one = screen.getByTitle("/one.md").closest("[draggable='true']")!;
    const two = screen.getByTitle("/two.md").closest("[draggable='true']")!;
    const data = new Map<string, string>();
    const dataTransfer = {
      types: ["application/x-viewright-tab"],
      effectAllowed: "",
      dropEffect: "",
      setData: vi.fn((key: string, value: string) => data.set(key, value)),
      getData: vi.fn((key: string) => data.get(key) ?? ""),
    };

    fireEvent.dragStart(one, { dataTransfer });
    fireEvent.dragOver(two, { dataTransfer });
    fireEvent.drop(two, { dataTransfer });

    expect(onParentDragOver).not.toHaveBeenCalled();
    expect(onReorderTabs).toHaveBeenCalledWith("/one.md", "/two.md");
  });

  it("reorders tabs with pointer drag gestures when native HTML drag does not fire", () => {
    const onReorderTabs = vi.fn();
    const docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
      { path: "/two.md", displayName: "two", format: "md", content: "" },
    ] as LoadedDocument[];

    render(
      <Sidebar
        openDocs={docs}
        activePath="/one.md"
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onCloseAll={vi.fn()}
        onTogglePin={vi.fn()}
        onReorderTabs={onReorderTabs}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    const one = screen.getByTitle("/one.md").closest("[data-vr-tab-path]")!;
    const two = screen.getByTitle("/two.md").closest("[data-vr-tab-path]")!;
    const originalElementFromPoint = document.elementFromPoint;
    document.elementFromPoint = vi.fn(() => two);

    fireEvent.pointerDown(one, { button: 0, clientX: 12, clientY: 12 });
    fireEvent.pointerMove(window, { clientX: 12, clientY: 40 });
    fireEvent.pointerUp(window, { clientX: 12, clientY: 40 });

    document.elementFromPoint = originalElementFromPoint;
    expect(onReorderTabs).toHaveBeenCalledWith("/one.md", "/two.md");
  });
});
