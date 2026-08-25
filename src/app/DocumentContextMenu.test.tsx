// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentContextMenu, useDocumentContextMenu } from "./DocumentContextMenu";

afterEach(cleanup);

// Minimal harness mirroring App: a content plane holding a read-only region and an editable region,
// plus the hook + menu wired exactly as App wires them.
function Harness({ copyContents = null }: { copyContents?: (() => void) | null }) {
  const { menu, close } = useDocumentContextMenu();
  return (
    <div>
      <div data-vr-content-plane>
        <div data-testid="preview">rendered markdown text</div>
        <div
          className="cm-content"
          data-testid="editor"
          contentEditable
          suppressContentEditableWarning
        >
          source text
        </div>
        {/* An HTML preview iframe — its own menu (native View source / Inspect) must stay authoritative. */}
        <iframe data-testid="html-frame" title="HTML preview" srcDoc="<p>page</p>" />
      </div>
      <div data-testid="chrome">sidebar</div>
      {menu && <DocumentContextMenu menu={menu} onClose={close} onCopyContents={copyContents} />}
    </div>
  );
}

describe("document context menu wiring", () => {
  it("leaves plain right-click to native Inspect Element", () => {
    render(<Harness copyContents={vi.fn()} />);
    const target = screen.getByTestId("preview");
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByRole("menu", { name: "Document actions" })).toBeNull();
  });

  it("opens on Shift+right-click over a read-only document region with Copy + Select all", () => {
    render(<Harness copyContents={vi.fn()} />);
    fireEvent.contextMenu(screen.getByTestId("preview"), { shiftKey: true });
    const menu = screen.getByRole("menu", { name: "Document actions" });
    expect(menu).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Copy" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Select all" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Copy contents" })).toBeInTheDocument();
    // Read-only → no Cut/Paste.
    expect(screen.queryByRole("menuitem", { name: "Cut" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Paste" })).toBeNull();
  });

  it("offers Cut/Paste over an editable region", () => {
    render(<Harness copyContents={vi.fn()} />);
    fireEvent.contextMenu(screen.getByTestId("editor"), { shiftKey: true });
    expect(screen.getByRole("menuitem", { name: "Cut" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Paste" })).toBeInTheDocument();
  });

  it("does NOT open when right-clicking the app chrome (outside the content plane)", () => {
    render(<Harness copyContents={vi.fn()} />);
    fireEvent.contextMenu(screen.getByTestId("chrome"), { shiftKey: true });
    expect(screen.queryByRole("menu", { name: "Document actions" })).toBeNull();
  });

  it("does NOT open over an HTML preview iframe (its native View source / Inspect menu stays authoritative)", () => {
    render(<Harness copyContents={vi.fn()} />);
    fireEvent.contextMenu(screen.getByTestId("html-frame"), { shiftKey: true });
    expect(screen.queryByRole("menu", { name: "Document actions" })).toBeNull();
  });

  it("runs Copy contents and closes", () => {
    const copyContents = vi.fn();
    render(<Harness copyContents={copyContents} />);
    fireEvent.contextMenu(screen.getByTestId("preview"), { shiftKey: true });
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy contents" }));
    expect(copyContents).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu", { name: "Document actions" })).toBeNull();
  });

  it("omits Copy contents when the format can't supply whole-document text", () => {
    render(<Harness copyContents={null} />);
    fireEvent.contextMenu(screen.getByTestId("preview"), { shiftKey: true });
    expect(screen.queryByRole("menuitem", { name: "Copy contents" })).toBeNull();
  });

  it("stays compact and scrollable inside a small viewport", () => {
    Object.defineProperty(window, "innerWidth", { value: 180, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 140, configurable: true });
    render(<Harness copyContents={vi.fn()} />);

    fireEvent.contextMenu(screen.getByTestId("editor"), {
      clientX: 176,
      clientY: 136,
      shiftKey: true,
    });

    const menu = screen.getByRole("menu", { name: "Document actions" });
    expect(menu).toHaveStyle({ left: "8px", top: "8px", maxWidth: "164px", maxHeight: "124px" });
    expect(menu).toHaveClass("overflow-y-auto");
    expect(screen.getByRole("menuitem", { name: "Paste" })).toHaveClass("text-xs");
  });
});
