// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "./Sidebar";
import type { LoadedDocument } from "../documents/types";

vi.mock("../state/bridge", () => ({
  revealInFileExplorer: vi.fn(async () => {}),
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
});
