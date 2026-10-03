// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "./Sidebar";
import type { LoadedDocument } from "../documents/types";

const { logEventMock } = vi.hoisted(() => ({
  logEventMock: vi.fn(),
}));

vi.mock("../state/tauriBridge", () => ({
  revealInFileExplorer: vi.fn(async () => {}),
  setWindowCollapsed: vi.fn(async () => {}),
}));

vi.mock("../state/diagnostics", () => ({
  logEvent: (...args: unknown[]) => logEventMock(...args),
}));

afterEach(() => cleanup());
beforeEach(() => {
  localStorage.clear();
  logEventMock.mockReset();
});

function rect({
  left,
  top,
  width,
  height,
}: {
  left: number;
  top: number;
  width: number;
  height: number;
}): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => "",
  } as DOMRect;
}

type SidebarProps = ComponentProps<typeof Sidebar>;

const oneDoc = { path: "/one.md", displayName: "one", format: "md", content: "" } as LoadedDocument;
const twoDoc = { path: "/two.md", displayName: "two", format: "md", content: "" } as LoadedDocument;

function StatefulFuseSidebar() {
  const [activePath, setActivePath] = useState(oneDoc.path);
  return (
    <Sidebar
      openDocs={[oneDoc, twoDoc]}
      activePath={activePath}
      pinnedPaths={new Set()}
      recents={[]}
      onActivate={setActivePath}
      onOpenRecent={vi.fn()}
      onClose={vi.fn()}
      onTogglePin={vi.fn()}
      onOpenDialog={vi.fn()}
      onOpenUrl={vi.fn()}
      onNew={vi.fn()}
      onOpenSettings={vi.fn()}
      titleFor={(doc) => doc.displayName}
    />
  );
}

function fuseCurves(path: string) {
  return document.querySelectorAll(`[data-vr-tab-path="${path}"] [data-vr-tab-fuse-curve]`);
}

function renderSidebar(overrides: Partial<SidebarProps> = {}) {
  return render(
    <Sidebar
      openDocs={overrides.openDocs ?? []}
      activePath={overrides.activePath ?? null}
      pinnedPaths={overrides.pinnedPaths ?? new Set()}
      recents={overrides.recents ?? []}
      onActivate={overrides.onActivate ?? vi.fn()}
      onOpenRecent={overrides.onOpenRecent ?? vi.fn()}
      onClearRecents={overrides.onClearRecents ?? vi.fn()}
      onClose={overrides.onClose ?? vi.fn()}
      onCloseAll={overrides.onCloseAll}
      onTogglePin={overrides.onTogglePin ?? vi.fn()}
      onReorderTabs={overrides.onReorderTabs}
      onOpenDialog={overrides.onOpenDialog ?? vi.fn()}
      onOpenUrl={overrides.onOpenUrl ?? vi.fn()}
      onNew={overrides.onNew ?? vi.fn()}
      onOpenSettings={overrides.onOpenSettings ?? vi.fn()}
      onSearchAll={overrides.onSearchAll}
      titleFor={overrides.titleFor ?? ((doc) => doc.displayName)}
      dirtyPaths={overrides.dirtyPaths}
      isDirty={overrides.isDirty}
      subscribeDirty={overrides.subscribeDirty}
    />,
  );
}

describe("Sidebar", () => {
  it("offers to clear recent files and closes the menu after clearing", async () => {
    const onClearRecents = vi.fn();
    renderSidebar({
      recents: [{ token: "recent-token", displayName: "notes.md", format: "md" }],
      onClearRecents,
    });

    fireEvent.click(screen.getByRole("button", { name: "Recent documents" }));
    expect(screen.getByTitle("notes.md")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Clear recent files" }));

    expect(onClearRecents).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(screen.queryByRole("menuitem", { name: "Clear recent files" })).toBeNull(),
    );
  });

  it("exposes Open URL from the plus menu", () => {
    const onNew = vi.fn();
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
        onNew={onNew}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "New or open document" }));
    fireEvent.click(screen.getByText("New Markdown"));
    expect(onNew).toHaveBeenCalledWith("md");

    fireEvent.click(screen.getByRole("button", { name: "New or open document" }));
    fireEvent.click(screen.getByText("New DOCX"));
    expect(onNew).toHaveBeenCalledWith("docx");

    fireEvent.click(screen.getByRole("button", { name: "New or open document" }));
    expect(screen.getByText("Open URL…")).toBeInTheDocument();
  });

  it("aligns the collapsed New/Open popover with the plus button", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");

    renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "New or open document" }));
    expect(screen.getByText("New text").parentElement).toHaveClass("top-11");
  });

  it("collapsed rail lists open documents and toggles open (no hover needed)", () => {
    localStorage.setItem("vr.sidebar.pinned", "0"); // start collapsed
    const onActivate = vi.fn();
    const docs = [
      { path: "/notes.md", displayName: "notes", format: "md", content: "" },
      { path: "/report.pdf", displayName: "report", format: "pdf", content: "" },
    ] as LoadedDocument[];
    renderSidebar({ openDocs: docs, activePath: "/report.pdf", onActivate });

    // Both open docs show as icon buttons in the collapsed rail, and clicking one activates it.
    expect(screen.getByRole("button", { name: "notes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "report" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "notes" }));
    expect(onActivate).toHaveBeenCalledWith("/notes.md");

    // No hover: the rail only expands via the explicit toggle.
    expect(screen.queryByText("Open")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show sidebar" }));
    expect(screen.getByText("Documents")).toBeInTheDocument();
  });

  it("opens a document context menu with copy path actions", async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    const docs = [
      { path: "D:\\Work\\notes.md", displayName: "notes", format: "md", content: "" },
    ] as LoadedDocument[];

    renderSidebar({ openDocs: docs, activePath: "D:\\Work\\notes.md" });

    fireEvent.contextMenu(screen.getByTitle("D:\\Work\\notes.md"));

    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy Path" }));

    expect(writeText).toHaveBeenCalledWith("D:\\Work\\notes.md");
  });

  it("keeps context menu hover text on the chrome foreground color", () => {
    const docs = [
      { path: "D:\\Work\\notes.md", displayName: "notes", format: "md", content: "" },
    ] as LoadedDocument[];

    renderSidebar({ openDocs: docs, activePath: "D:\\Work\\notes.md" });

    fireEvent.contextMenu(screen.getByTitle("D:\\Work\\notes.md"));

    const copyPath = screen.getByRole("menuitem", { name: "Copy Path" });
    expect(copyPath).toHaveClass("hover:text-paper");
    expect(copyPath).not.toHaveClass("hover:text-copper-hi");
  });

  it("bounds the document context menu to a compact small viewport", () => {
    Object.defineProperty(window, "innerWidth", { value: 200, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 160, configurable: true });
    const docs = [
      { path: "D:\\Work\\notes.md", displayName: "notes", format: "md", content: "" },
    ] as LoadedDocument[];

    renderSidebar({ openDocs: docs, activePath: "D:\\Work\\notes.md" });
    fireEvent.contextMenu(screen.getByTitle("D:\\Work\\notes.md"), {
      clientX: 196,
      clientY: 156,
    });

    const menu = screen.getByRole("menu");
    expect(menu).toHaveStyle({ left: "8px", top: "8px", maxWidth: "184px", maxHeight: "144px" });
    expect(menu).toHaveClass("overflow-y-auto");
    expect(screen.getByRole("menuitem", { name: "Copy Path" })).toHaveClass("text-xs");
  });

  it("keeps collapsed rail settings hover text on the chrome foreground color", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");

    renderSidebar();

    const settings = screen.getByRole("button", { name: "Settings" });
    expect(settings).toHaveClass("hover:text-paper");
    expect(settings).not.toHaveClass("hover:text-copper-hi");
  });

  it("moves the ViewRight wordmark to the expanded sidebar footer and keeps settings icon-only", () => {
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

    const sidebar = screen.getByRole("complementary");
    const wordmark = sidebar.querySelector("[data-vr-sidebar-footer-brand]")!;
    expect(wordmark.closest("[data-vr-sidebar-footer-brand]")).toBeTruthy();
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

  it("aligns the collapsed sidebar toggle with the titlebar menu row", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    renderSidebar();

    const toggle = screen.getByRole("button", { name: "Show sidebar" });
    expect(toggle).toHaveAttribute("data-vr-shell-control", "sidebar-toggle");
    expect(toggle).toHaveClass("mt-0.5");
  });

  it("keeps expanded document actions beside the Documents label while the collapse button stays in the titlebar row", () => {
    const { container } = renderSidebar();

    const titlebar = container.querySelector("[data-vr-sidebar-titlebar]")!;
    const documentsHeader = container.querySelector("[data-vr-sidebar-documents-header]")!;
    expect(titlebar).toHaveClass("h-[52px]"); // matches the 52px redesigned toolbar
    expect(titlebar).toContainElement(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(titlebar).not.toContainElement(
      screen.getByRole("button", { name: "New or open document" }),
    );
    expect(titlebar).not.toContainElement(screen.getByRole("button", { name: "Recent documents" }));
    expect(documentsHeader).toHaveTextContent("Documents");
    expect(documentsHeader).toContainElement(
      screen.getByRole("button", { name: "New or open document" }),
    );
    expect(documentsHeader).toContainElement(
      screen.getByRole("button", { name: "Recent documents" }),
    );
  });

  it("offers content search across open documents separately from the filename filter", () => {
    const onSearchAll = vi.fn();
    renderSidebar({
      openDocs: [oneDoc, twoDoc],
      activePath: oneDoc.path,
      onSearchAll,
    });

    fireEvent.click(screen.getByRole("button", { name: "Search contents of open documents" }));

    expect(onSearchAll).toHaveBeenCalledTimes(1);
  });

  it("keeps cross-document search out of collapsed rail", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    renderSidebar({
      openDocs: [oneDoc, twoDoc],
      activePath: oneDoc.path,
      onSearchAll: vi.fn(),
    });

    expect(
      screen.queryByRole("button", { name: "Search contents of open documents" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show sidebar" })).toBeInTheDocument();
  });

  it("uses native titles without duplicate custom tooltips on header buttons", () => {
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

    for (const name of ["Collapse sidebar", "New or open document", "Recent documents"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveAttribute("aria-label", name);
      expect(button).toHaveAttribute("title", name);
      expect(button).not.toHaveAttribute("data-vr-tooltip");
    }
    for (const name of ["Settings", "Appearance"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("data-vr-tooltip", name);
    }
  });

  it("clears the open-document filename filter", () => {
    const docs = Array.from({ length: 5 }, (_, index) => ({
      path: `/${index}.md`,
      displayName: `Document ${index}`,
      format: "md",
      content: "",
    })) as LoadedDocument[];
    renderSidebar({ openDocs: docs, activePath: docs[0].path });

    const filter = screen.getByRole("textbox", { name: "Filter open documents" });
    fireEvent.change(filter, { target: { value: "Document 4" } });
    expect(screen.getByText("Document 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear document filter" }));
    expect(filter).toHaveValue("");
    expect(screen.getByText("Document 0")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear document filter" })).toBeNull();
  });

  it("clips horizontal overflow in the expanded document list", () => {
    const docs = [
      {
        path: "/a-very-wide-file-name-that-should-truncate-not-scroll-horizontally.md",
        displayName: "a-very-wide-file-name-that-should-truncate-not-scroll-horizontally",
        format: "md",
        content: "",
      },
    ] as LoadedDocument[];

    const { container } = renderSidebar({ openDocs: docs, activePath: docs[0].path });

    expect(container.querySelector("[data-vr-sidebar-documents-list]")).toHaveClass(
      "overflow-x-hidden",
      "overflow-y-auto",
      "[direction:rtl]",
      "[&>*]:[direction:ltr]",
    );
    expect(container.querySelector("[data-vr-sidebar-documents-list]")).not.toHaveClass(
      "overflow-auto",
    );
  });

  it("keeps expanded search chrome outside the scrolling tab list", () => {
    const docs = Array.from({ length: 6 }, (_, index) => ({
      path: `/${index}.md`,
      displayName: `Document ${index}`,
      format: "md",
      content: "",
    })) as LoadedDocument[];
    const { container } = renderSidebar({ openDocs: docs, activePath: docs[0].path });

    const shell = container.querySelector("[data-vr-sidebar-documents-shell]")!;
    const list = container.querySelector("[data-vr-sidebar-documents-list]")!;
    const filter = screen.getByRole("textbox", { name: "Filter open documents" });
    expect(shell).toHaveClass("overflow-hidden", "flex-col");
    expect(shell).toContainElement(filter);
    expect(list).not.toContainElement(filter);
    expect(list).toHaveClass("overflow-y-auto");
  });

  it("uses a default expanded width, persists resized width, and collapses when dragged to the rail", () => {
    const { container } = renderSidebar();
    // Spy on whichever object actually OWNS setItem. Hardcoding either target red-builds the other
    // platform, and the failure is confusing: the spy reports 0 calls while the write plainly
    // succeeded, because the spy is simply on a different object than the one the code called.
    // On macOS, Vitest exposes localStorage through a wrapper whose setItem lives on
    // Storage.prototype. Under jsdom here, the instance carries its OWN setItem and does not even
    // inherit from Storage.prototype (getPrototypeOf(localStorage) !== Storage.prototype), so a
    // prototype spy can never observe the call. Pick the owner instead of guessing the platform.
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
    fireEvent.pointerMove(window, { pointerId: 4, clientX: 320 });
    fireEvent.pointerMove(window, { pointerId: 4, clientX: 340 });

    expect(setItem).not.toHaveBeenCalledWith("vr.sidebar.width", expect.any(String));

    fireEvent.pointerUp(window, { pointerId: 4, clientX: 340 });

    expect(sidebar).toHaveStyle({ width: "340px" });
    expect(localStorage.getItem("vr.sidebar.width")).toBe("340");
    expect(setItem).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(resizer, { pointerId: 5, clientX: 320 });
    fireEvent.pointerMove(window, { pointerId: 5, clientX: 24 });
    fireEvent.pointerUp(window, { pointerId: 5, clientX: 24 });

    expect(screen.getByRole("button", { name: "Show sidebar" })).toBeInTheDocument();
  });

  it("keeps the collapsed tab close control hidden until tab hover and does not activate the tab", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    const onActivate = vi.fn();
    const onClose = vi.fn();
    const docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
    ] as LoadedDocument[];

    const { container } = render(
      <Sidebar
        openDocs={docs}
        activePath="/one.md"
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={onActivate}
        onOpenRecent={vi.fn()}
        onClose={onClose}
        onTogglePin={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    expect(screen.queryByRole("button", { name: "Close one from sidebar" })).toBeNull();

    const tab = screen.getByRole("button", { name: "one" });
    fireEvent.pointerEnter(tab.parentElement!);

    const close = screen.getByRole("button", { name: "Close one from sidebar" });
    const closeZone = document.querySelector("[data-vr-collapsed-close-zone]") as HTMLElement;
    const collapsedList = container.querySelector(
      "[data-vr-collapsed-sidebar-documents-list]",
    ) as HTMLElement;
    expect(close).toHaveClass("vr-collapsed-tab-close");
    expect(close).toHaveClass("w-6");
    expect(close).toHaveClass("h-6");
    expect(close).toHaveClass("bg-panel-2");
    expect(close).toHaveClass("left-[18px]");
    expect(closeZone).toHaveClass("fixed");
    expect(closeZone).toHaveClass("z-[90]");
    expect(collapsedList).toHaveClass(
      "overflow-x-hidden",
      "overflow-y-auto",
      "[direction:rtl]",
      "[&>*]:[direction:ltr]",
    );
    expect(container.querySelector("[data-vr-active-marker]")).toHaveClass("left-1");
    expect(collapsedList.contains(close)).toBe(false);
    fireEvent.pointerLeave(tab.parentElement!);
    fireEvent.pointerEnter(closeZone);
    fireEvent.pointerDown(close);

    expect(onClose).toHaveBeenCalledWith("/one.md");
    expect(onActivate).not.toHaveBeenCalled();
  });

  it("logs collapsed close diagnostics with reason-tagged show, hide, and click events", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    const onClose = vi.fn();

    renderSidebar({ openDocs: [oneDoc], activePath: "/one.md", onClose });

    const tab = screen.getByRole("button", { name: "one" });
    fireEvent.pointerEnter(tab.parentElement!);
    const close = screen.getByRole("button", { name: "Close one from sidebar" });
    fireEvent.pointerLeave(tab.parentElement!);
    fireEvent.pointerEnter(document.querySelector("[data-vr-collapsed-close-zone]") as HTMLElement);
    fireEvent.pointerDown(close);

    expect(onClose).toHaveBeenCalledWith("/one.md");
    expect(logEventMock).toHaveBeenCalledWith(
      "sidebar:collapsed-close:show",
      expect.stringContaining("reason=pointerenter"),
    );
    expect(logEventMock).toHaveBeenCalledWith(
      "sidebar:collapsed-close:click",
      expect.stringContaining("reason=pointerdown"),
    );
    expect(logEventMock).toHaveBeenCalledWith(
      "sidebar:collapsed-close:hide",
      expect.stringContaining("reason=pointerdown"),
    );
  });

  it("closes the collapsed tab via keyboard Enter on the focused close button", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    const onClose = vi.fn();

    renderSidebar({ openDocs: [oneDoc], activePath: "/one.md", onClose });

    const tab = screen.getByRole("button", { name: "one" });
    fireEvent.pointerEnter(tab.parentElement!);
    const close = screen.getByRole("button", { name: "Close one from sidebar" });
    fireEvent.keyDown(close, { key: "Enter" });

    expect(onClose).toHaveBeenCalledWith("/one.md");
  });

  it("does not close the collapsed tab on a non-primary pointer press", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    const onClose = vi.fn();

    renderSidebar({ openDocs: [oneDoc], activePath: "/one.md", onClose });

    const tab = screen.getByRole("button", { name: "one" });
    fireEvent.pointerEnter(tab.parentElement!);
    const close = screen.getByRole("button", { name: "Close one from sidebar" });
    fireEvent.pointerDown(close, { button: 2 });

    expect(onClose).not.toHaveBeenCalled();
  });

  it("lets keyboard focus move from a collapsed tab to its overhanging close button and back", async () => {
    localStorage.setItem("vr.sidebar.pinned", "0");

    renderSidebar({ openDocs: [oneDoc], activePath: "/one.md" });

    const tab = screen.getByRole("button", { name: "one" });
    tab.focus();

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Close one from sidebar" })).toBeInTheDocument(),
    );
    expect(logEventMock).toHaveBeenCalledWith(
      "sidebar:collapsed-close:show",
      expect.stringContaining("reason=focus"),
    );

    fireEvent.keyDown(tab, { key: "Tab" });
    const close = screen.getByRole("button", { name: "Close one from sidebar" });
    expect(close).toHaveFocus();

    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(tab).toHaveFocus();
  });

  it("does not log a hide/show flicker when focus moves inside the tab + close X target", async () => {
    localStorage.setItem("vr.sidebar.pinned", "0");

    renderSidebar({ openDocs: [oneDoc], activePath: "/one.md" });

    const tab = screen.getByRole("button", { name: "one" });
    tab.focus();

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Close one from sidebar" })).toBeInTheDocument(),
    );
    logEventMock.mockClear();

    // Simulate the browser blur event with a relatedTarget that does not look like the close X
    // (e.g. a null or body target) followed by focus landing on the close X. The old synchronous
    // hide used to log a hide before the focus event could rescue it; the deferred focus-within
    // check keeps the X open and emits no hide event.
    fireEvent.blur(tab, { relatedTarget: document.body });
    const close = screen.getByRole("button", { name: "Close one from sidebar" });
    close.focus();

    await waitFor(() => expect(close).toHaveFocus());
    expect(screen.getByRole("button", { name: "Close one from sidebar" })).toBeInTheDocument();
    expect(logEventMock).not.toHaveBeenCalledWith(
      "sidebar:collapsed-close:hide",
      expect.anything(),
    );
  });

  it("hides the collapsed close X when the cursor leaves it (no stranded overlay)", async () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    renderSidebar({ openDocs: [oneDoc, twoDoc], activePath: "/one.md" });

    const one = screen.getByRole("button", { name: "one" });
    fireEvent.pointerEnter(one.parentElement!);
    const close = screen.getByRole("button", { name: "Close one from sidebar" });
    const closeZone = document.querySelector("[data-vr-collapsed-close-zone]") as HTMLElement;
    expect(close).toBeInTheDocument();

    // The overhanging X should disappear when the cursor leaves it, without lingering over the reader.
    fireEvent.pointerLeave(closeZone);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Close one from sidebar" })).toBeNull(),
    );
  });

  it("hides the collapsed close X on resize instead of keeping stale portal geometry", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");

    renderSidebar({ openDocs: [oneDoc], activePath: "/one.md" });

    fireEvent.pointerEnter(screen.getByRole("button", { name: "one" }).parentElement!);
    expect(screen.getByRole("button", { name: "Close one from sidebar" })).toBeInTheDocument();

    fireEvent.resize(window);
    expect(screen.queryByRole("button", { name: "Close one from sidebar" })).toBeNull();
  });

  it("keeps the collapsed close X alive while the pointer travels diagonally through its overhang corridor", () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem("vr.sidebar.pinned", "0");

      const { container } = renderSidebar({ openDocs: [oneDoc, twoDoc], activePath: "/one.md" });

      const rail = container.querySelector("aside") as HTMLElement;
      const row = screen.getByRole("button", { name: "one" }).parentElement as HTMLElement;
      rail.getBoundingClientRect = vi.fn(() => rect({ left: 0, top: 0, width: 40, height: 320 }));
      row.getBoundingClientRect = vi.fn(() => rect({ left: 0, top: 96, width: 40, height: 32 }));

      fireEvent.pointerEnter(row);
      expect(screen.getByRole("button", { name: "Close one from sidebar" })).toBeInTheDocument();

      fireEvent.pointerLeave(row);
      fireEvent.pointerMove(window, { clientX: 55, clientY: 110 });
      act(() => vi.advanceTimersByTime(250));
      expect(screen.getByRole("button", { name: "Close one from sidebar" })).toBeInTheDocument();

      fireEvent.pointerMove(window, { clientX: 180, clientY: 240 });
      act(() => vi.advanceTimersByTime(250));
      expect(screen.queryByRole("button", { name: "Close one from sidebar" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes the right tab when a second tab is hovered immediately after a close (no stale ref)", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    const onClose = vi.fn();
    const docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
      { path: "/two.md", displayName: "two", format: "md", content: "" },
    ] as LoadedDocument[];

    const { rerender } = render(
      <Sidebar
        openDocs={docs}
        activePath="/one.md"
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={onClose}
        onTogglePin={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    // Hover /one.md, then click its close X. With the old code the X click could close the wrong
    // tab on a subsequent hover because the ref-to-current-state was stale.
    const one = screen.getByRole("button", { name: "one" });
    fireEvent.pointerEnter(one.parentElement!);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Close one from sidebar" }));
    expect(onClose).toHaveBeenCalledWith("/one.md");
    onClose.mockClear();

    // Simulate the parent removing /one.md from openDocs after the close fires.
    rerender(
      <Sidebar
        openDocs={[docs[1]]}
        activePath="/two.md"
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={onClose}
        onTogglePin={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    // Now hover /two.md and click its close X — must call onClose with /two.md, not /one.md.
    const two = screen.getByRole("button", { name: "two" });
    fireEvent.pointerEnter(two.parentElement!);
    const twoClose = screen.getByRole("button", { name: "Close two from sidebar" });
    expect(twoClose).toBeInTheDocument();
    fireEvent.pointerDown(twoClose);
    expect(onClose).toHaveBeenCalledWith("/two.md");
    expect(onClose).not.toHaveBeenCalledWith("/one.md");
  });

  it("hides the collapsed close X after close instead of leaving a stale overhanging target", async () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    let docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
      { path: "/two.md", displayName: "two", format: "md", content: "" },
    ] as LoadedDocument[];

    const renderSidebar = (onClose: (path: string) => void) => (
      <Sidebar
        openDocs={docs}
        activePath={docs[0]?.path ?? null}
        pinnedPaths={new Set()}
        recents={[]}
        onActivate={vi.fn()}
        onOpenRecent={vi.fn()}
        onClose={onClose}
        onTogglePin={vi.fn()}
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />
    );

    const onClose = vi.fn((path: string) => {
      docs = docs.filter((doc) => doc.path !== path);
      rerender(renderSidebar(onClose));
    });

    const { rerender } = render(renderSidebar(onClose));

    const one = screen.getByRole("button", { name: "one" });
    fireEvent.pointerEnter(one.parentElement!);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Close one from sidebar" }));
    expect(onClose).toHaveBeenCalledWith("/one.md");

    await screen.findByRole("button", { name: "two" });
    expect(screen.queryByRole("button", { name: "Close two from sidebar" })).toBeNull();

    const two = screen.getByRole("button", { name: "two" });
    fireEvent.pointerEnter(two.parentElement!);
    const twoClose = screen.getByRole("button", { name: "Close two from sidebar" });
    fireEvent.pointerDown(twoClose);
    expect(onClose).toHaveBeenLastCalledWith("/two.md");
  });

  it("centers inactive collapsed tabs while only the active tab bridges to the reader", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");

    renderSidebar({ openDocs: [oneDoc, twoDoc], activePath: "/one.md" });

    const active = screen.getByRole("button", { name: "one" });
    const inactive = screen.getByRole("button", { name: "two" });

    expect(active).toHaveClass("vr-collapsed-tab-fuse");
    expect(active).toHaveClass("w-full");
    expect(inactive).toHaveClass("mx-auto");
    expect(inactive).toHaveClass("w-8");
    expect(inactive).not.toHaveClass("vr-collapsed-tab-fuse");
    expect(inactive).not.toHaveClass("w-full");
  });

  it("gives the active expanded row a surface bridge toward the reader body", () => {
    const docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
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
        onOpenDialog={vi.fn()}
        onOpenUrl={vi.fn()}
        onNew={vi.fn()}
        onOpenSettings={vi.fn()}
        titleFor={(doc) => doc.displayName}
      />,
    );

    const row = screen.getByTitle("/one.md").closest("[data-vr-tab-path]")!;
    expect(row).toHaveAttribute("data-vr-row-active", "true");
    expect(row).toHaveClass("vr-sidebar-tab-fuse");
    expect(row).toHaveClass("bg-[var(--reader-surface)]");
  });

  it.each([
    { collapsed: false, label: "expanded" },
    { collapsed: true, label: "collapsed" },
  ])("removes stale $label tab curves after switching selection", ({ collapsed }) => {
    if (collapsed) localStorage.setItem("vr.sidebar.pinned", "0");

    render(<StatefulFuseSidebar />);

    expect(fuseCurves("/one.md")).toHaveLength(2);
    expect(fuseCurves("/two.md")).toHaveLength(0);

    fireEvent.click(screen.getByTitle(collapsed ? "two" : "/two.md"));

    expect(fuseCurves("/one.md")).toHaveLength(0);
    expect(fuseCurves("/two.md")).toHaveLength(2);
  });

  it("shows expanded star and close actions on the active tab and only on hover or focus for inactive tabs", () => {
    const docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
      { path: "/two.md", displayName: "two", format: "md", content: "" },
    ] as LoadedDocument[];

    renderSidebar({ openDocs: docs, activePath: "/one.md" });

    const activeActions = screen
      .getByTitle("/one.md")
      .closest("[data-vr-tab-path]")!
      .querySelector("[data-vr-expanded-tab-actions]")!;
    const inactiveActions = screen
      .getByTitle("/two.md")
      .closest("[data-vr-tab-path]")!
      .querySelector("[data-vr-expanded-tab-actions]")!;

    expect(activeActions).toHaveClass("opacity-100");
    expect(activeActions).not.toHaveClass("opacity-0");
    expect(inactiveActions).toHaveClass("opacity-0");
    expect(inactiveActions).toHaveClass("pointer-events-none");
    expect(inactiveActions).toHaveClass("group-hover:opacity-100");
    expect(inactiveActions).toHaveClass("group-hover:pointer-events-auto");
    expect(inactiveActions).toHaveClass("group-focus-within:opacity-100");
    expect(inactiveActions).toHaveClass("group-focus-within:pointer-events-auto");
  });

  it("marks every dirty format in expanded tabs and clears markers after save", () => {
    const docs = [
      { path: "/notes.md", displayName: "notes", format: "md", content: "" },
      { path: "/draft.docx", displayName: "draft", format: "docx", content: "" },
      { path: "/report.pdf", displayName: "report", format: "pdf", content: "" },
      { path: "/photo.png", displayName: "photo", format: "image", content: "" },
      { path: "/site.html", displayName: "site", format: "html", content: "" },
    ] as LoadedDocument[];
    const { rerender } = renderSidebar({
      openDocs: docs,
      activePath: docs[0].path,
      dirtyPaths: new Set(docs.map((doc) => doc.path)),
    });

    expect(document.querySelectorAll("[data-vr-tab-dirty-indicator]")).toHaveLength(docs.length);
    for (const doc of docs)
      expect(
        screen.getByRole("button", { name: `${doc.displayName} — Unsaved edits` }),
      ).toBeInTheDocument();

    rerender(
      <Sidebar
        openDocs={docs}
        activePath={docs[0].path}
        pinnedPaths={new Set()}
        recents={[]}
        dirtyPaths={new Set()}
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
    expect(document.querySelector("[data-vr-tab-dirty-indicator]")).toBeNull();
    expect(screen.getByRole("button", { name: "notes" })).toBeInTheDocument();
  });

  it("marks dirty tabs in collapsed rail with an accessible unsaved label", () => {
    localStorage.setItem("vr.sidebar.pinned", "0");
    const docs = [
      { path: "/notes.md", displayName: "notes", format: "md", content: "" },
      { path: "/report.pdf", displayName: "report", format: "pdf", content: "" },
    ] as LoadedDocument[];
    renderSidebar({
      openDocs: docs,
      activePath: docs[0].path,
      dirtyPaths: new Set([docs[1].path]),
    });

    expect(screen.queryByRole("button", { name: "notes — Unsaved edits" })).toBeNull();
    const dirty = screen.getByRole("button", { name: "report — Unsaved edits" });
    expect(dirty).toBeInTheDocument();
    expect(dirty.querySelector("[data-vr-tab-dirty-indicator]")).toBeInTheDocument();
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

    renderSidebar({ openDocs: [oneDoc, twoDoc], activePath: "/one.md", onReorderTabs });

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
    renderSidebar({ openDocs: [oneDoc, twoDoc], activePath: "/one.md", onReorderTabs: vi.fn() });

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

    renderSidebar({ openDocs: [oneDoc, twoDoc], activePath: "/one.md", onReorderTabs });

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

    renderSidebar({
      openDocs: [oneDoc, twoDoc],
      activePath: "/one.md",
      pinnedPaths: new Set(["/two.md"]),
      onReorderTabs,
    });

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

    renderSidebar({ openDocs: [oneDoc, twoDoc], activePath: "/one.md", onReorderTabs });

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

    renderSidebar({ openDocs: [oneDoc, twoDoc], activePath: "/one.md", onReorderTabs });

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

    renderSidebar({
      openDocs: [oneDoc, twoDoc],
      activePath: "/one.md",
      onActivate,
      onCloseAll: vi.fn(),
      onReorderTabs: vi.fn(),
    });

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

    renderSidebar({
      openDocs: [oneDoc, twoDoc],
      activePath: "/one.md",
      onActivate,
      onCloseAll: vi.fn(),
      onReorderTabs: vi.fn(),
    });

    fireEvent.click(screen.getByTitle("/two.md").closest("[data-vr-tab-path]")!);

    expect(onActivate).toHaveBeenCalledWith("/two.md");
  });

  it("does not activate the row when clicking expanded tab action buttons", () => {
    const onActivate = vi.fn();
    const onTogglePin = vi.fn();
    const docs = [
      { path: "/one.md", displayName: "one", format: "md", content: "" },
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
