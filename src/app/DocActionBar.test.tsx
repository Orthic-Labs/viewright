// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { DocumentModeControls, documentMenuCommands } from "./DocActionBar";
import type { DocxMenuApi } from "../documents/docx/menuApi";
import { DocStatsPill } from "./shell/DocStatsPill";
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

// The status bar was replaced by a floating stats pill; it keeps the render-isolation guarantee:
// counts come from the pill's OWN live-edit subscription, not from a prop App re-renders.
describe("DocStatsPill live edit subscription", () => {
  const doc = {
    path: "/t/a.md",
    displayName: "a",
    format: "md",
    content: "one two",
  } as LoadedDocument;

  it("recomputes the word count from the live store value, not a prop", () => {
    const store = makeStore({ "/t/a.md": "one two" });
    render(
      <DocStatsPill
        doc={doc}
        subscribeEdits={store.subscribeEdits}
        getEditSnapshot={store.getEditSnapshot}
      />,
    );
    expect(screen.getByText("2 words")).toBeInTheDocument();

    act(() => store.set("/t/a.md", "one two three")); // simulate a keystroke flush
    expect(screen.getByText("3 words")).toBeInTheDocument();
  });

  it("cycles words, characters and reading time on click", () => {
    const store = makeStore({ "/t/a.md": "one two" });
    render(
      <DocStatsPill
        doc={doc}
        subscribeEdits={store.subscribeEdits}
        getEditSnapshot={store.getEditSnapshot}
      />,
    );
    fireEvent.click(screen.getByText("2 words"));
    expect(screen.getByText("7 chars")).toBeInTheDocument();
    fireEvent.click(screen.getByText("7 chars"));
    expect(screen.getByText("~1 min read")).toBeInTheDocument();
    fireEvent.click(screen.getByText("~1 min read"));
    expect(screen.getByText("2 words")).toBeInTheDocument();
  });

  it("renders nothing for formats without text statistics", () => {
    const store = makeStore({});
    const { container } = render(
      <DocStatsPill
        doc={{ ...doc, path: "/t/a.pdf", format: "pdf" } as LoadedDocument}
        subscribeEdits={store.subscribeEdits}
        getEditSnapshot={store.getEditSnapshot}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

// macOS moves the in-window document menus into the system menu bar; these are the commands it
// enables for each document (everything else stays greyed out).
describe("documentMenuCommands (macOS menu bar)", () => {
  const base = {
    view: "preview" as const,
    onChangeView: vi.fn(),
    spellcheck: true,
    wordWrap: false,
    toggleSpellcheck: vi.fn(),
    toggleWordWrap: vi.fn(),
  };
  const ids = (doc: Partial<LoadedDocument>, extra: Record<string, unknown> = {}) =>
    documentMenuCommands({
      ...base,
      doc: { path: "/t/x", displayName: "x", content: "", ...doc } as LoadedDocument,
      ...extra,
    }).map((c) => (c.checked ? `${c.id}*` : c.id));

  it("offers Word formatting and inserts only while editing", () => {
    const docxMenu = {} as DocxMenuApi;
    expect(ids({ format: "docx" }, { docxMenu, readOnly: true })).toEqual(["page-setup"]);
    expect(ids({ format: "docx" }, { docxMenu })).toEqual(
      expect.arrayContaining(["bold", "clear-formatting", "insert-table", "insert-toc"]),
    );
  });

  it("offers view options with their current state for text formats", () => {
    // Editing Markdown also enables the Format/Insert menus that drive the editor.
    expect(ids({ format: "md" })).toEqual([
      "bold",
      "italic",
      "strikethrough",
      "insert-link",
      "insert-table",
      "insert-image",
      "view-raw-source",
      "spellcheck*",
      "word-wrap",
    ]);
    expect(ids({ format: "md" }, { readOnly: true })).toEqual(["spellcheck*", "word-wrap"]);
    expect(ids({ format: "html" }, { view: "interactive" })).toEqual(
      expect.arrayContaining(["view-interactive*", "view-safe"]),
    );
  });

  it("offers external image editing for images and nothing for web previews", () => {
    expect(ids({ format: "image" }, { onEditImageExternal: vi.fn() })).toEqual([
      "edit-image-external",
    ]);
    expect(ids({ format: "web" })).toEqual([]);
  });

  it("forwards Markdown Format commands to the editor", () => {
    const seen: string[] = [];
    const listener = (e: Event) => seen.push((e as CustomEvent<string>).detail);
    window.addEventListener("viewright:markdown-format", listener);
    const commands = documentMenuCommands({
      ...base,
      doc: { path: "/t/x.md", displayName: "x", content: "", format: "md" } as LoadedDocument,
    });
    commands.find((c) => c.id === "bold")?.run();
    window.removeEventListener("viewright:markdown-format", listener);
    expect(seen).toEqual(["bold"]);
  });
});
