// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { DocumentBottomBar, DocumentModeControls } from "./DocActionBar";
import type { LoadedDocument } from "../documents/types";

// The authoritative behavior test for render isolation: the bar recomputes word-count + dirty from its
// OWN live-edit subscription (a keystroke flush), not from a prop App passes down — so App never has to
// re-render on a keystroke. App-level render-count is a weaker manual/DevTools confirmation (see plan).
function makeStore(initial: Record<string, string>) {
  const vals = { ...initial };
  const subs = new Map<string, Set<() => void>>();
  return {
    subscribeEdits: (p: string, cb: () => void) => {
      const s = subs.get(p) ?? new Set<() => void>();
      s.add(cb);
      subs.set(p, s);
      return () => s.delete(cb);
    },
    getEditSnapshot: (p: string) => vals[p],
    set: (p: string, t: string) => {
      vals[p] = t;
      subs.get(p)?.forEach((cb) => cb());
    },
  };
}

afterEach(() => cleanup());

describe("DocumentModeControls Markdown source fallback", () => {
  const markdown = () =>
    ({ path: "/t/a.md", displayName: "a", format: "md", content: "# Live" }) as LoadedDocument;

  it("uses one accessible source fallback control for the live Markdown editor", () => {
    const onChangeView = vi.fn();
    const { rerender } = render(
      <DocumentModeControls doc={markdown()} view="preview" onChangeView={onChangeView} />,
    );

    const openSource = screen.getByRole("button", { name: "Open raw Markdown source" });
    expect(openSource).toHaveTextContent("source");
    expect(openSource).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: "preview" })).toBeNull();
    openSource.click();
    expect(onChangeView).toHaveBeenCalledWith("source");

    rerender(<DocumentModeControls doc={markdown()} view="source" onChangeView={onChangeView} />);
    const returnToEditor = screen.getByRole("button", { name: "Return to live Markdown editor" });
    expect(returnToEditor).toHaveTextContent("editor");
    expect(returnToEditor).toHaveAttribute("aria-pressed", "true");
    returnToEditor.click();
    expect(onChangeView).toHaveBeenLastCalledWith("preview");
  });

  it("leaves MDX preview/source controls unchanged", () => {
    const onChangeView = vi.fn();
    render(
      <DocumentModeControls
        doc={{ path: "/t/a.mdx", displayName: "a", format: "mdx", content: "# MDX" }}
        view="preview"
        onChangeView={onChangeView}
      />,
    );

    expect(screen.getByRole("button", { name: "preview" })).toBeInTheDocument();
    const switcher = screen.getByRole("switch", { name: /View — currently preview/ });
    switcher.click();
    expect(onChangeView).toHaveBeenCalledWith("source");
  });
});

describe("DocumentBottomBar live edit subscription", () => {
  const doc = {
    path: "/t/a.md",
    displayName: "a",
    format: "md",
    content: "one two",
  } as LoadedDocument;

  it("recomputes word count + dirty from the live store value, not a prop", () => {
    const store = makeStore({ "/t/a.md": "one two" });
    render(
      <DocumentBottomBar
        doc={doc}
        isDirty={(d) => (store.getEditSnapshot(d.path) ?? d.content) !== d.content}
        subscribeEdits={store.subscribeEdits}
        getEditSnapshot={store.getEditSnapshot}
        nonTextDirty={false}
        onSave={vi.fn()}
        onClose={vi.fn()}
        docxMenu={null}
      />,
    );
    expect(screen.getByText(/2 words/)).toBeInTheDocument();
    expect(screen.queryByText("unsaved")).toBeNull();

    act(() => store.set("/t/a.md", "one two three")); // simulate a keystroke flush
    expect(screen.getByText(/3 words/)).toBeInTheDocument();
    expect(screen.getByText("unsaved")).toBeInTheDocument();
  });
});

// Regression: the bar is a 3-track grid whose groups had no clipping, so at narrow widths the
// centre reading-stats spilled out of their track and painted over "unsaved"/the autosave switch —
// visibly garbled text at ~700px of bar width, which a half-screen window hits. Fixed by clipping
// each group and dropping the decorative stats first, via CONTAINER queries (the bar's width
// depends on the sidebar's collapsed state, not just the window's). jsdom applies no stylesheet, so
// this asserts the mechanism is wired rather than the computed layout; the rendered result is
// covered by the browser QA screenshots.
describe("DocumentBottomBar narrow-width layout", () => {
  it("clips each group and sheds the decorative stats before the actions", () => {
    const doc = {
      path: "/n.md",
      displayName: "n.md",
      format: "md",
      content: "hi there",
    } as LoadedDocument;
    const store = makeStore({ [doc.path]: "hi there" });
    const { container } = render(
      <DocumentBottomBar
        doc={doc}
        isDirty={() => true}
        subscribeEdits={store.subscribeEdits}
        getEditSnapshot={store.getEditSnapshot}
        nonTextDirty={false}
        onSave={vi.fn()}
        onClose={vi.fn()}
        docxMenu={null}
      />,
    );

    const bar = container.firstElementChild as HTMLElement;
    // Responds to its OWN width, not the viewport.
    expect(bar.className).toContain("@container");
    // Every grid track clips instead of spilling into its neighbour.
    for (const group of Array.from(bar.children)) {
      expect(group.className).toContain("min-w-0");
      expect(group.className).toContain("overflow-hidden");
    }
    // The stats group is hidden until the bar is wide enough to hold it alongside the actions.
    const stats = screen.getByText("8 chars").parentElement as HTMLElement;
    expect(stats.className).toContain("hidden");
    expect(stats.className).toContain("@2xl:flex");
    // Actions are never width-gated — they must survive at any size.
    expect(screen.getByRole("button", { name: "close" }).className).not.toContain("hidden");
  });
});

describe("DocumentBottomBar copy-contents button", () => {
  const bar = (doc: LoadedDocument, text: string) => {
    const store = makeStore({ [doc.path]: text });
    return render(
      <DocumentBottomBar
        doc={doc}
        isDirty={() => false}
        subscribeEdits={store.subscribeEdits}
        getEditSnapshot={store.getEditSnapshot}
        nonTextDirty={false}
        onSave={vi.fn()}
        onClose={vi.fn()}
        docxMenu={null}
      />,
    );
  };

  it("shows a copy button on markdown that writes the live document text", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const doc = {
      path: "/t/a.md",
      displayName: "a",
      format: "md",
      content: "# Hi\n\nbody",
    } as LoadedDocument;

    bar(doc, "# Hi\n\nbody");
    const btn = screen.getByTitle("Copy the whole document to the clipboard");
    await act(async () => {
      btn.click();
    });
    expect(writeText).toHaveBeenCalledWith("# Hi\n\nbody");
    vi.unstubAllGlobals();
  });

  it("does not show the copy button on non-markdown formats", () => {
    const doc = {
      path: "/t/a.txt",
      displayName: "a",
      format: "txt",
      content: "plain",
    } as LoadedDocument;
    bar(doc, "plain");
    expect(screen.queryByTitle("Copy the whole document to the clipboard")).toBeNull();
  });
});

describe("DocumentBottomBar autosave control", () => {
  it("places a conventional autosave switch immediately before save", () => {
    const doc = {
      path: "/t/a.txt",
      displayName: "a",
      format: "txt",
      content: "plain",
    } as LoadedDocument;
    const store = makeStore({ [doc.path]: doc.content });
    const onToggleAutoSave = vi.fn();
    render(
      <DocumentBottomBar
        doc={doc}
        isDirty={() => false}
        subscribeEdits={store.subscribeEdits}
        getEditSnapshot={store.getEditSnapshot}
        nonTextDirty={false}
        onSave={vi.fn()}
        autoSave
        onToggleAutoSave={onToggleAutoSave}
        onClose={vi.fn()}
        docxMenu={null}
      />,
    );

    expect(screen.getByText("autosave", { exact: true })).toBeInTheDocument();
    const autoSave = screen.getByRole("switch", { name: "Autosave is on. Turn off." });
    const save = screen.getByRole("button", { name: "save" });
    expect(autoSave).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByText("on", { exact: true })).toBeNull();
    expect(screen.queryByText("off", { exact: true })).toBeNull();
    expect(screen.queryByRole("button", { name: "on" })).toBeNull();
    expect(screen.queryByRole("button", { name: "off" })).toBeNull();
    expect(autoSave.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    autoSave.click();
    expect(onToggleAutoSave).toHaveBeenCalledOnce();
  });
});
