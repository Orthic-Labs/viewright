// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlViewer } from "./HtmlViewer";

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

  it("registers a read-only HTML preview search provider", async () => {
    const registerSearchProvider = vi.fn();
    render(<HtmlViewer content="<p>Alpha beta.</p>" registerSearchProvider={registerSearchProvider} />);

    await waitFor(() => expect(registerSearchProvider).toHaveBeenCalledWith(expect.objectContaining({ kind: "html-preview", canReplace: false })));
  });
});
