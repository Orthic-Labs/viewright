// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MacPdfReadPane } from "./MacPdfReadPane";
import type { SearchProvider } from "../types";

const { invoke, listen } = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
let keyListener: ((event: unknown) => void) | undefined;

vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ label: "main" }) }));

const state = () => ({
  owner: "ignored-by-test",
  page: 1,
  numPages: 3,
  scale: 1,
  fit: null,
  rotation: 0,
  panel: null,
  locked: false,
  hasOutline: false,
  outline: [],
});

describe("MacPdfReadPane", () => {
  beforeEach(() => {
    keyListener = undefined;
    invoke.mockImplementation(async (command: string, args: { owner?: string }) => {
      if (command === "native_pdf_print") return true;
      if (command === "native_pdf_close") return undefined;
      return { ...state(), owner: args.owner ?? "owner" };
    });
    listen.mockImplementation(async (name: string, handler: unknown) => {
      if (name === "viewright:native-pdf-key") keyListener = handler as (event: unknown) => void;
      return vi.fn();
    });
  });

  afterEach(() => {
    cleanup();
    document.documentElement.style.removeProperty("--reader-surface-rgb");
    vi.clearAllMocks();
  });

  it("passes reader RGB to native open and follows theme mutations", async () => {
    document.documentElement.style.setProperty("--reader-surface-rgb", "247 243 236");
    render(
      <MacPdfReadPane
        documentPath="/tmp/theme.pdf"
        onRequestEditing={vi.fn()}
        onRequestFallback={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        "native_pdf_open",
        expect.objectContaining({ readerRgb: [247, 243, 236] }),
      ),
    );

    document.documentElement.style.setProperty("--reader-surface-rgb", "16 19 26");
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        "native_pdf_update",
        expect.objectContaining({ readerRgb: [16, 19, 26] }),
      ),
    );
  });

  it("opens, suspends on pane cleanup, and registers native print/search only after load", async () => {
    const registerPrint = vi.fn();
    const registerSearchProvider = vi.fn();
    render(
      <StrictMode>
        <MacPdfReadPane
          documentPath="/tmp/read.pdf"
          registerPrint={registerPrint}
          registerSearchProvider={registerSearchProvider}
          onRequestEditing={vi.fn()}
          onRequestFallback={vi.fn()}
        />
      </StrictMode>,
    );
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("native_pdf_open", expect.anything()));
    await waitFor(() => expect(registerPrint).toHaveBeenLastCalledWith(expect.any(Function)));
    expect(registerSearchProvider).toHaveBeenLastCalledWith(expect.any(Object));
    cleanup();
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("native_pdf_suspend", expect.anything()),
    );
    expect(
      invoke.mock.calls.some(
        ([command, args]) => command === "native_pdf_close" && args?.reason === "terminal-close",
      ),
    ).toBe(false);
  });

  it("forwards search flags and ignores stale search responses", async () => {
    let provider: SearchProvider | null = null;
    const registerSearchProvider = vi.fn((next: SearchProvider | null) => {
      provider = next;
    });
    invoke.mockImplementation(async (command: string, args: { owner?: string; query?: string }) => {
      if (command === "native_pdf_find") {
        return { count: args.query === "first" ? 1 : 2, activeIndex: 0 };
      }
      if (command === "native_pdf_close") return undefined;
      return { ...state(), owner: args.owner ?? "owner" };
    });
    render(
      <MacPdfReadPane
        documentPath="/tmp/search.pdf"
        registerSearchProvider={registerSearchProvider}
        onRequestEditing={vi.fn()}
        onRequestFallback={vi.fn()}
      />,
    );
    await waitFor(() => expect(provider).toBeTruthy());
    const result = await provider?.find("first", { matchCase: true, wholeWord: true });
    expect(result).toEqual({ count: 1, activeIndex: 0 });
    expect(invoke).toHaveBeenCalledWith(
      "native_pdf_find",
      expect.objectContaining({ query: "first", matchCase: true, wholeWord: true }),
    );
  });

  it("keeps current page when an unchanged or cleared page field loses focus", async () => {
    const { getByRole } = render(
      <MacPdfReadPane
        documentPath="/tmp/page.pdf"
        onRequestEditing={vi.fn()}
        onRequestFallback={vi.fn()}
      />,
    );
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("native_pdf_open", expect.anything()));
    const input = getByRole("spinbutton", { name: "Page number" });
    fireEvent.blur(input);
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    await waitFor(() => expect(input).toHaveProperty("value", "1"));
    expect(
      invoke.mock.calls.filter(
        ([command, args]) => command === "native_pdf_update" && "page" in args,
      ),
    ).toEqual([]);
    fireEvent.change(input, { target: { value: "2" } });
    fireEvent.blur(input);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        "native_pdf_update",
        expect.objectContaining({ page: 2 }),
      ),
    );
  });

  it("does not dispatch native key events for inactive panes", async () => {
    const dispatch = vi.spyOn(window, "dispatchEvent");
    render(
      <MacPdfReadPane
        documentPath="/tmp/inactive.pdf"
        active={false}
        onRequestEditing={vi.fn()}
        onRequestFallback={vi.fn()}
      />,
    );
    await waitFor(() => expect(keyListener).toBeTypeOf("function"));
    keyListener?.({
      key: "n",
      code: "KeyN",
      metaKey: true,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
    });
    expect(dispatch).not.toHaveBeenCalled();
    dispatch.mockRestore();
  });

  it("restores selected thumbnails after a suspend and native reopen", async () => {
    document.documentElement.style.setProperty("--reader-surface-rgb", "247 243 236");
    let parkedPanel: "thumbs" | null = null;
    invoke.mockImplementation(async (command: string, args: { owner?: string; panel?: string }) => {
      if (command === "native_pdf_open") {
        return { ...state(), owner: args.owner ?? "owner", panel: parkedPanel };
      }
      if (command === "native_pdf_update" && args.panel) {
        parkedPanel = args.panel === "thumbs" ? "thumbs" : null;
      }
      if (command === "native_pdf_close" || command === "native_pdf_suspend") return undefined;
      return { ...state(), owner: args.owner ?? "owner", panel: parkedPanel };
    });
    const props = {
      documentPath: "/tmp/panel.pdf",
      onRequestEditing: vi.fn(),
      onRequestFallback: vi.fn(),
    };
    const view = render(<MacPdfReadPane {...props} />);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("native_pdf_open", expect.anything()));
    fireEvent.click(view.getByRole("button", { name: "Page thumbnails" }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        "native_pdf_update",
        expect.objectContaining({ panel: "thumbs" }),
      ),
    );
    view.rerender(<MacPdfReadPane {...props} active={false} />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("native_pdf_suspend", expect.anything()),
    );
    view.rerender(<MacPdfReadPane {...props} active />);
    await waitFor(() => {
      const panelUpdates = invoke.mock.calls.filter(
        ([command, args]) => command === "native_pdf_update" && args.panel === "thumbs",
      );
      expect(panelUpdates.length).toBeGreaterThanOrEqual(2);
    });
    const opens = invoke.mock.calls.filter(([command]) => command === "native_pdf_open");
    expect(opens.length).toBeGreaterThanOrEqual(2);
    expect(opens.at(-1)?.[1]).toEqual(expect.objectContaining({ readerRgb: [247, 243, 236] }));
  });

  it("applies panel state returned by a parked native reader", async () => {
    invoke.mockImplementation(async (command: string, args: { owner?: string }) => {
      if (command === "native_pdf_open")
        return { ...state(), owner: args.owner ?? "owner", panel: "thumbs" };
      if (command === "native_pdf_close" || command === "native_pdf_suspend") return undefined;
      return { ...state(), owner: args.owner ?? "owner" };
    });
    render(
      <MacPdfReadPane
        documentPath="/tmp/parked-panel.pdf"
        onRequestEditing={vi.fn()}
        onRequestFallback={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        "native_pdf_update",
        expect.objectContaining({ panel: "thumbs" }),
      ),
    );
  });

  it("keeps persisted thumbnails when expired native cache reopens with no panel", async () => {
    const onViewState = vi.fn();
    invoke.mockImplementation(async (command: string, args: { owner?: string; panel?: string }) => {
      if (command === "native_pdf_open") {
        return { ...state(), owner: args.owner ?? "owner", panel: null };
      }
      if (command === "native_pdf_close" || command === "native_pdf_suspend") return undefined;
      return { ...state(), owner: args.owner ?? "owner", panel: null };
    });
    render(
      <MacPdfReadPane
        documentPath="/tmp/expired-panel.pdf"
        initialView={{ pdfPanel: "thumbs" }}
        onViewState={onViewState}
        onRequestEditing={vi.fn()}
        onRequestFallback={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        "native_pdf_update",
        expect.objectContaining({ panel: "thumbs" }),
      ),
    );
    expect(onViewState).toHaveBeenLastCalledWith(expect.objectContaining({ pdfPanel: "thumbs" }));
  });

  it("preserves outline panel through native state updates", async () => {
    invoke.mockImplementation(async (command: string, args: { owner?: string; panel?: string }) => {
      if (command === "native_pdf_close" || command === "native_pdf_suspend") return undefined;
      return {
        ...state(),
        owner: args.owner ?? "owner",
        panel: args.panel === "outline" ? "outline" : null,
        hasOutline: true,
        outline: [{ title: "Chapter", page: 1, children: [] }],
      };
    });
    const onViewState = vi.fn();
    const view = render(
      <MacPdfReadPane
        documentPath="/tmp/outline-panel.pdf"
        onViewState={onViewState}
        onRequestEditing={vi.fn()}
        onRequestFallback={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(view.getByRole("button", { name: "Outline bookmarks" })).toBeTruthy(),
    );
    fireEvent.click(view.getByRole("button", { name: "Outline bookmarks" }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        "native_pdf_update",
        expect.objectContaining({ panel: "outline" }),
      ),
    );
    expect(onViewState).toHaveBeenLastCalledWith(expect.objectContaining({ pdfPanel: "outline" }));
    expect(
      view.getByRole("button", { name: "Outline bookmarks" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("releases old native ownership on document reload", async () => {
    const props = {
      onRequestEditing: vi.fn(),
      onRequestFallback: vi.fn(),
    };
    const view = render(<MacPdfReadPane {...props} documentPath="/tmp/old.pdf" />);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("native_pdf_open", expect.anything()));
    view.rerender(<MacPdfReadPane {...props} documentPath="/tmp/new.pdf" />);
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        "native_pdf_close",
        expect.objectContaining({ path: "/tmp/old.pdf", reason: "reload" }),
      ),
    );
    expect(invoke.mock.calls).not.toContainEqual([
      "native_pdf_suspend",
      expect.objectContaining({ path: "/tmp/old.pdf" }),
    ]);
  });

  it("exposes explicit editing and OCR actions from native reading toolbar", async () => {
    const onRequestEditing = vi.fn();
    const { getByRole } = render(
      <MacPdfReadPane
        documentPath="/tmp/actions.pdf"
        onRequestEditing={onRequestEditing}
        onRequestFallback={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(getByRole("button", { name: "Recognize text on this page" })).toBeTruthy(),
    );
    getByRole("button", { name: "Edit PDF text" }).click();
    await waitFor(() =>
      expect(onRequestEditing).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "text" }),
        expect.anything(),
      ),
    );
    cleanup();
    render(
      <MacPdfReadPane
        documentPath="/tmp/ocr-action.pdf"
        onRequestEditing={onRequestEditing}
        onRequestFallback={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(getByRole("button", { name: "Recognize text on this page" })).toBeTruthy(),
    );
    getByRole("button", { name: "Recognize text on this page" }).click();
    await waitFor(() =>
      expect(onRequestEditing).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "ocr" }),
        expect.anything(),
      ),
    );
  });
  it("ignores a native update failure arriving after editing closes its host", async () => {
    let rejectUpdate: ((error: Error) => void) | undefined;
    invoke.mockImplementation(async (command: string, args: { owner?: string; scale?: number }) => {
      if (command === "native_pdf_update" && args.scale !== undefined) {
        return new Promise((_resolve, reject) => {
          rejectUpdate = reject;
        });
      }
      if (command === "native_pdf_close") return undefined;
      return { ...state(), owner: args.owner ?? "owner" };
    });
    const onRequestEditing = vi.fn();
    const onRequestFallback = vi.fn();
    const { getByRole } = render(
      <MacPdfReadPane
        documentPath="/tmp/handoff.pdf"
        onRequestEditing={onRequestEditing}
        onRequestFallback={onRequestFallback}
      />,
    );
    await waitFor(() =>
      expect(getByRole("button", { name: "Recognize text on this page" })).toBeTruthy(),
    );
    fireEvent.click(getByRole("button", { name: "Zoom in" }));
    await waitFor(() => expect(rejectUpdate).toBeTruthy());
    fireEvent.click(getByRole("button", { name: "Edit PDF text" }));
    rejectUpdate?.(new Error("native PDF host is not open"));
    await waitFor(() => expect(onRequestEditing).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onRequestFallback).not.toHaveBeenCalled();
  });
  it("preserves requested editing action after a failed close & explicit retry", async () => {
    let failClose = true;
    invoke.mockImplementation(async (command: string, args: { owner?: string }) => {
      if (command === "native_pdf_close") {
        if (failClose) throw new Error("close interrupted");
        return undefined;
      }
      return { ...state(), owner: args.owner ?? "owner" };
    });
    const onRequestEditing = vi.fn();
    const onRequestFallback = vi.fn();
    const { getByRole, findByRole } = render(
      <MacPdfReadPane
        documentPath="/tmp/retry.pdf"
        onRequestEditing={onRequestEditing}
        onRequestFallback={onRequestFallback}
      />,
    );
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("native_pdf_open", expect.anything()));
    getByRole("button", { name: "Edit PDF text" }).click();
    expect((await findByRole("alert")).textContent).toContain("Couldn’t open PDF editing.");
    expect(onRequestFallback).not.toHaveBeenCalled();
    expect(onRequestEditing).not.toHaveBeenCalled();
    failClose = false;
    getByRole("button", { name: "Retry editing" }).click();
    await waitFor(() =>
      expect(onRequestEditing).toHaveBeenCalledWith({ kind: "text" }, expect.anything()),
    );
  });
});
