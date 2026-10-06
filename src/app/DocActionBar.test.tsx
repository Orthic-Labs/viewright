// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { DocumentModeControls, documentMenuCommands } from "./DocActionBar";
import type { DocxMenuApi } from "../documents/docx/menuApi";
import { DocStatsPill } from "./shell/DocStatsPill";
import type { LoadedDocument } from "../documents/types";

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
  const _markdown = () =>
    ({ path: "/t/a.md", displayName: "a", format: "md", content: "# Live" }) as LoadedDocument;

  it("offers MDX Preview | Source", () => {
    const onChangeView = vi.fn();
    render(
      <DocumentModeControls
        doc={{ path: "/t/a.mdx", displayName: "a", format: "mdx", content: "# MDX" }}
        view="preview"
        onChangeView={onChangeView}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show MDX source" }));
    expect(onChangeView).toHaveBeenCalledWith("source");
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

describe("DocStatsPill save status", () => {
  const doc = { path: "/t/a.md", displayName: "a", format: "md", content: "one" } as LoadedDocument;
  const store = makeStore({ "/t/a.md": "one" });
  const status = (dirty: boolean, autoSave = false) => ({
    dirtyHint: dirty,
    isDirty: () => dirty,
    subscribeDirty: () => () => {},
    onSave: vi.fn(),
    autoSave,
    onToggleAutoSave: vi.fn(),
  });

  it("exposes autosave as a switch", () => {
    const s = status(false, true);
    render(
      <DocStatsPill
        doc={doc}
        subscribeEdits={store.subscribeEdits}
        getEditSnapshot={store.getEditSnapshot}
        status={s}
      />,
    );
    const toggle = screen.getByRole("switch", { name: /Autosave/ });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle);
    expect(s.onToggleAutoSave).toHaveBeenCalledOnce();
  });
});
