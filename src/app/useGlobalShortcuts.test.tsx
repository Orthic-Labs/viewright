// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../documents/types";
import { useGlobalShortcuts } from "./useGlobalShortcuts";

const activeHtml: LoadedDocument = {
  path: "/test/page.html",
  displayName: "page.html",
  format: "html",
  content: "<p>hello</p>",
};

type Handlers = Parameters<typeof useGlobalShortcuts>[0];

function makeHandlers(overrides: Partial<Handlers> = {}): Handlers {
  return {
    active: activeHtml,
    activeEditable: true,
    searchProvider: null,
    canOpenFind: true,
    docxMenu: null,
    newDocument: vi.fn(),
    onOpenDialog: vi.fn(),
    onPrint: vi.fn(),
    onSave: vi.fn(),
    onSaveAs: vi.fn(),
    requestClose: vi.fn(),
    togglePalette: vi.fn(),
    openFind: vi.fn(),
    onHtmlSaveShortcut: vi.fn(),
    cycleTab: vi.fn(),
    jumpToTab: vi.fn(),
    reopenClosed: vi.fn(),
    resetZoom: vi.fn(),
    toggleWordWrap: vi.fn(),
    toggleSidebar: vi.fn(),
    showHelp: vi.fn(),
    ...overrides,
  };
}

function Harness({ handlers }: { handlers: Handlers }) {
  useGlobalShortcuts(handlers);
  return null;
}

const press = (init: KeyboardEventInit) =>
  act(() => window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init })));

afterEach(() => cleanup());

describe("useGlobalShortcuts", () => {
  it("opens find for a searchable viewer even while its provider is still registering", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    press({ key: "f", ctrlKey: true });
    expect(handlers.openFind).toHaveBeenCalledWith(false);
  });

  it("cycles tabs with Ctrl+Tab / Ctrl+Shift+Tab", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    press({ key: "Tab", ctrlKey: true });
    expect(handlers.cycleTab).toHaveBeenCalledWith(1);
    press({ key: "Tab", ctrlKey: true, shiftKey: true });
    expect(handlers.cycleTab).toHaveBeenCalledWith(-1);
  });

  it("jumps to a tab with Ctrl+<digit> (0-based)", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    press({ key: "3", ctrlKey: true });
    expect(handlers.jumpToTab).toHaveBeenCalledWith(2);
  });

  it("reopens a closed tab with Ctrl+Shift+T", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    press({ key: "t", ctrlKey: true, shiftKey: true });
    expect(handlers.reopenClosed).toHaveBeenCalled();
  });

  it("toggles the sidebar (Ctrl+E) and resets zoom (Ctrl+0)", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    press({ key: "e", ctrlKey: true });
    expect(handlers.toggleSidebar).toHaveBeenCalled();
    press({ key: "0", ctrlKey: true });
    expect(handlers.resetZoom).toHaveBeenCalled();
  });

  it("handles the bare-key bindings (Alt+Z word wrap, ? help) only outside text fields", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    press({ key: "z", altKey: true });
    expect(handlers.toggleWordWrap).toHaveBeenCalled();
    press({ key: "?" });
    expect(handlers.showHelp).toHaveBeenCalled();

    // A focused input owns its keys — "?" should type, not open help.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    handlers.showHelp = vi.fn();
    act(() => input.dispatchEvent(new KeyboardEvent("keydown", { key: "?", bubbles: true })));
    expect(handlers.showHelp).not.toHaveBeenCalled();
    input.remove();
  });
});
