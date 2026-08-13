// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../documents/types";
import { Toolbar } from "./Toolbar";

vi.mock("../state/tauriBridge", () => ({
  inTauri: () => true,
}));
const win = vi.hoisted(() => ({
  minimize: vi.fn(async () => {}),
  toggleMaximize: vi.fn(async () => {}),
  close: vi.fn(async () => {}),
}));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => win }));

const originalPlatform = window.navigator.platform;

function setPlatform(platform: string) {
  Object.defineProperty(window.navigator, "platform", {
    configurable: true,
    value: platform,
  });
}

afterEach(() => {
  cleanup();
  setPlatform(originalPlatform);
  vi.clearAllMocks();
});

const htmlDoc: LoadedDocument = {
  path: "D:\\ViewRight QA\\local-preview.html",
  displayName: "local-preview.html",
  format: "html",
  content: "",
};

describe("Toolbar", () => {
  it("shows the centered document title without document mode controls by default", () => {
    render(<Toolbar doc={htmlDoc} title="local-preview.html" />);

    expect(screen.getByText("local-preview.html")).toBeInTheDocument();
    expect(screen.queryByText("interactive")).not.toBeInTheDocument();
    expect(screen.queryByText("safe")).not.toBeInTheDocument();
  });

  it("renders supplied document mode controls beside the window controls", () => {
    setPlatform("Win32");
    render(
      <Toolbar
        doc={htmlDoc}
        title="local-preview.html"
        modeSlot={<button type="button">scripts</button>}
      />,
    );

    expect(screen.getByRole("button", { name: "scripts" })).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual(["scripts", "Minimize", "Maximize", "Close"]);
  });

  it("does not show the app name in the titlebar when no document is open", () => {
    render(<Toolbar doc={null} title="" />);
    expect(screen.queryByText("ViewRight")).not.toBeInTheDocument();
  });

  it("renders document menus in the non-Mac titlebar", () => {
    setPlatform("Win32");
    render(
      <Toolbar
        doc={htmlDoc}
        title="local-preview.html"
        menuSlot={<button type="button">File</button>}
      />,
    );

    expect(screen.getByRole("button", { name: "File" })).toBeInTheDocument();
  });

  it("renders document menus in the macOS titlebar too", () => {
    setPlatform("MacIntel");
    const { container } = render(
      <Toolbar
        doc={htmlDoc}
        title="local-preview.html"
        menuSlot={<button type="button">File</button>}
      />,
    );

    expect(screen.getByRole("button", { name: "File" })).toBeInTheDocument();
    expect(container.querySelector("header > div")).toHaveClass("pl-3");
  });

  it("pads macOS document menus only when the sidebar is collapsed", () => {
    setPlatform("MacIntel");
    const { container } = render(
      <Toolbar
        doc={htmlDoc}
        title="local-preview.html"
        menuSlot={<button type="button">File</button>}
        sidebarCollapsed
      />,
    );

    // Clears the collapsed-sidebar inset traffic lights without pushing the menu deep into the titlebar.
    expect(container.querySelector("header > div")).toHaveClass("pl-24");
  });

  it("renders NO custom window controls on macOS (native traffic lights own them)", () => {
    setPlatform("MacIntel");
    render(<Toolbar doc={htmlDoc} title="local-preview.html" />);

    // macOS uses the overlay title bar's native traffic lights (tauri.macos.conf.json), so the app must
    // not draw its own minimize/maximize/close — that was the "Windows buttons moved to the left" bug.
    expect(screen.queryByLabelText("Close")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Minimize")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Maximize")).not.toBeInTheDocument();
  });

  it("keeps non-Mac window controls on the right in minimize/maximize/close order", () => {
    setPlatform("Win32");
    const { container } = render(<Toolbar doc={htmlDoc} title="local-preview.html" />);

    expect(container.querySelector("header")).toHaveClass("justify-between");
    expect(
      screen.getAllByRole("button").map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Minimize", "Maximize", "Close"]);
  });

  it("dispatches Windows controls to their matching native window actions", async () => {
    setPlatform("Win32");
    render(<Toolbar doc={htmlDoc} title="local-preview.html" />);
    fireEvent.click(screen.getByLabelText("Minimize"));
    fireEvent.click(screen.getByLabelText("Maximize"));
    fireEvent.click(screen.getByLabelText("Close"));

    await vi.waitFor(() => expect(win.minimize).toHaveBeenCalledOnce());
    expect(win.toggleMaximize).toHaveBeenCalledOnce();
    expect(win.close).toHaveBeenCalledOnce();
  });
});
