// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { bridge } from "./HtmlDocument.bridge-mock";
// documentPrinting.ts statically imports pdfjs-dist for the PDF print path; its canvas module
// references DOMMatrix at eval time, which jsdom doesn't provide. This test never prints a PDF, so a
// bare mock is enough.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {} }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { SettingsProvider, useSettings } from "../../settings/settings";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import { viewportForPreviewWidth } from "../previewViewport";
import type { SearchProvider } from "../types";
import { normalizeViewMode } from "../types";
import { HtmlDocument } from "./HtmlDocument";
import { makeProps, renderWithSettings, toggleSource } from "./HtmlDocument.test-utils";
import { INTERACTIVE_HTML_EDIT_VISUAL, INTERACTIVE_HTML_PRINT } from "./htmlInteractiveProtocol";
import { getHtmlResourceCounters, resetHtmlResourceCounters } from "./htmlResourceLifecycle";
import { subscribeToasts } from "../../state/toastBus";

const { buildInteractivePreviewHtmlSpy } = vi.hoisted(() => ({
  buildInteractivePreviewHtmlSpy: vi.fn(),
}));

vi.mock("./htmlInteractive", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./htmlInteractive")>();
  buildInteractivePreviewHtmlSpy.mockImplementation(actual.buildInteractivePreviewHtml);
  return { ...actual, buildInteractivePreviewHtml: buildInteractivePreviewHtmlSpy };
});

const { parseAndMapSourceSpy } = vi.hoisted(() => ({ parseAndMapSourceSpy: vi.fn() }));

vi.mock("./sourceMap", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./sourceMap")>();
  parseAndMapSourceSpy.mockImplementation(actual.parseAndMapSource);
  return { ...actual, parseAndMapSource: parseAndMapSourceSpy };
});

// HtmlDocument reads useSettings (for the theme key), so every render needs the provider.
const renderHtml = (overrides = {}) =>
  renderWithSettings(<HtmlDocument {...makeProps(overrides)} />);

const findSafeEditor = async () => {
  const iframe = (await screen.findByTitle("HTML preview")) as HTMLIFrameElement;
  await waitFor(() => expect(iframe.contentDocument?.querySelector(".ProseMirror")).toBeTruthy());
  return {
    iframe,
    document: iframe.contentDocument!,
    editor: iframe.contentDocument!.querySelector(".ProseMirror") as HTMLElement,
  };
};

describe("HtmlDocument modes", () => {
  it("scopes macOS inspector shortcuts to Interactive iframe focus", async () => {
    bridge.setDevtoolsShortcutScope.mockClear();
    renderHtml({ view: "interactive" });
    const iframe = await screen.findByTitle("Interactive HTML preview");

    fireEvent.focus(iframe);
    fireEvent.blur(iframe);

    expect(bridge.setDevtoolsShortcutScope.mock.calls).toEqual([[true], [false]]);
  });

  it("scopes macOS inspector shortcuts while pointer is inside Interactive iframe", async () => {
    bridge.setDevtoolsShortcutScope.mockClear();
    renderHtml({ view: "interactive" });
    const iframe = await screen.findByTitle("Interactive HTML preview");

    fireEvent.mouseEnter(iframe);
    fireEvent.mouseLeave(iframe);

    expect(bridge.setDevtoolsShortcutScope.mock.calls).toEqual([[true], [false]]);
  });

  it("disables macOS inspector shortcuts when a focused Interactive pane becomes inactive", async () => {
    bridge.setDevtoolsShortcutScope.mockClear();
    const mounted = renderHtml({ view: "interactive", active: true });
    const iframe = await screen.findByTitle("Interactive HTML preview");
    fireEvent.focus(iframe);

    mounted.rerender(
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <HtmlDocument {...makeProps({ view: "interactive", active: false })} />
        </BlockDraftProvider>
      </SettingsProvider>,
    );

    await waitFor(() =>
      expect(bridge.setDevtoolsShortcutScope.mock.calls).toEqual([[true], [false]]),
    );
  });

  it("restores dirty source selection and scroll through the app-owned source store after cold remount", async () => {
    const entryPath = "D:\\site\\dirty.html";
    const sourceViewStateRef = {
      current: {} as Record<string, import("../txt/TxtEditor").SourceEditorViewState>,
    };
    const source = Array.from({ length: 80 }, (_, index) => `<p>line ${index}</p>`).join("\n");
    const mount = () => renderHtml({ entryPath, text: source, sourceViewStateRef });

    const first = mount();
    toggleSource();
    await waitFor(() => expect(first.container.querySelector(".cm-editor")).toBeInTheDocument());
    const firstView = EditorView.findFromDOM(first.container.querySelector(".cm-editor")!);
    expect(firstView).not.toBeNull();
    act(() => {
      firstView?.dispatch({ selection: { anchor: 19, head: 31 } });
      firstView!.scrollDOM.scrollTop = 95;
      firstView!.scrollDOM.scrollLeft = 7;
    });
    first.unmount();

    expect(sourceViewStateRef.current[entryPath]).toMatchObject({
      anchor: 19,
      head: 31,
      scrollTop: 95,
      scrollLeft: 7,
    });

    const second = mount();
    toggleSource();
    await waitFor(() => expect(second.container.querySelector(".cm-editor")).toBeInTheDocument());
    const secondView = EditorView.findFromDOM(second.container.querySelector(".cm-editor")!);
    expect(secondView?.state.selection.main).toMatchObject({ anchor: 19, head: 31 });
    await waitFor(() => {
      expect(secondView?.scrollDOM.scrollTop).toBe(95);
      expect(secondView?.scrollDOM.scrollLeft).toBe(7);
    });
  });

  it("releases Interactive iframe & split observer on cold unmount", async () => {
    const previous = globalThis.ResizeObserver;
    class TestResizeObserver {
      observe() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = TestResizeObserver as unknown as typeof ResizeObserver;
    resetHtmlResourceCounters();
    const { unmount } = renderHtml({ view: "interactive" });
    await screen.findByTitle("Interactive HTML preview");
    expect(getHtmlResourceCounters()).toMatchObject({ liveIframes: 1, liveObservers: 1 });
    unmount();
    expect(getHtmlResourceCounters()).toMatchObject({ liveIframes: 0, liveObservers: 0 });
    globalThis.ResizeObserver = previous;
  });

  it("cancels pending Interactive srcDoc work when its warm tab deactivates", async () => {
    resetHtmlResourceCounters();
    let resolveBuild: ((value: string) => void) | undefined;
    buildInteractivePreviewHtmlSpy.mockImplementationOnce(
      () => new Promise<string>((resolve) => (resolveBuild = resolve)),
    );
    const mounted = renderHtml({ view: "interactive" });
    await waitFor(() => expect(buildInteractivePreviewHtmlSpy).toHaveBeenCalled());
    mounted.rerender(
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <HtmlDocument {...makeProps({ view: "interactive", active: false })} />
        </BlockDraftProvider>
      </SettingsProvider>,
    );
    resolveBuild?.("<html><body>late</body></html>");
    await waitFor(() => expect(getHtmlResourceCounters().cancelledBuilds).toBe(1));
  });

  it("defers source-map parsing until an inspect action needs it", async () => {
    renderHtml({ view: "interactive" });

    await screen.findByTitle("Interactive HTML preview");

    expect(parseAndMapSourceSpy).not.toHaveBeenCalled();
  });

  it("maps narrow preview widths to the visible viewport selector state", () => {
    expect(viewportForPreviewWidth(390)).toBe("mobile");
    expect(viewportForPreviewWidth(700)).toBe("tablet");
    expect(viewportForPreviewWidth(1000)).toBe("desktop");
  });

  it("keeps auto viewport responsive to real container resizes while ignoring hidden width zero", async () => {
    const originalResizeObserver = window.ResizeObserver;
    let resizeCallback: ResizeObserverCallback | null = null;
    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = callback;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    window.ResizeObserver = TestResizeObserver as unknown as typeof ResizeObserver;

    try {
      renderHtml({ view: "interactive" });
      await screen.findByTitle("Interactive HTML preview");
      const split = document.querySelector("[data-html-preview-split]") as HTMLElement;
      const setWidth = (width: number) => {
        split.getBoundingClientRect = () =>
          ({
            width,
            height: 600,
            top: 0,
            right: width,
            bottom: 600,
            left: 0,
            x: 0,
            y: 0,
            toJSON: () => ({}),
          }) as DOMRect;
        resizeCallback?.([], {} as ResizeObserver);
      };

      setWidth(1000);
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Desktop" })).toHaveAttribute(
          "aria-pressed",
          "true",
        ),
      );

      setWidth(700);
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Tablet" })).toHaveAttribute(
          "aria-pressed",
          "true",
        ),
      );

      setWidth(390);
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Mobile" })).toHaveAttribute(
          "aria-pressed",
          "true",
        ),
      );

      setWidth(0);
      expect(screen.getByRole("button", { name: "Mobile" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    } finally {
      window.ResizeObserver = originalResizeObserver;
    }
  });

  // SECURITY INVARIANT (the load-bearing one): Interactive runs scripts — including remote CDN code,
  // now that the CSP allows http(s) — so it MUST be an opaque origin: allow-scripts WITHOUT
  // allow-same-origin. The opaque origin (NOT the CSP) is what stops the page reaching window.parent,
  // the Tauri IPC bridge, or the filesystem. If a future change adds allow-same-origin, remote code
  // could reach the app/OS. This guard fails loud if that ever happens — do not weaken it.
  it("Interactive runs scripts in an opaque-origin sandbox (allow-scripts, never allow-same-origin)", async () => {
    renderHtml({ view: "interactive" });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    const sandbox = iframe.getAttribute("sandbox") ?? "";
    expect(sandbox).toBe("allow-scripts");
    expect(sandbox).not.toContain("allow-same-origin");
  });

  it("theme changes do not remount or rebuild the interactive preview", async () => {
    function ThemeHarness() {
      const { update } = useSettings();
      return (
        <>
          <button type="button" onClick={() => update({ themeId: "obsidian-iris" })}>
            theme
          </button>
          <HtmlDocument {...makeProps({ view: "interactive" })} />
        </>
      );
    }

    render(
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <ThemeHarness />
        </BlockDraftProvider>
      </SettingsProvider>,
    );
    const before = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(before.getAttribute("srcdoc") ?? "").toContain("Hi"));
    const srcDoc = before.getAttribute("srcdoc");

    fireEvent.click(screen.getByRole("button", { name: "theme" }));

    const after = await screen.findByTitle("Interactive HTML preview");
    expect(after).toBe(before);
    expect((after as HTMLIFrameElement).getAttribute("srcdoc")).toBe(srcDoc);
  });

  // Safe is the scriptless render: same-origin is fine BECAUSE scripts can't run (allow-same-origin
  // WITHOUT allow-scripts), which is what lets the app read its DOM for find.
  it("Safe renders the scriptless viewer (allow-same-origin, never allow-scripts)", async () => {
    renderHtml({ view: "preview" });
    const iframe = (await screen.findByTitle("HTML preview")) as HTMLIFrameElement;
    const sandbox = iframe.getAttribute("sandbox") ?? "";
    expect(sandbox).toBe("allow-same-origin");
    expect(sandbox).not.toContain("allow-scripts");
  });

  it("Safe preview keeps a no-network CSP in its srcdoc", async () => {
    renderHtml({ view: "preview" });
    const iframe = (await screen.findByTitle("HTML preview")) as HTMLIFrameElement;
    await waitFor(() =>
      expect(iframe.getAttribute("srcdoc") ?? "").toContain("img-src viewright-site: data: blob:"),
    );
    const srcDoc = iframe.getAttribute("srcdoc") ?? "";
    expect(srcDoc).toContain("script-src 'none'");
    expect(srcDoc).toContain("img-src viewright-site: data: blob:");
    expect(srcDoc).toContain("media-src viewright-site: data: blob:");
    expect(srcDoc).toContain("style-src 'unsafe-inline' viewright-site:");
    expect(srcDoc).toContain("font-src viewright-site: data:");
    // Safe mode still has no network and no fetch channel of any kind: the site protocol is
    // granted for subresource display only, never for connect-src.
    expect(srcDoc).not.toContain("connect-src");
    expect(srcDoc).not.toContain("http:");
    expect(srcDoc).not.toContain("https:");
  });

  it("keeps Safe preview mounted; full-document Visual mode is absent", async () => {
    renderHtml({ view: "preview", text: "<p>Visual target</p>" });
    const iframe = await screen.findByTitle("HTML preview");
    fireEvent.doubleClick(iframe);
    expect(iframe).toBeInTheDocument();
    expect(screen.queryByTestId("html-visual-editor")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });


  it("opens a source-validated editor without parent geometry placement", async () => {
    renderHtml({ view: "interactive", text: "<p>Interactive target</p>" });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = ("[^\"]+")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Interactive target",
          tagName: "p",
          pagePath: "D:\\site\\index.html",
          childPath: [0],
          fingerprint: "p|||Interactive target",
          geometry: { left: 10, top: 20, width: 240, height: 36 },
          style: { fontSize: "28px", color: "rgb(240, 240, 240)" },
        },
      }),
    );
    const { editor } = await findSafeEditor();
    expect(editor).toBeInTheDocument();
    expect(editor).not.toHaveAttribute("aria-modal");
    expect(editor).not.toHaveStyle({ position: "fixed" });
    expect(editor).not.toHaveStyle({ left: "10px", top: "20px", width: "240px" });
    expect(screen.queryByRole("group", { name: "Inline HTML editor" })).toBeNull();
    expect(screen.getByTestId("html-safe-block-editor-inframe-placeholder")).toBeInTheDocument();
    expect(screen.queryByText("Interactive content cannot identify an editable block.")).toBeNull();
  });

  it("keeps editor placement independent from parent viewport geometry", async () => {
    const originalResizeObserver = globalThis.ResizeObserver;
    const originalViewport = Object.getOwnPropertyDescriptor(window, "visualViewport");
    const observerCallbacks: ResizeObserverCallback[] = [];
    const observedTargets: Element[] = [];
    class TestResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        observerCallbacks.push(callback);
      }
      observe(target: Element) {
        observedTargets.push(target);
      }
      disconnect() {}
    }
    const viewportListeners = new Map<string, EventListener>();
    const visualViewport = {
      addEventListener: (type: string, listener: EventListener) => {
        viewportListeners.set(type, listener);
      },
      removeEventListener: () => {},
    };
    globalThis.ResizeObserver = TestResizeObserver as unknown as typeof ResizeObserver;
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: visualViewport,
    });

    try {
      renderHtml({ view: "interactive", text: "<h1>Interactive target</h1>" });
      const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
      await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
      const sessionId = JSON.parse(
        (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = ("[^\"]+")/)?.[1] ?? '""',
      );
      const rect = (left: number, top: number) =>
        ({
          left,
          top,
          width: 900,
          height: 500,
          right: left + 900,
          bottom: top + 500,
          x: left,
          y: top,
          toJSON: () => ({}),
        }) as DOMRect;
      iframe.getBoundingClientRect = () => rect(100, 200);
      window.dispatchEvent(
        new MessageEvent("message", {
          source: iframe.contentWindow,
          data: {
            type: INTERACTIVE_HTML_EDIT_VISUAL,
            sessionId,
            text: "Interactive target",
            tagName: "h1",
            pagePath: "D:\\site\\index.html",
            childPath: [0],
            fingerprint: "h1|||Interactive target",
            geometry: { left: 10, top: 20, width: 240, height: 36 },
            style: {},
          },
        }),
      );
      const { document: safeDocument, editor } = await findSafeEditor();
      expect(editor).not.toHaveStyle({ position: "fixed" });
      expect(observedTargets).not.toContain(iframe.parentElement);

      iframe.getBoundingClientRect = () => rect(300, 400);
      viewportListeners.get("resize")?.(new Event("resize"));
      expect(safeDocument.querySelector(".ProseMirror")).toBe(editor);

      // A parent-only layout shift is delivered through the ancestor ResizeObserver even when its
      // content box keeps the same size; reprojection still uses the original local block rect.
      iframe.getBoundingClientRect = () => rect(500, 600);
      for (const callback of observerCallbacks) callback([], {} as ResizeObserver);
      expect(safeDocument.querySelector(".ProseMirror")).toBe(editor);
    } finally {
      globalThis.ResizeObserver = originalResizeObserver;
      if (originalViewport) Object.defineProperty(window, "visualViewport", originalViewport);
      else Reflect.deleteProperty(window, "visualViewport");
    }
  });

  it("keeps Source-first mode when an Interactive target arrives while the drawer is open", async () => {
    renderHtml({ view: "interactive", text: "<p>Source first</p>" });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    toggleSource();
    const sourceEditor = await screen.findByRole("textbox");
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = ("[^\"]+")/)?.[1] ?? '""',
    );

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: iframe.contentWindow,
          data: {
            type: INTERACTIVE_HTML_EDIT_VISUAL,
            sessionId,
            text: "Source first",
            tagName: "p",
            pagePath: "D:\\site\\index.html",
            childPath: [0],
            fingerprint: "p|||Source first",
            geometry: { left: 10, top: 20, width: 240, height: 36 },
            style: {},
          },
        }),
      );
    });

    expect(screen.queryByRole("group", { name: "Inline HTML editor" })).toBeNull();
    expect(screen.queryByRole("toolbar", { name: "HTML rich edit" })).toBeNull();
    expect(sourceEditor).toBeInTheDocument();
  });

  it("gives the inline editor an opaque background so it occludes the original block text", async () => {
    renderHtml({ view: "interactive", text: "<p>Interactive target</p>" });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = ("[^\"]+")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Interactive target",
          tagName: "p",
          pagePath: "D:\\site\\index.html",
          childPath: [0],
          fingerprint: "p|||Interactive target",
          geometry: { left: 10, top: 20, width: 240, height: 36 },
          style: {
            fontSize: "28px",
            color: "rgb(240, 240, 240)",
            backgroundColor: "rgb(20, 20, 20)",
          },
        },
      }),
    );
    const editor = await screen.findByRole("group", { name: "Inline HTML editor" });
    expect(editor).toHaveStyle({ backgroundColor: "rgb(20, 20, 20)" });
  });

  it("falls back to the opaque theme background when the captured colour is fully transparent", async () => {
    renderHtml({ view: "interactive", text: "<p>Interactive target</p>" });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = ("[^\"]+")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Interactive target",
          tagName: "p",
          pagePath: "D:\\site\\index.html",
          childPath: [0],
          fingerprint: "p|||Interactive target",
          geometry: { left: 10, top: 20, width: 240, height: 36 },
          // getComputedStyle() returns this for a <p> with no author background — the ghost-text case.
          style: {
            fontSize: "28px",
            color: "rgb(0, 0, 0)",
            backgroundColor: "rgba(0, 0, 0, 0)",
          },
        },
      }),
    );
    const { editor } = await findSafeEditor();
    expect(editor).not.toHaveStyle({ position: "fixed" });
    expect(editor).toHaveStyle({
      color: "rgb(0, 0, 0)",
      backgroundColor: "rgb(255, 255, 255)",
    });
  });

  it("falls back to the opaque browser canvas when no visualStyle is captured", async () => {
    renderHtml({ view: "interactive", text: "<p>Interactive target</p>" });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = ("[^\"]+")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Interactive target",
          tagName: "p",
          pagePath: "D:\\site\\index.html",
          childPath: [0],
          fingerprint: "p|||Interactive target",
          geometry: { left: 10, top: 20, width: 240, height: 36 },
        },
      }),
    );
    const editor = await screen.findByRole("group", { name: "Inline HTML editor" });
    expect(editor).not.toHaveStyle({ position: "fixed" });
  });

  it("normalizes legacy visual state to Interactive", async () => {
    expect(normalizeViewMode("visual")).toBe("interactive");
    renderHtml({ view: "interactive" });
    expect(await screen.findByTitle("Interactive HTML preview")).toBeInTheDocument();
  });

  it("routes HTML interactive select-all into the iframe instead of the app chrome", async () => {
    renderHtml({ view: "interactive" });
    await screen.findByTitle("Interactive HTML preview");

    const event = new Event("viewright:html-select-all", { cancelable: true });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it("routes app Print into the active interactive document", async () => {
    renderHtml({ view: "interactive" });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    const postMessage = vi.spyOn(iframe.contentWindow!, "postMessage");

    expect(window.dispatchEvent(new Event("viewright:print", { cancelable: true }))).toBe(false);
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: INTERACTIVE_HTML_PRINT }),
      "*",
    );
  });

  it("ignores app-wide HTML events while mounted as an inactive keep-alive pane", async () => {
    const onReloadFromDisk = vi.fn();
    renderHtml({ view: "interactive", active: false, onReloadFromDisk });
    await screen.findByTitle("Interactive HTML preview");

    const selectAll = new Event("viewright:html-select-all", { cancelable: true });
    window.dispatchEvent(selectAll);
    window.dispatchEvent(new Event("viewright:html-toggle-source"));
    window.dispatchEvent(new Event("viewright:html-reload"));

    expect(selectAll.defaultPrevented).toBe(false);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onReloadFromDisk).not.toHaveBeenCalled();
  });

  it("leaves select-all alone when the source drawer is open", async () => {
    renderHtml({ view: "interactive" });
    await screen.findByTitle("Interactive HTML preview");
    toggleSource();
    await screen.findByRole("textbox");

    const event = new Event("viewright:html-select-all", { cancelable: true });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });
});

describe("HtmlDocument source drawer", () => {
  async function openSafeContextMenu(html = `<main><h1 id="hero">Driver</h1></main>`) {
    renderHtml({ view: "preview", text: html });
    const iframe = (await screen.findByTitle("HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    const doc = iframe.contentDocument!;
    doc.body.innerHTML = html;
    fireEvent.contextMenu(doc.querySelector("h1") ?? doc.body, {
      clientX: 24,
      clientY: 32,
      shiftKey: true,
    });
    expect(await screen.findByText("Open DevTools")).toBeInTheDocument();
    return { iframe };
  }

  it("is closed by default and opens an editable source editor for the entry page", async () => {
    renderHtml();
    expect(screen.queryByRole("textbox")).toBeNull(); // drawer closed → no editor
    fireEvent.click(screen.getByRole("button", { name: "Toggle source" }));
    const editor = await screen.findByRole("textbox");
    expect(editor).toHaveAttribute("contenteditable", "true");
    expect(editor.textContent).toBe("<h1>Hi</h1>");
  });

  it("editing the drawer routes to onChange for the entry page", async () => {
    const onChange = vi.fn();
    let provider: SearchProvider | null = null;
    renderHtml({
      onChange,
      registerSearchProvider: (p) => {
        if (p?.kind === "source") provider = p;
      },
    });
    toggleSource();
    await screen.findByRole("textbox");
    await waitFor(() => expect(provider?.kind).toBe("source"));
    provider?.find("Hi", { matchCase: false, wholeWord: false });
    provider?.replace("Edited");
    expect(onChange).toHaveBeenCalledWith("<h1>Edited</h1>");
  });

  it("disables Discard for a clean active page and enables it when dirty", async () => {
    const { unmount } = renderHtml({ dirtyPagePaths: [] });
    toggleSource();
    expect(await screen.findByText("discard")).toBeDisabled();
    unmount();

    renderHtml({ dirtyPagePaths: ["D:\\site\\index.html"] });
    toggleSource();
    expect(await screen.findByText("discard")).toBeEnabled();
  });

  it("keeps source-drawer spellcheck wired in Safe mode", async () => {
    renderHtml({ view: "preview" });
    toggleSource();

    expect(await screen.findByRole("textbox")).toHaveAttribute("spellcheck", "true");
  });

  it("does not expose inspect as a persistent HTML toolbar button", async () => {
    renderHtml({ view: "interactive" });

    expect(screen.queryByRole("button", { name: "Inspect rendered text" })).not.toBeInTheDocument();
  });

  // Reload regression: the button (and Ctrl+R/F5 → "viewright:html-reload") must re-read the active
  // page from disk AND force a real re-run. The interactive iframe is keyed by the reload nonce, so a
  // reload REMOUNTS it even when the rebuilt bytes are identical — the old code (no key, rebuild from a
  // stale `applied`) silently did nothing. This asserts both: disk re-read + iframe remount.
  it("Reload re-reads from disk and remounts the interactive preview", async () => {
    const onReloadFromDisk = vi.fn();
    renderHtml({ view: "interactive", onReloadFromDisk });
    const before = await screen.findByTitle("Interactive HTML preview");

    fireEvent.click(screen.getAllByRole("button", { name: "Reload preview" })[0]);

    expect(onReloadFromDisk).toHaveBeenCalledWith("D:\\site\\index.html", { force: true });
    const after = await screen.findByTitle("Interactive HTML preview");
    expect(after).not.toBe(before); // keyed by nonce → remounted → real re-run
  });

  it("Reload applies source bytes that changed while the preview stayed mounted", async () => {
    const initial = "<main>before-refresh</main>";
    const refreshed = "<main>after-hard-refresh</main>";
    const onReloadFromDisk = vi.fn();
    const view = renderHtml({ view: "interactive", text: initial, onReloadFromDisk });
    await waitFor(() =>
      expect(
        (screen.getByTitle("Interactive HTML preview") as HTMLIFrameElement).getAttribute(
          "srcdoc",
        ) ?? "",
      ).toContain("before-refresh"),
    );

    view.rerender(
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <HtmlDocument
            {...makeProps({ view: "interactive", text: refreshed, onReloadFromDisk })}
          />
        </BlockDraftProvider>
      </SettingsProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Reload preview" })[0]);

    await waitFor(() =>
      expect(
        (screen.getByTitle("Interactive HTML preview") as HTMLIFrameElement).getAttribute(
          "srcdoc",
        ) ?? "",
      ).toContain("after-hard-refresh"),
    );
  });

  it("opens source from the HTML context menu View source action", async () => {
    await openSafeContextMenu();

    fireEvent.click(screen.getByText("View source"));

    expect(await screen.findByRole("textbox")).toHaveTextContent("Driver");
  });

  it("dismisses the HTML context menu when clicking outside it", async () => {
    await openSafeContextMenu();

    fireEvent.click(screen.getByRole("button", { name: "Close HTML context menu" }));

    expect(screen.queryByText("Open DevTools")).not.toBeInTheDocument();
  });

  it("keeps the Safe HTML context menu within a short viewport", async () => {
    Object.defineProperty(window, "innerWidth", { value: 180, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 96, configurable: true });
    await openSafeContextMenu();

    const menu = screen.getByRole("menu", { name: "HTML actions" });
    expect(menu).toHaveStyle({ maxWidth: "164px", maxHeight: "80px" });
    expect(menu).toHaveClass("overflow-y-auto");
  });
});

describe("HtmlDocument live preview (no save needed)", () => {
  // Mirrors App's entry round-trip: a keystroke calls onChange, App updates the shared text buffer,
  // and it flows straight back as the `text` prop. This is what makes the preview update live.
  function LiveEntryHarness({
    onSavePage,
    registerSearchProvider,
  }: {
    onSavePage: () => void;
    registerSearchProvider: (provider: SearchProvider | null) => void;
  }) {
    const [text, setText] = useState("<h1>Hi</h1>");
    return (
      <SettingsProvider>
        <BlockDraftProvider registry={createBlockDraftRegistry()}>
          <HtmlDocument
            {...makeProps({ text, onChange: setText, onSavePage, registerSearchProvider })}
          />
        </BlockDraftProvider>
      </SettingsProvider>
    );
  }

  it("rebuilds the interactive preview after a structural edit — without any save", async () => {
    const onSavePage = vi.fn();
    let provider: SearchProvider | null = null;
    render(
      <LiveEntryHarness
        onSavePage={onSavePage}
        registerSearchProvider={(p) => {
          if (p?.kind === "source") provider = p;
        }}
      />,
    );

    // Initial preview reflects the original source.
    await waitFor(() => {
      const f = screen.getByTitle("Interactive HTML preview") as HTMLIFrameElement;
      expect(f.getAttribute("srcdoc") ?? "").toContain("Hi");
    });

    // Edit in the source drawer; never press save.
    toggleSource();
    await screen.findByRole("textbox");
    await waitFor(() => expect(provider?.kind).toBe("source"));
    provider?.find("Hi", { matchCase: false, wholeWord: false });
    provider?.replace("Edited Live");

    // The live-rebuild effect snapshots the buffer ~250ms after typing → the preview rebuilds.
    await waitFor(
      () => {
        const f = screen.getByTitle("Interactive HTML preview") as HTMLIFrameElement;
        expect(f.getAttribute("srcdoc") ?? "").toContain("Edited Live");
      },
      { timeout: 2000 },
    );
    expect(onSavePage).not.toHaveBeenCalled();
  });
});

describe("HtmlDocument interactive preview zoom", () => {
  const postZoom = (iframe: HTMLIFrameElement, percent: number) => {
    // The sandboxed frame reports its own zoom and the parent HUD is driven entirely by that
    // message. The parent only trusts messages whose source IS this iframe and whose session id
    // matches, so the test has to satisfy both guards rather than just dispatching a bare event.
    const sessionId = iframe.getAttribute("srcdoc")?.match(/sessionId = "([^"]+)"/)?.[1];
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "viewright:interactive-html-zoom", sessionId, percent },
          source: iframe.contentWindow,
        }),
      );
    });
  };

  it("offers a persistent reset once the preview is zoomed away from 100%", async () => {
    renderHtml({ view: "interactive" });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("sessionId = "));

    postZoom(iframe, 130);

    const reset = await screen.findByRole("button", { name: "Reset zoom to 100%" });
    expect(reset.textContent).toContain("130%");
  });

  it("drops back to a transient read-out at 100%", async () => {
    renderHtml({ view: "interactive" });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("sessionId = "));

    postZoom(iframe, 130);
    await screen.findByRole("button", { name: "Reset zoom to 100%" });
    postZoom(iframe, 100);

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Reset zoom to 100%" })).toBeNull(),
    );
  });
});

describe("HtmlDocument rendered-pane edit persistence", () => {
  const original = "<p>Original text</p>";

  /** Render with a registry we own, so a test can set the draft's text the way typing would —
   *  the editor commits from draft state, not from the DOM. */
  const renderWithRegistry = (props: Record<string, unknown>) => {
    const registry = createBlockDraftRegistry();
    const view = render(
      <SettingsProvider>
        <BlockDraftProvider registry={registry}>
          <HtmlDocument {...makeProps(props)} />
        </BlockDraftProvider>
      </SettingsProvider>,
    );
    return { registry, view };
  };

  const openEditorAndType = async (
    registry: ReturnType<typeof createBlockDraftRegistry>,
    next: string,
  ) => {
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = ("[^\"]+")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Original text",
          tagName: "p",
          pagePath: "D:\\site\\index.html",
          childPath: [0],
          fingerprint: "p|||Original text",
          geometry: { left: 10, top: 20, width: 240, height: 36 },
          style: { fontSize: "28px", color: "rgb(240, 240, 240)" },
        },
      }),
    );
    await screen.findByRole("group", { name: "Inline HTML editor" });
    const identity = { documentPath: "D:\\site\\index.html", pagePath: "D:\\site\\index.html" };
    act(() => {
      registry.update(identity, next);
    });
    return iframe;
  };

  // NOTE: the mirror-image case — a commit surviving a stale-prop re-render — is not covered here.
  // The inline editor commits from its own ProseMirror state, which overwrites any draft text a test
  // sets, and ProseMirror cannot be driven from jsdom without real typing. That path was verified by
  // hand against the reported reproduction; automating it needs a browser-level QA case.
  it("commits a contextual table-column insertion as its own transaction", async () => {
    // Stage 6 properties surface: a cell editor's Col+ route through planStructuralOp — one
    // atomic transaction, one history entry, the preview revision advances once.
    const table = "<table><tbody><tr><td>Left</td></tr></tbody></table>";
    const onChange = vi.fn();
    renderWithRegistry({ view: "interactive", text: table, onChange });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = (\"[^\"]+\")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Left",
          tagName: "td",
          pagePath: "D:\\site\\index.html",
          childPath: [0, 0, 0, 0],
          fingerprint: "td|||Left",
          geometry: { left: 10, top: 20, width: 120, height: 36 },
          style: {},
        },
      }),
    );
    await screen.findByRole("group", { name: "Inline HTML editor" });
    fireEvent.click(screen.getByRole("button", { name: "Column" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Insert table column" }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0]).toContain("<tr><td>Left</td><td></td></tr>");
    // Undo restores the exact pre-transaction source through the engine inverse.
    window.dispatchEvent(new Event("viewright:undo"));
    await waitFor(() =>
      expect(onChange.mock.calls.at(-1)?.[0]).toContain("<tr><td>Left</td></tr>"),
    );
  });

  it("leaves the inline editor closed after both undo and redo (symmetric selection state)", async () => {
    const table = "<table><tbody><tr><td>Left</td></tr></tbody></table>";
    const onChange = vi.fn();
    renderWithRegistry({ view: "interactive", text: table, onChange });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = (\"[^\"]+\")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Left",
          tagName: "td",
          pagePath: "D:\\site\\index.html",
          childPath: [0, 0, 0, 0],
          fingerprint: "td|||Left",
          geometry: { left: 10, top: 20, width: 120, height: 36 },
          style: {},
        },
      }),
    );
    await screen.findByRole("group", { name: "Inline HTML editor" });
    fireEvent.click(screen.getByRole("button", { name: "Column" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Insert table column" }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole("group", { name: "Inline HTML editor" })).toBeNull(),
    );

    window.dispatchEvent(new Event("viewright:undo"));
    await waitFor(() =>
      expect(onChange.mock.calls.at(-1)?.[0]).toContain("<tr><td>Left</td></tr>"),
    );
    expect(screen.queryByRole("group", { name: "Inline HTML editor" })).toBeNull();

    window.dispatchEvent(new Event("viewright:redo"));
    await waitFor(() =>
      expect(onChange.mock.calls.at(-1)?.[0]).toContain("<tr><td>Left</td><td></td></tr>"),
    );
    expect(screen.queryByRole("group", { name: "Inline HTML editor" })).toBeNull();
  });

  it("deletes the selected block through the rich-op path (single atomic commit)", async () => {
    const onChange = vi.fn();
    renderWithRegistry({ view: "interactive", text: "<p>First</p><p>Second</p>", onChange });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = (\"[^\"]+\")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "First",
          tagName: "p",
          pagePath: "D:\\site\\index.html",
          childPath: [0],
          fingerprint: "p|||First",
          geometry: { left: 10, top: 20, width: 240, height: 36 },
          style: {},
        },
      }),
    );
    await screen.findByRole("group", { name: "Inline HTML editor" });
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete block" }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0]).toBe("<p>Second</p>");
  });

  it("edits an existing link through the inline anchor the click reported", async () => {
    const onChange = vi.fn();
    renderWithRegistry({
      view: "interactive",
      text: `<p>See <a href="https://old.example">link</a></p>`,
      onChange,
    });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = (\"[^\"]+\")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "See link",
          tagName: "p",
          pagePath: "D:\\site\\index.html",
          childPath: [0],
          fingerprint: "p|||See link",
          href: "https://old.example",
          geometry: { left: 10, top: 20, width: 240, height: 36 },
          style: {},
        },
      }),
    );
    await screen.findByRole("group", { name: "Inline HTML editor" });
    fireEvent.click(screen.getByRole("button", { name: "Edit link" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Link URL" }), {
      target: { value: "https://new.example" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply prompt" }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0]).toContain('href="https://new.example"');
  });

  it("keeps an edited cell's text when a structural op commits the draft first", async () => {
    // A modified draft commits its text through the engine first (one history entry), then the
    // structural plan must resolve against THAT committed source — planning against the pre-edit
    // buffer would silently drop the text edit the draft just committed.
    const table = "<table><tbody><tr><td>Left</td></tr></tbody></table>";
    const onChange = vi.fn();
    const { registry } = renderWithRegistry({ view: "interactive", text: table, onChange });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = (\"[^\"]+\")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Left",
          tagName: "td",
          pagePath: "D:\\site\\index.html",
          childPath: [0, 0, 0, 0],
          fingerprint: "td|||Left",
          geometry: { left: 10, top: 20, width: 120, height: 36 },
          style: {},
        },
      }),
    );
    await screen.findByRole("group", { name: "Inline HTML editor" });
    const identity = { documentPath: "D:\\site\\index.html", pagePath: "D:\\site\\index.html" };
    act(() => {
      registry.update(identity, "Edited"); // typing in the cell editor
    });
    fireEvent.click(screen.getByRole("button", { name: "Column" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Insert table column" }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    // The final committed source carries BOTH the edited text and the new column.
    expect(onChange.mock.calls.at(-1)?.[0]).toContain("<tr><td>Edited</td><td></td></tr>");
    // Undo removes the column; a second undo restores the exact pre-edit source.
    window.dispatchEvent(new Event("viewright:undo"));
    await waitFor(() =>
      expect(onChange.mock.calls.at(-1)?.[0]).toContain("<tr><td>Edited</td></tr>"),
    );
    window.dispatchEvent(new Event("viewright:undo"));
    await waitFor(() =>
      expect(onChange.mock.calls.at(-1)?.[0]).toContain("<tr><td>Left</td></tr>"),
    );
  });

  it("lets a genuinely new text prop supersede the local commit", async () => {
    // Disk reload, the watcher, and discard all arrive as a changed prop and must win — otherwise a
    // stale in-pane edit would mask what is actually on disk.
    const onChange = vi.fn();
    const { registry, view } = renderWithRegistry({
      view: "interactive",
      text: original,
      onChange,
    });

    await openEditorAndType(registry, "Edited text");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());

    view.rerender(
      <SettingsProvider>
        <BlockDraftProvider registry={registry}>
          <HtmlDocument
            {...makeProps({ view: "interactive", text: "<p>From disk</p>", onChange })}
          />
        </BlockDraftProvider>
      </SettingsProvider>,
    );

    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("From disk"));
  });
});

describe("HtmlDocument find and the source drawer", () => {
  it("closes find whenever the drawer opens or closes", async () => {
    // The drawer searches raw source; the preview searches the rendered page. They share one
    // path-scoped provider slot, so leaving find open across the switch silently retargets the
    // user's query at completely different text with no visible cue that it happened.
    const onCloseFind = vi.fn();
    renderHtml({ view: "interactive", findMode: "find", onCloseFind });
    await screen.findByTitle("Interactive HTML preview");
    expect(onCloseFind).not.toHaveBeenCalled();

    act(() => toggleSource());
    await waitFor(() => expect(onCloseFind).toHaveBeenCalledTimes(1));

    act(() => toggleSource());
    await waitFor(() => expect(onCloseFind).toHaveBeenCalledTimes(2));
  });

  it("stays out of the way when find is not open", async () => {
    const onCloseFind = vi.fn();
    renderHtml({ view: "interactive", onCloseFind });
    await screen.findByTitle("Interactive HTML preview");

    act(() => toggleSource());
    await waitFor(() => expect(!!document.querySelector(".cm-editor")).toBe(true));

    expect(onCloseFind).not.toHaveBeenCalled();
  });
});

describe("HtmlDocument live-preview responsiveness", () => {
  it("rebuilds the preview shortly after typing stops, not a quarter second later", async () => {
    // A full rebuild reparses the document and re-inlines scripts, so it cannot run per keystroke —
    // but the old 250ms pause sat far enough past the ~100ms mark where a change still feels caused
    // by your typing that it read as lag while editing source.
    const source = readFileSync("src/documents/html/HtmlDocument.tsx", "utf8");
    const declared = source.match(/const LIVE_PREVIEW_DEBOUNCE_MS = (\d+);/)?.[1];

    expect(Number(declared)).toBeLessThanOrEqual(150);
    expect(Number(declared)).toBeGreaterThan(0);
    expect(source).toContain("setApplied(activeBuffer), LIVE_PREVIEW_DEBOUNCE_MS");
  });

  it("holds the inline editor open until the rebuilt preview commits", async () => {
    // Closing the in-frame editor the instant Done commits lifts it over the STILL-OLD rendering, so the
    // pre-edit text flashes back before the edit appears. Done must therefore not remove the editor
    // synchronously; it waits for a new srcDoc (with a timeout so a failed or superseded build can
    // never strand it on screen).
    renderHtml({ view: "interactive", text: "<p>Interactive target</p>" });
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("const sessionId"));
    const sessionId = JSON.parse(
      (iframe.getAttribute("srcdoc") ?? "").match(/const sessionId = ("[^\"]+")/)?.[1] ?? '""',
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: iframe.contentWindow,
        data: {
          type: INTERACTIVE_HTML_EDIT_VISUAL,
          sessionId,
          text: "Interactive target",
          tagName: "p",
          pagePath: "D:\\site\\index.html",
          childPath: [0],
          fingerprint: "p|||Interactive target",
          geometry: { left: 10, top: 20, width: 240, height: 36 },
          style: { fontSize: "28px", color: "rgb(240, 240, 240)" },
        },
      }),
    );
    const safe = (await screen.findByTitle("HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(safe.contentDocument?.querySelector(".ProseMirror")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    // Safe iframe remains mounted while canonical bytes settle.
    expect(safe.contentDocument?.querySelector(".ProseMirror")).toBeTruthy();
    // ...and editor DOM must not linger forever when no new srcDoc arrives (unchanged bytes rebuild to the
    // same string), which is what the timeout guarantees.
    await waitFor(() => expect(safe.contentDocument?.querySelector(".ProseMirror")).toBeNull(), {
      timeout: 4_000,
    });
  });
});

describe("HtmlDocument Safe block selection while an editor is open", () => {
  // Synthetic stand-in for a landing page: a heading with inline markup in a hero section, then a
  // card grid whose cards hold plain list items. A list item is a block-mounted editor target, so
  // ProseMirror renders its own `ul > li > p` scaffold INSIDE the authored <li> while it is open.
  const page = `<!doctype html><html><head><title>Cards</title></head><body>
  <main class="page">
    <header class="masthead"><div class="brand">Brand</div></header>
    <section class="hero"><p class="eyebrow">Eyebrow</p><h1 id="title">hello <em>World.</em></h1></section>
    <section class="apps">
      <div class="app-grid">
        <article class="app-card"><div class="app-title"><h3>One</h3></div>
          <ul><li>First card item</li><li>Second card item</li></ul>
        </article>
        <article class="app-card"><div class="app-title"><h3>Two</h3></div>
          <ul><li>Third card item</li><li>Fourth card item</li></ul>
        </article>
      </div>
    </section>
  </main>
</body></html>`;
  const identity = { documentPath: "D:\\site\\index.html", pagePath: "D:\\site\\index.html" };

  const renderSafe = async () => {
    const registry = createBlockDraftRegistry();
    const onChange = vi.fn();
    render(
      <SettingsProvider>
        <BlockDraftProvider registry={registry}>
          <HtmlDocument {...makeProps({ view: "preview", text: page, onChange })} />
        </BlockDraftProvider>
      </SettingsProvider>,
    );
    const iframe = (await screen.findByTitle("HTML preview")) as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.querySelector("li")).toBeTruthy());
    return { registry, onChange, doc: iframe.contentDocument! };
  };
  // Safe mode's edit gesture: WKWebView may deliver the second click with detail=2 instead of dblclick.
  const editGesture = (element: Element) => fireEvent.click(element, { detail: 2 });
  const collectToasts = () => {
    const messages: string[] = [];
    const unsubscribe = subscribeToasts((item) => messages.push(item.message));
    return { messages, unsubscribe };
  };

  it("keeps edit gestures inside an open block editor with the editor, not Source", async () => {
    const toasts = collectToasts();
    try {
      const { registry, onChange, doc } = await renderSafe();
      // Rich-edit the heading and commit it: the buffer is now dirty but no draft is open.
      editGesture(doc.querySelector("h1 em")!);
      await waitFor(() => expect(doc.querySelector("h1.ProseMirror")).toBeTruthy());
      act(() => registry.update(identity, "hello <em>World</em>"));
      await act(async () => {
        await registry.resolve(identity, "manual-save", "done");
      });
      await waitFor(() => expect(onChange).toHaveBeenCalled());
      await waitFor(() => expect(doc.querySelector(".ProseMirror")).toBeNull(), { timeout: 4_000 });

      // Open a list item in another block: the editor mounts its own scaffold inside the <li>.
      editGesture(Array.from(doc.querySelectorAll("li"))[2]);
      await waitFor(() => expect(doc.querySelector("li.ProseMirror p")).toBeTruthy());
      const draftBefore = registry.get(identity);
      expect(draftBefore?.blockKind).toBe("html:li");

      // Selecting words inside that editor is ordinary editing; three gestures must not each claim
      // the block is Source-only (the editor's own nodes are not authored source).
      const inner = doc.querySelector("li.ProseMirror p")!;
      editGesture(inner);
      editGesture(inner);
      editGesture(inner);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 600));
      });
      expect(toasts.messages).not.toContain("This content can only be edited in Source");
      expect(registry.get(identity)?.sourceRange).toEqual(draftBefore?.sourceRange);
    } finally {
      toasts.unsubscribe();
    }
  });

  it("asks to finish the open edit when another block is selected, without stacking toasts", async () => {
    const toasts = collectToasts();
    try {
      const { registry, doc } = await renderSafe();
      editGesture(doc.querySelector("h1 em")!);
      await waitFor(() => expect(doc.querySelector("h1.ProseMirror")).toBeTruthy());
      act(() => registry.update(identity, "hello <em>World</em>"));

      const items = Array.from(doc.querySelectorAll("li"));
      editGesture(items[0]);
      editGesture(items[1]);
      editGesture(items[2]);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 600));
      });
      expect(toasts.messages).toEqual([
        "Finish the current HTML edit before selecting another block.",
      ]);
      expect(registry.get(identity)?.blockKind).toBe("html:h1");
    } finally {
      toasts.unsubscribe();
    }
  });
});
