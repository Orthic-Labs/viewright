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

  it("does not expose tab rows as native draggable elements", () => {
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
        onReorderTabs={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    expect(screen.getByTitle("/one.md").closest("[draggable='true']")).toBeNull();
    expect(screen.getByTitle("/two.md").closest("[draggable='true']")).toBeNull();
  });

  it("keeps tab pointer drags out of parent file-drop handlers", () => {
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

    const one = screen.getByTitle("/one.md").closest("[data-vr-tab-path]")!;
    const two = screen.getByTitle("/two.md").closest("[data-vr-tab-path]")!;
    one.setPointerCapture = vi.fn();
    one.releasePointerCapture = vi.fn();
    const originalElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => [two]);

    fireEvent.pointerDown(one, { button: 0, clientX: 12, clientY: 12, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 12, clientY: 40, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 12, clientY: 40, pointerId: 1 });

    document.elementsFromPoint = originalElementsFromPoint;
    expect(onParentDragOver).not.toHaveBeenCalled();
    expect(onReorderTabs).toHaveBeenCalledWith("/one.md", "/two.md", "after");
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
    one.setPointerCapture = vi.fn();
    one.releasePointerCapture = vi.fn();
    const originalElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => [two]);

    fireEvent.pointerDown(one, { button: 0, clientX: 12, clientY: 12, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 12, clientY: 40, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 12, clientY: 40, pointerId: 1 });

    document.elementsFromPoint = originalElementsFromPoint;
    expect(onReorderTabs).toHaveBeenCalledWith("/one.md", "/two.md", "after");
  });

  it("shows a drag source and drop target while pointer-reordering tabs", () => {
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
        onReorderTabs={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    const one = screen.getByTitle("/one.md").closest("[data-vr-tab-path]")!;
    const two = screen.getByTitle("/two.md").closest("[data-vr-tab-path]")!;
    one.setPointerCapture = vi.fn();
    one.releasePointerCapture = vi.fn();
    const originalElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => [two]);

    fireEvent.pointerDown(one, { button: 0, clientX: 12, clientY: 12, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 12, clientY: 40, pointerId: 1 });

    expect(one).toHaveAttribute("data-vr-tab-dragging", "true");
    expect(two).toHaveAttribute("data-vr-tab-drop-target", "true");
    expect(two).toHaveAttribute("data-vr-tab-drop-position", "after");

    fireEvent.pointerUp(window, { clientX: 12, clientY: 40, pointerId: 1 });

    document.elementsFromPoint = originalElementsFromPoint;
    expect(one).not.toHaveAttribute("data-vr-tab-dragging");
    expect(two).not.toHaveAttribute("data-vr-tab-drop-target");
    expect(two).not.toHaveAttribute("data-vr-tab-drop-position");
  });

  it("reorders when dragging from the child title button", () => {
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

    const oneButton = screen.getByTitle("/one.md");
    const oneRow = oneButton.closest("[data-vr-tab-path]")!;
    const twoRow = screen.getByTitle("/two.md").closest("[data-vr-tab-path]")!;
    oneRow.setPointerCapture = vi.fn();
    oneRow.releasePointerCapture = vi.fn();
    const originalElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => [twoRow]);

    fireEvent.pointerDown(oneButton, { button: 0, clientX: 20, clientY: 20, pointerId: 7 });
    fireEvent.pointerMove(window, { clientX: 20, clientY: 54, pointerId: 7 });
    fireEvent.pointerUp(window, { clientX: 20, clientY: 54, pointerId: 7 });

    document.elementsFromPoint = originalElementsFromPoint;
    expect(onReorderTabs).toHaveBeenCalledWith("/one.md", "/two.md", "after");
  });

  it("ignores pointer reorders across pinned and unpinned groups", () => {
    const onReorderTabs = vi.fn();
    const docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
      { path: "/two.md", displayName: "two", format: "md", content: "" },
    ] as LoadedDocument[];

    render(
      <Sidebar
        openDocs={docs}
        activePath="/one.md"
        pinnedPaths={new Set(["/two.md"])}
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
    one.setPointerCapture = vi.fn();
    one.releasePointerCapture = vi.fn();
    const originalElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => [two]);

    fireEvent.pointerDown(one, { button: 0, clientX: 12, clientY: 12, pointerId: 2 });
    fireEvent.pointerMove(window, { clientX: 12, clientY: 40, pointerId: 2 });
    fireEvent.pointerUp(window, { clientX: 12, clientY: 40, pointerId: 2 });

    document.elementsFromPoint = originalElementsFromPoint;
    expect(onReorderTabs).not.toHaveBeenCalled();
  });

  it("reorders collapsed rail tabs with pointer drag gestures", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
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

    const one = screen.getByTitle("one").closest("[data-vr-tab-path]")!;
    const two = screen.getByTitle("two").closest("[data-vr-tab-path]")!;
    one.setPointerCapture = vi.fn();
    one.releasePointerCapture = vi.fn();
    const originalElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => [two]);

    fireEvent.pointerDown(one, { button: 0, clientX: 12, clientY: 64, pointerId: 3 });
    fireEvent.pointerMove(window, { clientX: 12, clientY: 104, pointerId: 3 });
    fireEvent.pointerUp(window, { clientX: 12, clientY: 104, pointerId: 3 });

    document.elementsFromPoint = originalElementsFromPoint;
    expect(onReorderTabs).toHaveBeenCalledWith("/one.md", "/two.md", "after");
  });

  it("does not start tab reorders from row action buttons", () => {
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

    const pin = screen.getByLabelText("Pin one");
    const two = screen.getByTitle("/two.md").closest("[data-vr-tab-path]")!;
    const originalElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => [two]);

    fireEvent.pointerDown(pin, { button: 0, clientX: 12, clientY: 12, pointerId: 4 });
    fireEvent.pointerMove(window, { clientX: 12, clientY: 60, pointerId: 4 });
    fireEvent.pointerUp(window, { clientX: 12, clientY: 60, pointerId: 4 });

    document.elementsFromPoint = originalElementsFromPoint;
    expect(onReorderTabs).not.toHaveBeenCalled();
  });

  it("suppresses the activation click that follows a completed drag", () => {
    vi.useFakeTimers();
    const onActivate = vi.fn();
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
        onActivate={onActivate}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onCloseAll={vi.fn()}
        onTogglePin={vi.fn()}
        onReorderTabs={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    const oneButton = screen.getByTitle("/one.md");
    const one = oneButton.closest("[data-vr-tab-path]")!;
    const two = screen.getByTitle("/two.md").closest("[data-vr-tab-path]")!;
    one.setPointerCapture = vi.fn();
    one.releasePointerCapture = vi.fn();
    const originalElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => [two]);

    fireEvent.pointerDown(one, { button: 0, clientX: 12, clientY: 12, pointerId: 5 });
    fireEvent.pointerMove(window, { clientX: 12, clientY: 54, pointerId: 5 });
    fireEvent.pointerUp(window, { clientX: 12, clientY: 54, pointerId: 5 });
    fireEvent.click(oneButton);

    document.elementsFromPoint = originalElementsFromPoint;
    expect(onActivate).not.toHaveBeenCalled();
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("activates expanded tabs when the click lands on the captured row", () => {
    const onActivate = vi.fn();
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
        onActivate={onActivate}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onCloseAll={vi.fn()}
        onTogglePin={vi.fn()}
        onReorderTabs={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    fireEvent.click(screen.getByTitle("/two.md").closest("[data-vr-tab-path]")!);

    expect(onActivate).toHaveBeenCalledWith("/two.md");
  });

  it("does not activate the row when clicking expanded tab action buttons", () => {
    const onActivate = vi.fn();
    const onTogglePin = vi.fn();
    const docs = [{ path: "/one.md", displayName: "one", format: "md", content: "" }] as LoadedDocument[];

    render(
      <Sidebar
        openDocs={docs}
        activePath="/one.md"
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={onActivate}
        onOpenRecent={vi.fn()}
        onClose={vi.fn()}
        onCloseAll={vi.fn()}
        onTogglePin={onTogglePin}
        onReorderTabs={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    fireEvent.click(screen.getByLabelText("Pin one"));

    expect(onTogglePin).toHaveBeenCalledWith("/one.md");
    expect(onActivate).not.toHaveBeenCalled();
  });
});
