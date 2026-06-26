// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlDocument } from "./HtmlDocument";
import { viewportForPreviewWidth } from "../previewViewport";
import { FindBar } from "../../app/FindBar";
import { SettingsProvider } from "../../settings/settings";
import type { HtmlPageBuffer } from "./sessionTypes";
import type { SearchProvider } from "../types";

const bridge = vi.hoisted(() => ({
  readDocument: vi.fn(async () => ({ content: "<p>nav</p>" })),
  grantRelativeFile: vi.fn(async () => null),
  openExternal: vi.fn(async () => {}),
  openFileDialog: vi.fn(async () => null),
  readRelativeAsset: vi.fn(async () => null),
  readRelativeScript: vi.fn(async () => null),
  openDevtools: vi.fn(async () => {}),
  onContextViewSource: vi.fn(async () => () => {}),
  onContextOpenLinkTab: vi.fn(async () => () => {}),
  onContextOpenLinkExternal: vi.fn(async () => () => {}),
}));
vi.mock("../../state/bridge", () => bridge);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const noop = () => {};
type Overrides = Partial<Parameters<typeof HtmlDocument>[0]>;

const makeProps = (overrides: Overrides = {}) => ({
  entryPath: "D:\\site\\index.html",
  view: "interactive" as const,
  text: "<h1>Hi</h1>",
  onChange: noop,
  registerSearchProvider: noop,
  pageBuffers: {} as Record<string, HtmlPageBuffer>,
  applyNonce: 0,
  dirtyPagePaths: [] as string[],
  onEnsurePage: noop,
  onPageChange: noop,
  onSetActivePage: noop,
  onSavePage: noop,
  onDiscardPage: noop,
  onReloadFromDisk: noop,
  ...overrides,
});

// HtmlDocument reads useSettings (for the theme key), so every render needs the provider.
const renderHtml = (overrides: Overrides = {}) =>
  render(
    <SettingsProvider>
      <HtmlDocument {...makeProps(overrides)} />
    </SettingsProvider>,
  );

const toggleSource = () => window.dispatchEvent(new Event("viewright:html-toggle-source"));

describe("HtmlDocument modes", () => {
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
          ({ width, height: 600, top: 0, right: width, bottom: 600, left: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
        resizeCallback?.([], {} as ResizeObserver);
      };

      setWidth(1000);
      await waitFor(() => expect(screen.getByRole("button", { name: "Desktop" })).toHaveAttribute("aria-pressed", "true"));

      setWidth(700);
      await waitFor(() => expect(screen.getByRole("button", { name: "Tablet" })).toHaveAttribute("aria-pressed", "true"));

      setWidth(390);
      await waitFor(() => expect(screen.getByRole("button", { name: "Mobile" })).toHaveAttribute("aria-pressed", "true"));

      setWidth(0);
      expect(screen.getByRole("button", { name: "Mobile" })).toHaveAttribute("aria-pressed", "true");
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
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("Content-Security-Policy"));
    const srcDoc = iframe.getAttribute("srcdoc") ?? "";
    expect(srcDoc).toContain("img-src data: blob:");
    expect(srcDoc).toContain("media-src data: blob:");
    expect(srcDoc).toContain("style-src 'unsafe-inline'");
    expect(srcDoc).toContain("font-src data:");
    expect(srcDoc).not.toContain("http:");
    expect(srcDoc).not.toContain("https:");
  });

  it("routes HTML interactive select-all into the iframe instead of the app chrome", async () => {
    renderHtml({ view: "interactive" });
    await screen.findByTitle("Interactive HTML preview");

    const event = new Event("viewright:html-select-all", { cancelable: true });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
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
    fireEvent.contextMenu(doc.querySelector("h1") ?? doc.body, { clientX: 24, clientY: 32 });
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

    expect(onReloadFromDisk).toHaveBeenCalledWith("D:\\site\\index.html");
    const after = await screen.findByTitle("Interactive HTML preview");
    expect(after).not.toBe(before); // keyed by nonce → remounted → real re-run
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
});

describe("HtmlDocument live preview (no save needed)", () => {
  // Mirrors App's entry round-trip: a keystroke calls onChange, App updates the shared text buffer,
  // and it flows straight back as the `text` prop. This is what makes the preview update live.
  function LiveEntryHarness({ onSavePage, registerSearchProvider }: { onSavePage: () => void; registerSearchProvider: (provider: SearchProvider | null) => void }) {
    const [text, setText] = useState("<h1>Hi</h1>");
    return (
      <SettingsProvider>
        <HtmlDocument {...makeProps({ text, onChange: setText, onSavePage, registerSearchProvider })} />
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

describe("HtmlDocument find provider routing", () => {
  const providersFrom = (fn: ReturnType<typeof vi.fn>): SearchProvider[] =>
    fn.mock.calls.map((c) => c[0]).filter((p: SearchProvider | null): p is SearchProvider => !!p);

  it("registers an html-preview provider in interactive mode with the drawer closed (find searches the rendered page)", async () => {
    const registerSearchProvider = vi.fn();
    renderHtml({ view: "interactive", registerSearchProvider });
    await waitFor(() => {
      expect(providersFrom(registerSearchProvider).some((p) => p.kind === "html-preview")).toBe(true);
    });
  });

  it("hands find to the source drawer (a 'source' provider) when the drawer is open", async () => {
    const registerSearchProvider = vi.fn();
    renderHtml({ view: "interactive", registerSearchProvider });
    toggleSource();
    await screen.findByRole("textbox");
    await waitFor(() => {
      const provided = providersFrom(registerSearchProvider);
      expect(provided[provided.length - 1]?.kind).toBe("source");
    });
  });

  it("drawer-open leaves a working source provider as the CURRENT one (preview provider's cleanup doesn't clobber it)", async () => {
    const calls: (string | null)[] = [];
    let current: SearchProvider | null = null;
    const registerSearchProvider = vi.fn((p: SearchProvider | null) => {
      calls.push(p ? p.kind : null);
      current = p;
    });
    renderHtml({ view: "interactive", text: "<h1>Hello</h1>", registerSearchProvider });
    await waitFor(() => expect(calls.includes("html-preview")).toBe(true));
    toggleSource();
    await screen.findByRole("textbox");
    // The RAW last call (including nulls) must be a source provider — a trailing null would mean the
    // preview provider's cleanup clobbered the drawer's source provider.
    await waitFor(() => expect(calls[calls.length - 1]).toBe("source"));
    expect(current).not.toBeNull();
    expect(current?.kind).toBe("source");
    // And that provider actually finds in the SOURCE text ("<h1>Hello</h1>" → "h1" appears twice).
    expect(current?.find("h1", { matchCase: false, wholeWord: false })).toEqual({ count: 2, activeIndex: 0 });
  });
});

// Reproduces the live bug: drawer-open source find shows 0/0 even though the source has the term.
// Wires HtmlDocument to a real FindBar exactly like App does (searchProvider state + bound FindBar).
describe("HtmlDocument + FindBar integration — source-drawer find", () => {
  function FindHarness() {
    const [provider, setProvider] = useState<SearchProvider | null>(null);
    const [text, setText] = useState("<h1>MailRight</h1>\n<p>Gmail and email accounts</p>");
    return (
      <SettingsProvider>
        <HtmlDocument {...makeProps({ view: "interactive", text, onChange: setText, registerSearchProvider: setProvider })} />
        {provider && <FindBar provider={provider} onClose={() => {}} />}
      </SettingsProvider>
    );
  }

  it("the bound FindBar finds matches in the source once the drawer is open", async () => {
    render(<FindHarness />);
    // Open the source drawer (registers the source provider; the preview provider deregisters).
    toggleSource();
    // Type into the FindBar's own input (placeholder "Find...") — NOT the source textarea.
    const findInput = (await screen.findByPlaceholderText("Find...")) as HTMLInputElement;
    fireEvent.change(findInput, { target: { value: "mail" } });
    // "mail" appears in MailRight + Gmail + email = 3 (case-insensitive, substring). The FindBar
    // debounces 180ms then asks the bound provider. If the bug is real, this stays "0 / 0".
    await waitFor(() => expect(screen.getByText("1 / 3")).toBeInTheDocument(), { timeout: 2000 });
  });

  it("re-finds in the source when the drawer is opened with find already active (provider switch)", async () => {
    render(<FindHarness />);
    // Find active while the drawer is CLOSED — the preview (iframe) provider is bound.
    const findInput = (await screen.findByPlaceholderText("Find...")) as HTMLInputElement;
    fireEvent.change(findInput, { target: { value: "mail" } });
    // Now open the drawer mid-search → provider switches to source → the FindBar must re-find.
    toggleSource();
    await waitFor(() => expect(screen.getByText("1 / 3")).toBeInTheDocument(), { timeout: 2500 });
  });

  // The live WebView2 bug: App passes a NEW onChange identity every render (inline arrow). If the
  // source provider re-registers on each onChange change, searchProvider churns and find shows 0/0.
  it("source find survives an onChange that changes identity every render (no provider churn)", async () => {
    function ChurnHarness() {
      const [, force] = useState(0);
      const [provider, setProvider] = useState<SearchProvider | null>(null);
      const text = "<h1>MailRight</h1> Gmail email";
      useEffect(() => {
        const id = setInterval(() => force((n) => n + 1), 25); // frequent re-renders
        return () => clearInterval(id);
      }, []);
      return (
        <SettingsProvider>
          {/* New onChange identity each render (like App's inline `onChange={(t)=>onTxtChange(...)}`). */}
          <HtmlDocument {...makeProps({ view: "interactive", text, onChange: () => {}, registerSearchProvider: setProvider })} />
          {provider && <FindBar provider={provider} onClose={() => {}} />}
        </SettingsProvider>
      );
    }
    render(<ChurnHarness />);
    toggleSource();
    const findInput = (await screen.findByPlaceholderText("Find...")) as HTMLInputElement;
    fireEvent.change(findInput, { target: { value: "mail" } });
    await waitFor(() => expect(screen.getByText("1 / 3")).toBeInTheDocument(), { timeout: 3000 });
  });
});
