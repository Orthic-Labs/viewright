// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlViewer } from "./HtmlViewer";
import { getHtmlResourceCounters, resetHtmlResourceCounters } from "./htmlResourceLifecycle";

const bridge = vi.hoisted(() => ({
  grantRelativeFile: vi.fn(async () => "D:/site/other.html"),
  openExternal: vi.fn(async () => {}),
  readRelativeAsset: vi.fn(async () => null),
}));

vi.mock("../../state/tauriBridge", () => bridge);

afterEach(() => cleanup());

describe("HtmlViewer find bridge", () => {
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

    await waitFor(() => expect(bridge.openExternal).toHaveBeenCalledWith("https://example.com/docs"));
    window.removeEventListener("viewright:open-url-tab", on);
    expect(opened).toEqual([]);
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

  it("opens a Chrome-style inspect menu on right-clicked rendered text", async () => {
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
        }),
      );
    });

    expect(onInspectMenu).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Driver", tagName: "h1", id: "hero" }),
      expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }),
    );
  });

  it("labels user double-clicks as open intents so observer geometry cannot reopen editors", async () => {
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

    expect(onSafeBlockTarget).toHaveBeenCalledWith(
      expect.objectContaining({ tagName: "p" }),
      "open",
    );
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
