// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "./Sidebar";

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
});
