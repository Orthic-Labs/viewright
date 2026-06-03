// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlViewer } from "./HtmlViewer";

const bridge = vi.hoisted(() => ({
  grantRelativeFile: vi.fn(async () => "D:/site/other.html"),
  openExternal: vi.fn(async () => {}),
  readRelativeAsset: vi.fn(async () => null),
}));

vi.mock("../../state/bridge", () => bridge);

afterEach(() => cleanup());

describe("HtmlViewer find bridge", () => {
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
    expect(screen.getByText("110%")).toBeTruthy();
  });

  it("registers a read-only HTML preview search provider", async () => {
    const registerSearchProvider = vi.fn();
    render(<HtmlViewer content="<p>Alpha beta.</p>" registerSearchProvider={registerSearchProvider} />);

    await waitFor(() => expect(registerSearchProvider).toHaveBeenCalledWith(expect.objectContaining({ kind: "html-preview", canReplace: false })));
  });

  it("keeps safe-mode relative navigation inside the original site root", async () => {
    const onOpenPath = vi.fn();
    render(<HtmlViewer content="<p>Subpage</p>" docPath="D:/site/pages/current.html" rootPath="D:/site/index.html" onOpenPath={onOpenPath} />);

    const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
    await waitFor(() => expect(iframe.contentDocument?.body).toBeTruthy());
    await waitFor(() => expect(iframe.contentDocument?.body).toBe(iframe.contentDocument?.body));

    const doc = iframe.contentDocument!;
    doc.body.innerHTML = `<a href="../other.html">Other</a>`;

    act(() => {
      doc.querySelector("a")?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });

    await waitFor(() => expect(bridge.grantRelativeFile).toHaveBeenCalledWith("D:/site/pages/current.html", "../other.html", "D:/site/index.html"));
    expect(onOpenPath).toHaveBeenCalledWith("D:/site/other.html");
  });
});
