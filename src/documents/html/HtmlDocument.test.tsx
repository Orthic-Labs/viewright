// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlDocument } from "./HtmlDocument";
import { SettingsProvider } from "../../settings/settings";
import type { HtmlPageBuffer } from "../../app/useDocumentTabs";
import type { SearchProvider } from "../types";

const bridge = vi.hoisted(() => ({
  readDocument: vi.fn(async () => ({ content: "<p>nav</p>" })),
  grantRelativeFile: vi.fn(async () => null),
  openExternal: vi.fn(async () => {}),
  openFileDialog: vi.fn(async () => null),
  readRelativeAsset: vi.fn(async () => null),
  readRelativeScript: vi.fn(async () => null),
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
  ...overrides,
});

// HtmlDocument reads useSettings (for the theme key), so every render needs the provider.
const renderHtml = (overrides: Overrides = {}) =>
  render(
    <SettingsProvider>
      <HtmlDocument {...makeProps(overrides)} />
    </SettingsProvider>,
  );

describe("HtmlDocument modes", () => {
  // SECURITY INVARIANT: Interactive runs scripts, so it MUST be an opaque origin — allow-scripts
  // WITHOUT allow-same-origin. If a future change adds allow-same-origin, the script could reach the
  // parent/app and the no-network confinement breaks. This guard fails loud if that ever happens.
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
});

describe("HtmlDocument source drawer", () => {
  it("is closed by default and opens an editable textarea for the entry page", async () => {
    renderHtml();
    expect(screen.queryByRole("textbox")).toBeNull(); // drawer closed → no editor
    fireEvent.click(screen.getByRole("button", { name: "Toggle source" }));
    const ta = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    expect(ta).not.toHaveAttribute("readonly");
    expect(ta.value).toBe("<h1>Hi</h1>");
  });

  it("editing the drawer routes to onChange for the entry page", async () => {
    const onChange = vi.fn();
    renderHtml({ onChange });
    fireEvent.click(screen.getByRole("button", { name: "Toggle source" }));
    const ta = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: "<h1>Edited</h1>" } });
    expect(onChange).toHaveBeenCalledWith("<h1>Edited</h1>");
  });

  it("disables Discard for a clean active page and enables it when dirty", async () => {
    const { unmount } = renderHtml({ dirtyPagePaths: [] });
    fireEvent.click(screen.getByRole("button", { name: "Toggle source" }));
    expect(await screen.findByText("discard")).toBeDisabled();
    unmount();

    renderHtml({ dirtyPagePaths: ["D:\\site\\index.html"] });
    fireEvent.click(screen.getByRole("button", { name: "Toggle source" }));
    expect(await screen.findByText("discard")).toBeEnabled();
  });
});

describe("HtmlDocument live preview (no save needed)", () => {
  // Mirrors App's entry round-trip: a keystroke calls onChange, App updates the shared text buffer,
  // and it flows straight back as the `text` prop. This is what makes the preview update live.
  function LiveEntryHarness({ onSavePage }: { onSavePage: () => void }) {
    const [text, setText] = useState("<h1>Hi</h1>");
    return (
      <SettingsProvider>
        <HtmlDocument {...makeProps({ text, onChange: setText, onSavePage })} />
      </SettingsProvider>
    );
  }

  it("rebuilds the interactive preview after a structural edit — without any save", async () => {
    const onSavePage = vi.fn();
    render(<LiveEntryHarness onSavePage={onSavePage} />);

    // Initial preview reflects the original source.
    await waitFor(() => {
      const f = screen.getByTitle("Interactive HTML preview") as HTMLIFrameElement;
      expect(f.getAttribute("srcdoc") ?? "").toContain("Hi");
    });

    // Edit in the source drawer; never press save.
    fireEvent.click(screen.getByRole("button", { name: "Toggle source" }));
    const ta = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: "<h1>Edited Live</h1>" } });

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
    fireEvent.click(screen.getByRole("button", { name: "Toggle source" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Toggle source" }));
    await screen.findByRole("textbox");
    // The RAW last call (including nulls) must be a source provider — a trailing null would mean the
    // preview provider's cleanup clobbered the drawer's source provider.
    await waitFor(() => expect(calls[calls.length - 1]).toBe("source"));
    expect(current).not.toBeNull();
    expect(current!.kind).toBe("source");
    // And that provider actually finds in the SOURCE text ("<h1>Hello</h1>" → "h1" appears twice).
    expect(current!.find("h1", { matchCase: false, wholeWord: false })).toEqual({ count: 2, activeIndex: 0 });
  });
});
