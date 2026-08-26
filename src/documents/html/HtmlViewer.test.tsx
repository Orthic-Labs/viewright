// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlViewer } from "./HtmlViewer";
import { getHtmlResourceCounters, resetHtmlResourceCounters } from "./htmlResourceLifecycle";
import { webKitSelectedWordTarget } from "./htmlViewerUtils";

const bridge = vi.hoisted(() => ({
  grantRelativeFile: vi.fn(async () => "D:/site/other.html"),
  openDevtools: vi.fn(async () => {}),
  openExternal: vi.fn(async () => {}),
  readRelativeAsset: vi.fn(async () => null),
  setDevtoolsShortcutScope: vi.fn(async () => {}),
}));

vi.mock("../../state/tauriBridge", () => bridge);

afterEach(() => cleanup());

describe("HtmlViewer find bridge", () => {
  it("scopes macOS inspector shortcuts to Safe iframe focus", () => {
    bridge.setDevtoolsShortcutScope.mockClear();
    render(<HtmlViewer content="<p>Safe focus</p>" />);
    const iframe = screen.getByTitle("HTML preview");

    fireEvent.focus(iframe);
    fireEvent.blur(iframe);

    expect(bridge.setDevtoolsShortcutScope.mock.calls).toEqual([[true], [false]]);
  });

  it("keeps macOS inspector scope while Safe iframe remains focused or hovered", () => {
    bridge.setDevtoolsShortcutScope.mockClear();
    render(<HtmlViewer content="<p>Safe focus</p>" />);
    const iframe = screen.getByTitle("HTML preview");

    fireEvent.mouseEnter(iframe);
    fireEvent.focus(iframe);
    fireEvent.mouseLeave(iframe);
    fireEvent.blur(iframe);

    expect(bridge.setDevtoolsShortcutScope.mock.calls).toEqual([[true], [false]]);
  });

  it("disables macOS inspector shortcuts when a focused Safe pane becomes inactive", async () => {
    bridge.setDevtoolsShortcutScope.mockClear();
    const mounted = render(<HtmlViewer active content="<p>Safe focus</p>" />);
    fireEvent.focus(screen.getByTitle("HTML preview"));

    mounted.rerender(<HtmlViewer active={false} content="<p>Safe focus</p>" />);

    await waitFor(() =>
      expect(bridge.setDevtoolsShortcutScope.mock.calls).toEqual([[true], [false]]),
    );
  });

  it("does not let a background Safe pane release focused pane shortcut scope", () => {
    bridge.setDevtoolsShortcutScope.mockClear();
    const mounted = render(
      <>
        <HtmlViewer active content="<p>Focused pane</p>" />
        <HtmlViewer active={false} content="<p>Background pane</p>" />
      </>,
    );
    fireEvent.focus(screen.getAllByTitle("HTML preview")[0]);

    mounted.rerender(<HtmlViewer active content="<p>Focused pane</p>" />);

    expect(bridge.setDevtoolsShortcutScope.mock.calls).toEqual([[true]]);
  });

  it("maps only one-node native word selections to a Safe edit target", () => {
    document.body.innerHTML = "<section><h1>Original text</h1><p>Other</p></section>";
    const headingText = document.querySelector("h1")!.firstChild!;
    const paragraphText = document.querySelector("p")!.firstChild!;
    const selection = (text: string, focusNode: Node = headingText) =>
      ({
        isCollapsed: false,
        anchorNode: headingText,
        focusNode,
        toString: () => text,
      }) as unknown as Selection;

    expect(webKitSelectedWordTarget(selection("Original"))).toBe(document.querySelector("h1"));
    expect(webKitSelectedWordTarget(selection("Original text"))).toBeNull();
    expect(webKitSelectedWordTarget(selection("Original", paragraphText))).toBeNull();
  });

  it("releases iframe resources on cold unmount", () => {
    resetHtmlResourceCounters();
    const mounted = render(<HtmlViewer content="<p>cold mount</p>" />);
    expect(getHtmlResourceCounters().liveIframes).toBe(1);
    mounted.unmount();
    expect(getHtmlResourceCounters()).toMatchObject({ liveIframes: 0, liveObservers: 0 });
  });

  it("cancels pending Safe asset work when its warm tab deactivates", async () => {
    resetHtmlResourceCounters();
    let resolveAsset: ((value: null) => void) | undefined;
    bridge.readRelativeAsset.mockImplementationOnce(
      () => new Promise<null>((resolve) => (resolveAsset = resolve)),
    );
    const mounted = render(
      <HtmlViewer active content='<img src="pending.png">' docPath="D:/site/index.html" />,
    );
    await waitFor(() => expect(bridge.readRelativeAsset).toHaveBeenCalled());
    mounted.rerender(
      <HtmlViewer active={false} content='<img src="pending.png">' docPath="D:/site/index.html" />,
    );
    resolveAsset?.(null);
    await waitFor(() => expect(getHtmlResourceCounters().cancelledBuilds).toBe(1));
  });

  it("does not start Safe asset work while inactive and resumes on activation", async () => {
    const callsBefore = bridge.readRelativeAsset.mock.calls.length;
    const mounted = render(
      <HtmlViewer
        active={false}
        content='<img src="inactive.png">'
        docPath="D:/site/inactive.html"
      />,
    );

    await act(async () => Promise.resolve());
    expect(bridge.readRelativeAsset.mock.calls.length).toBe(callsBefore);

    mounted.rerender(
      <HtmlViewer active content='<img src="inactive.png">' docPath="D:/site/inactive.html" />,
    );
    await waitFor(() => expect(bridge.readRelativeAsset.mock.calls.length).toBe(callsBefore + 1));
  });

  it("publishes a contrast-safe page surface for an active HTML tab", async () => {
    const { container } = render(
      <div data-vr-pane-state="active">
        <HtmlViewer content="<style>body{background:#111}</style><p>Dark</p>" />
      </div>,
    );
    const iframe = container.querySelector("iframe")!;
    Object.defineProperty(iframe, "contentDocument", {
      value: document.implementation.createHTMLDocument(),
    });
    iframe.contentDocument!.body.style.backgroundColor = "rgb(17, 17, 17)";
    iframe.dispatchEvent(new Event("load"));
    await vi.waitFor(() =>
      expect(document.documentElement.style.getPropertyValue("--active-html-surface")).toBe(
        "rgb(17, 17, 17)",
      ),
    );
    expect(document.documentElement.style.getPropertyValue("--active-html-text")).toBe("#ffffff");
  });

  it("survives the bodyless about:blank document during an iframe generation swap", () => {
    const { container } = render(<HtmlViewer content="<p>Safe handoff</p>" />);
    const iframe = container.querySelector("iframe")!;
    const bodyless = document.implementation.createHTMLDocument();
    bodyless.documentElement.remove();
    Object.defineProperty(iframe, "contentDocument", { value: bodyless });

    expect(() => iframe.dispatchEvent(new Event("load"))).not.toThrow();
  });

  it("updates theme styles without rebuilding safe-mode srcdoc", async () => {
    const { rerender } = render(<HtmlViewer content="<p>Alpha</p>" themeKey="a" />);
    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("Alpha"));
    const srcDoc = iframe.getAttribute("srcdoc");

    rerender(<HtmlViewer content="<p>Alpha</p>" themeKey="b" />);

    await waitFor(() =>
      expect(iframe.contentDocument?.querySelector("style[data-vr-theme-style]")).toBeTruthy(),
    );
    expect(iframe.getAttribute("srcdoc")).toBe(srcDoc);
  });

  it("keeps Safe srcdoc scriptless without WebKit sandbox spam or speculative font loads", async () => {
    render(
      <HtmlViewer content='<html><head><link rel="preload" href="/fonts/app.woff2" as="font"><script>alert(1)</script></head><body>Safe</body></html>' />,
    );
    const iframe = screen.getByTitle("HTML preview");
    await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("Safe"));
    const srcDoc = iframe.getAttribute("srcdoc") ?? "";

    expect(srcDoc).toContain("script-src 'none'");
    expect(srcDoc).not.toContain('rel="preload"');
    expect(srcDoc).not.toContain("alert(1)");
    expect(iframe.getAttribute("sandbox")).toBe("allow-same-origin");
  });

  it("brokers external Safe-preview links without losing their original target", async () => {
    render(<HtmlViewer content='<p><a href="https://example.com/docs">Docs</a></p>' />);
    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;

    await waitFor(() =>
      expect(iframe.getAttribute("srcdoc") ?? "").toContain("open.viewright.invalid"),
    );
    const srcDoc = iframe.getAttribute("srcdoc") ?? "";
    expect(srcDoc).toContain('data-viewright-href="https://example.com/docs"');
    expect(srcDoc).toContain("target=https%3A%2F%2Fexample.com%2Fdocs");
  });

  it("opens ViewRight find from inside the first rendered iframe document without waiting for load", async () => {
    const onRequestFind = vi.fn();
    render(<HtmlViewer content="<p>Alpha beta</p>" onRequestFind={onRequestFind} />);

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());

    act(() => {
      iframe.contentDocument?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "f",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    expect(onRequestFind).toHaveBeenCalledTimes(1);
  });

  it("opens DevTools when its shortcut is pressed inside Safe preview", async () => {
    bridge.openDevtools.mockClear();
    render(<HtmlViewer content="<p>Inspect me</p>" />);
    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());

    act(() => {
      iframe.contentDocument?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "^",
          code: "KeyI",
          metaKey: true,
          altKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    expect(bridge.openDevtools).toHaveBeenCalledTimes(1);
  });

  it("also catches Ctrl+F at the iframe window boundary", async () => {
    const onRequestFind = vi.fn();
    render(<HtmlViewer content="<p>Alpha beta</p>" onRequestFind={onRequestFind} />);

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentWindow).toBeTruthy());

    act(() => {
      iframe.contentWindow?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "f",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    expect(onRequestFind).toHaveBeenCalledTimes(1);
  });

  it("zooms the safe-mode iframe on Ctrl+wheel", async () => {
    render(<HtmlViewer content="<h1>Safe preview</h1><p>Zoom me.</p>" />);

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentWindow).toBeTruthy());

    act(() => {
      iframe.contentWindow?.dispatchEvent(
        new WheelEvent("wheel", {
          ctrlKey: true,
          deltaY: -120,
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    await waitFor(() => expect(iframe.contentDocument?.documentElement.style.zoom).toBe("1.1"));
    // Off 100% the read-out persists as the reset control instead of fading after 900ms — Ctrl+wheel
    // could zoom the preview but nothing offered a way back, so a mis-scrolled page looked stuck.
    const reset = screen.getByRole("button", { name: "Reset zoom to 100%" });
    expect(reset.textContent).toContain("110%");

    act(() => {
      reset.click();
    });

    await waitFor(() => expect(iframe.contentDocument?.documentElement.style.zoom).toBe("1"));
    expect(screen.queryByRole("button", { name: "Reset zoom to 100%" })).toBeNull();
  });

  it("scrolls the safe-mode iframe back to top", async () => {
    render(<HtmlViewer content="<h1>Safe preview</h1><p>Scroll me.</p>" />);

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentWindow).toBeTruthy());
    const scrollTo = vi.fn();
    Object.defineProperty(iframe.contentWindow, "scrollTo", { value: scrollTo });

    fireEvent.click(screen.getByRole("button", { name: "Back to top" }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("registers a read-only HTML preview search provider", async () => {
    const registerSearchProvider = vi.fn();
    render(
      <HtmlViewer content="<p>Alpha beta.</p>" registerSearchProvider={registerSearchProvider} />,
    );

    await waitFor(() =>
      expect(registerSearchProvider).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "html-preview", canReplace: false }),
      ),
    );
  });

  it("keeps safe-mode relative navigation inside the original site root", async () => {
    const onOpenPath = vi.fn();
    render(
      <HtmlViewer
        content="<p>Subpage</p>"
        docPath="D:/site/pages/current.html"
        rootPath="D:/site/index.html"
        onOpenPath={onOpenPath}
      />,
    );

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    await waitFor(() => expect(iframe.contentDocument?.body).toBe(iframe.contentDocument?.body));

    const doc = iframe.contentDocument!;
    doc.body.innerHTML = `<a href="../other.html">Other</a>`;

    act(() => {
      doc
        .querySelector("a")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });

    await waitFor(() =>
      expect(bridge.grantRelativeFile).toHaveBeenCalledWith(
        "D:/site/pages/current.html",
        "../other.html",
        "D:/site/index.html",
        undefined,
      ),
    );
    expect(onOpenPath).toHaveBeenCalledWith("D:/site/other.html");
  });

  it("opens safe-mode http links in the OS browser, not an in-app web tab", async () => {
    render(
      <HtmlViewer
        content="<a href='https://example.com/docs'>Docs</a>"
        docPath="D:/site/current.html"
      />,
    );

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    const doc = iframe.contentDocument!;
    doc.body.innerHTML = `<a href="https://example.com/docs">Docs</a>`;
    const opened: string[] = [];
    const on = (e: Event) => opened.push((e as CustomEvent<string>).detail);
    window.addEventListener("viewright:open-url-tab", on);

    act(() => {
      doc
        .querySelector("a")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });

    await waitFor(() =>
      expect(bridge.openExternal).toHaveBeenCalledWith("https://example.com/docs"),
    );
    window.removeEventListener("viewright:open-url-tab", on);
    expect(opened).toEqual([]);
  });

  it("routes a WebKit text-node link target through the OS browser", async () => {
    bridge.openExternal.mockClear();
    render(
      <HtmlViewer
        content="<p><a href='https://example.com/native'>Native target</a></p>"
        docPath="D:/site/current.html"
      />,
    );
    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    const doc = iframe.contentDocument!;
    doc.body.innerHTML = `<p><a href="https://example.com/native">Native target</a></p>`;
    const text = doc.querySelector("a")?.firstChild;
    expect(text).toBeTruthy();

    act(() => {
      text?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }),
      );
    });

    await waitFor(() =>
      expect(bridge.openExternal).toHaveBeenCalledWith("https://example.com/native"),
    );
  });

  it("rebinds link routing after same-document iframe load without duplicate handlers", async () => {
    bridge.openExternal.mockClear();
    render(
      <HtmlViewer
        content="<a href='https://example.com/rebound'>Rebound</a>"
        docPath="D:/site/current.html"
      />,
    );
    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    const doc = iframe.contentDocument!;
    doc.body.innerHTML = `<a href="https://example.com/rebound">Rebound</a>`;
    iframe.dispatchEvent(new Event("load"));
    iframe.dispatchEvent(new Event("load"));

    act(() => {
      doc
        .querySelector("a")
        ?.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }),
        );
    });

    await waitFor(() =>
      expect(bridge.openExternal).toHaveBeenCalledWith("https://example.com/rebound"),
    );
    expect(bridge.openExternal).toHaveBeenCalledTimes(1);
  });

  it("reports clicked text for safe-mode source inspect", async () => {
    const onInspectTarget = vi.fn();
    render(
      <HtmlViewer
        content="<main><h1 id='hero'>Driver</h1></main>"
        inspectActive
        onInspectTarget={onInspectTarget}
      />,
    );

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    const doc = iframe.contentDocument!;
    doc.body.innerHTML = `<main><h1 id="hero">Driver</h1></main>`;

    act(() => {
      doc
        .querySelector("h1")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });

    expect(onInspectTarget).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Driver", tagName: "h1", id: "hero" }),
    );
  });

  it("opens ViewRight's source menu on Shift+right-clicked rendered text", async () => {
    const onInspectMenu = vi.fn();
    render(
      <HtmlViewer content="<main><h1 id='hero'>Driver</h1></main>" onInspectMenu={onInspectMenu} />,
    );

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    const doc = iframe.contentDocument!;
    doc.body.innerHTML = `<main><h1 id="hero">Driver</h1></main>`;

    act(() => {
      doc.querySelector("h1")?.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: 20,
          clientY: 30,
          shiftKey: true,
        }),
      );
    });

    expect(onInspectMenu).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Driver", tagName: "h1", id: "hero" }),
      expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }),
    );
  });

  it("leaves plain iframe right-click native for exact-node Inspect Element", async () => {
    const onInspectMenu = vi.fn();
    render(<HtmlViewer content="<h1>Driver</h1>" onInspectMenu={onInspectMenu} />);
    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    const target = iframe.contentDocument!.querySelector("h1")!;
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });

    act(() => target.dispatchEvent(event));

    expect(event.defaultPrevented).toBe(false);
    expect(onInspectMenu).not.toHaveBeenCalled();
  });

  it("publishes user double-click edit requests without geometry intents", async () => {
    const onSafeBlockTarget = vi.fn();
    render(
      <HtmlViewer
        content="<p>Editable block</p>"
        docPath="D:\\site\\index.html"
        onSafeBlockTarget={onSafeBlockTarget}
      />,
    );

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    iframe.contentDocument!.body.innerHTML = "<p>Editable block</p>";
    const paragraph = iframe.contentDocument!.querySelector("p")!;
    act(() => paragraph.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));

    expect(onSafeBlockTarget).toHaveBeenCalledWith(expect.objectContaining({ tagName: "p" }));
  });

  it("publishes one edit request when native WebKit emits click detail two without dblclick", async () => {
    const onSafeBlockTarget = vi.fn();
    render(
      <HtmlViewer
        content="<h1 class='hero'>Editable heading</h1>"
        docPath="D:\\site\\index.html"
        onSafeBlockTarget={onSafeBlockTarget}
      />,
    );

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    const heading = iframe.contentDocument!.querySelector("h1.hero")!;
    act(() => {
      heading.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
    });

    expect(onSafeBlockTarget).toHaveBeenCalledTimes(1);
    expect(onSafeBlockTarget).toHaveBeenCalledWith(
      expect.objectContaining({ tagName: "h1", text: "Editable heading", classNames: ["hero"] }),
    );
  });

  it("opens the authored block when WebKit reports a text-node double-click target", async () => {
    const onSafeBlockTarget = vi.fn();
    render(
      <HtmlViewer
        content="<h1 class='hero'>Editable heading</h1>"
        docPath="D:\\site\\index.html"
        onSafeBlockTarget={onSafeBlockTarget}
      />,
    );

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    const text = iframe.contentDocument!.querySelector("h1.hero")?.firstChild;
    expect(text).toBeTruthy();
    act(() => {
      text?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });

    await waitFor(() =>
      expect(onSafeBlockTarget).toHaveBeenCalledWith(
        expect.objectContaining({ tagName: "h1", text: "Editable heading" }),
      ),
    );
    expect(onSafeBlockTarget).toHaveBeenCalledTimes(1);
  });

  it("rebinds double-click after same-wrapper srcdoc document replacement", async () => {
    const onSafeBlockTarget = vi.fn();
    render(
      <HtmlViewer
        content="<p>First block</p>"
        docPath="D:\\site\\index.html"
        onSafeBlockTarget={onSafeBlockTarget}
      />,
    );

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.documentElement).toBeTruthy());
    const doc = iframe.contentDocument!;
    const originalRoot = doc.documentElement;
    doc.open();
    doc.write("<html><head></head><body><p>Replacement block</p></body></html>");
    doc.close();
    expect(doc.documentElement).not.toBe(originalRoot);
    iframe.setAttribute("srcdoc", "<p>Replacement block</p>");
    await waitFor(() => expect(doc.querySelector("p")?.textContent).toBe("Replacement block"));

    act(() => {
      doc.querySelector("p")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });

    await waitFor(() =>
      expect(onSafeBlockTarget).toHaveBeenCalledWith(
        expect.objectContaining({ tagName: "p", text: "Replacement block" }),
      ),
    );
  });

  it("captures H1 double-clicks from the replacement document root", async () => {
    const onSafeBlockTarget = vi.fn();
    render(
      <HtmlViewer
        content="<h1 class='hero'>First heading</h1>"
        docPath="D:\\site\\index.html"
        onSafeBlockTarget={onSafeBlockTarget}
      />,
    );

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.documentElement).toBeTruthy());
    const doc = iframe.contentDocument!;
    doc.open();
    doc.write("<html><head></head><body><h1 class='hero'>Replacement heading</h1></body></html>");
    doc.close();
    iframe.setAttribute("srcdoc", "<h1 class='hero'>Replacement heading</h1>");
    await waitFor(() =>
      expect(doc.querySelector("h1.hero")?.textContent).toBe("Replacement heading"),
    );

    act(() => {
      doc.querySelector("h1.hero")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });

    await waitFor(() =>
      expect(onSafeBlockTarget).toHaveBeenCalledWith(
        expect.objectContaining({
          tagName: "h1",
          text: "Replacement heading",
          classNames: ["hero"],
        }),
      ),
    );
    expect(onSafeBlockTarget).toHaveBeenCalledTimes(1);
  });

  it("inspects the text under the pointer even when other rendered text is selected", async () => {
    const onInspectMenu = vi.fn();
    render(
      <HtmlViewer
        content="<main><p id='selected'>Selected copy text</p><h1 id='hero'>Driver</h1></main>"
        onInspectMenu={onInspectMenu}
      />,
    );

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    const doc = iframe.contentDocument!;
    doc.body.innerHTML = `<main><p id="selected">Selected copy text</p><h1 id="hero">Driver</h1></main>`;
    Object.defineProperty(doc, "elementFromPoint", {
      configurable: true,
      value: vi.fn(() => doc.getElementById("hero")),
    });
    const selectionRange = doc.createRange();
    selectionRange.selectNodeContents(doc.getElementById("selected")!);
    iframe.contentWindow?.getSelection()?.removeAllRanges();
    iframe.contentWindow?.getSelection()?.addRange(selectionRange);

    act(() => {
      doc.querySelector("h1")?.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: 20,
          clientY: 30,
          shiftKey: true,
        }),
      );
    });

    expect(onInspectMenu).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Driver",
        selectedText: "Selected copy text",
        tagName: "h1",
        id: "hero",
      }),
      expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }),
    );
  });
});
