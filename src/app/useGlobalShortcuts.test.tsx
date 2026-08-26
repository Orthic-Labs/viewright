// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../documents/types";
import { useGlobalShortcuts } from "./useGlobalShortcuts";

const { openDevtoolsMock } = vi.hoisted(() => ({ openDevtoolsMock: vi.fn() }));
vi.mock("../state/tauriBridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../state/tauriBridge")>()),
  openDevtools: openDevtoolsMock,
}));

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
    reloadActiveFromDisk: vi.fn(),
    openFromClipboard: vi.fn(),
    cycleTab: vi.fn(),
    jumpToTab: vi.fn(),
    reopenClosed: vi.fn(),
    resetZoom: vi.fn(),
    toggleWordWrap: vi.fn(),
    toggleSidebar: vi.fn(),
    showHelp: vi.fn(),
    findOpen: false,
    toggleDistractionFree: vi.fn(),
    ...overrides,
  };
}

function Harness({ handlers }: { handlers: Handlers }) {
  useGlobalShortcuts(handlers);
  return null;
}

const press = (init: KeyboardEventInit) => {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => window.dispatchEvent(event));
  return event;
};

afterEach(() => cleanup());

describe("useGlobalShortcuts", () => {
  it("keeps one keydown listener while routing shortcuts to updated handlers", () => {
    const addEventListener = vi.spyOn(window, "addEventListener");
    const first = makeHandlers();
    const { rerender } = render(<Harness handlers={first} />);
    const second = makeHandlers();

    rerender(<Harness handlers={second} />);
    press({ key: "n", ctrlKey: true });

    expect(second.newDocument).toHaveBeenCalledOnce();
    expect(first.newDocument).not.toHaveBeenCalled();
    expect(addEventListener.mock.calls.filter(([type]) => type === "keydown")).toHaveLength(1);
  });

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

  it("F3 opens find when closed, and steps via the bar when open", () => {
    const closed = makeHandlers({ findOpen: false });
    render(<Harness handlers={closed} />);
    press({ key: "F3" });
    expect(closed.openFind).toHaveBeenCalledWith(false);
    cleanup();

    const open = makeHandlers({ findOpen: true });
    const stepEvents: number[] = [];
    const onStep = (e: Event) => stepEvents.push((e as CustomEvent<{ dir: number }>).detail.dir);
    window.addEventListener("viewright:find-step", onStep);
    render(<Harness handlers={open} />);
    press({ key: "F3" });
    press({ key: "F3", shiftKey: true });
    window.removeEventListener("viewright:find-step", onStep);
    expect(open.openFind).not.toHaveBeenCalled();
    expect(stepEvents).toEqual([1, -1]);
  });

  it("reopens a closed tab with Ctrl+Shift+T", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    press({ key: "t", ctrlKey: true, shiftKey: true });
    expect(handlers.reopenClosed).toHaveBeenCalled();
  });

  it("consumes shell inspect shortcuts without opening whole-app devtools", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    openDevtoolsMock.mockClear();

    // Option+I emits a dead-key circumflex on a US layout, so the handler has to match e.code.
    // Passing the real key value here is what makes this test meaningful.
    const macInspectHtml = press({ key: "^", code: "KeyI", metaKey: true, altKey: true });
    expect(openDevtoolsMock).not.toHaveBeenCalled();
    expect(macInspectHtml.defaultPrevented).toBe(true);

    const windowsInspectHtml = press({ key: "I", code: "KeyI", ctrlKey: true, shiftKey: true });
    expect(openDevtoolsMock).not.toHaveBeenCalled();
    expect(windowsInspectHtml.defaultPrevented).toBe(true);

    const f12Html = press({ key: "F12" });
    expect(openDevtoolsMock).not.toHaveBeenCalled();
    expect(f12Html.defaultPrevented).toBe(true);

    cleanup();
    const markdown: LoadedDocument = {
      path: "/test/notes.md",
      displayName: "notes.md",
      format: "md",
      content: "# Notes",
    };
    render(<Harness handlers={makeHandlers({ active: markdown })} />);

    const macInspect = new KeyboardEvent("keydown", {
      key: "^",
      code: "KeyI",
      metaKey: true,
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => window.dispatchEvent(macInspect));
    const windowsInspect = new KeyboardEvent("keydown", {
      key: "I",
      code: "KeyI",
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => window.dispatchEvent(windowsInspect));
    const f12 = new KeyboardEvent("keydown", {
      key: "F12",
      bubbles: true,
      cancelable: true,
    });
    act(() => window.dispatchEvent(f12));

    expect(openDevtoolsMock).not.toHaveBeenCalled();
    expect(macInspect.defaultPrevented).toBe(true);
    expect(windowsInspect.defaultPrevented).toBe(true);
    expect(f12.defaultPrevented).toBe(true);
  });

  it("toggles the sidebar (Ctrl+E) and resets zoom (Ctrl+0)", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    press({ key: "e", ctrlKey: true });
    expect(handlers.toggleSidebar).toHaveBeenCalled();
    press({ key: "0", ctrlKey: true });
    expect(handlers.resetZoom).toHaveBeenCalled();
  });

  it("Ctrl+Shift+F toggles distraction-free without opening find", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    press({ key: "f", ctrlKey: true, shiftKey: true });
    expect(handlers.toggleDistractionFree).toHaveBeenCalled();
    expect(handlers.openFind).not.toHaveBeenCalled();
  });

  // Refresh: Ctrl+R / F5 must (a) NEVER let the default through (WebView2 would reload the whole app
  // shell, blowing away tabs), and (b) route to the right refresh path per format. The WebView2-native
  // accelerator suppression is a separate packaged-only layer (context_menu.rs); here we prove the JS.
  const pressCancelable = (init: KeyboardEventInit) => {
    const ev = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    act(() => window.dispatchEvent(ev));
    return ev;
  };

  it("Ctrl+R and F5 refresh an HTML doc via viewright:html-reload, and always preventDefault", () => {
    const handlers = makeHandlers(); // active is HTML
    render(<Harness handlers={handlers} />);
    let fired = 0;
    const on = () => fired++;
    window.addEventListener("viewright:html-reload", on);
    const ctrlR = pressCancelable({ key: "r", ctrlKey: true });
    const f5 = pressCancelable({ key: "F5" });
    window.removeEventListener("viewright:html-reload", on);
    expect(fired).toBe(2);
    expect(ctrlR.defaultPrevented).toBe(true);
    expect(f5.defaultPrevented).toBe(true);
  });

  it("Ctrl+R refreshes a localhost (web) preview via viewright:web-reload", () => {
    const web: LoadedDocument = {
      path: "web:http://127.0.0.1:8799/",
      displayName: "Live",
      format: "web",
      content: "",
      web: { kind: "url", url: "http://127.0.0.1:8799/" },
    };
    const handlers = makeHandlers({ active: web });
    render(<Harness handlers={handlers} />);
    let fired = 0;
    const on = () => fired++;
    window.addEventListener("viewright:web-reload", on);
    const ev = pressCancelable({ key: "r", ctrlKey: true });
    window.removeEventListener("viewright:web-reload", on);
    expect(fired).toBe(1);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("Ctrl+R re-reads other disk docs from disk (reloadActiveFromDisk)", () => {
    const md: LoadedDocument = {
      path: "/test/notes.md",
      displayName: "notes.md",
      format: "md",
      content: "x",
    };
    const handlers = makeHandlers({ active: md });
    render(<Harness handlers={handlers} />);
    pressCancelable({ key: "r", ctrlKey: true });
    expect(handlers.reloadActiveFromDisk).toHaveBeenCalledWith(md);
  });

  it("Ctrl+Shift+V opens from clipboard, but not while typing in a field", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    press({ key: "v", ctrlKey: true, shiftKey: true });
    expect(handlers.openFromClipboard).toHaveBeenCalledTimes(1);

    // Inside an input the combo is the editor's paste-plain — don't hijack it.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    act(() =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "v", ctrlKey: true, shiftKey: true, bubbles: true }),
      ),
    );
    expect(handlers.openFromClipboard).toHaveBeenCalledTimes(1); // unchanged
    input.remove();
  });

  it("plain Ctrl+V opens from clipboard outside a field, but leaves an editor's own paste alone", () => {
    const handlers = makeHandlers();
    render(<Harness handlers={handlers} />);
    // On a viewer / the empty state, plain Ctrl+V opens whatever's on the clipboard.
    press({ key: "v", ctrlKey: true });
    expect(handlers.openFromClipboard).toHaveBeenCalledTimes(1);

    // Inside a text field, Ctrl+V is the editor's paste — must NOT be hijacked.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    act(() =>
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true })),
    );
    expect(handlers.openFromClipboard).toHaveBeenCalledTimes(1); // unchanged
    input.remove();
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
