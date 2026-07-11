// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { DocumentBottomBar } from "./DocActionBar";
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

describe("DocumentBottomBar live edit subscription", () => {
  const doc = { path: "/t/a.md", displayName: "a", format: "md", content: "one two" } as LoadedDocument;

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
    const doc = { path: "/t/a.md", displayName: "a", format: "md", content: "# Hi\n\nbody" } as LoadedDocument;

    bar(doc, "# Hi\n\nbody");
    const btn = screen.getByTitle("Copy the whole document to the clipboard");
    await act(async () => {
      btn.click();
    });
    expect(writeText).toHaveBeenCalledWith("# Hi\n\nbody");
    vi.unstubAllGlobals();
  });

  it("does not show the copy button on non-markdown formats", () => {
    const doc = { path: "/t/a.txt", displayName: "a", format: "txt", content: "plain" } as LoadedDocument;
    bar(doc, "plain");
    expect(screen.queryByTitle("Copy the whole document to the clipboard")).toBeNull();
  });
});

describe("DocumentBottomBar autosave control", () => {
  it("places an on/off autosave switch immediately before save", () => {
    const doc = { path: "/t/a.txt", displayName: "a", format: "txt", content: "plain" } as LoadedDocument;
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
    expect(screen.getByText("on", { exact: true })).toBeInTheDocument();
    const autoSave = screen.getByRole("switch", { name: "Autosave is on. Turn off." });
    const save = screen.getByRole("button", { name: "save" });
    expect(autoSave).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("button", { name: "on" })).toBeNull();
    expect(screen.queryByRole("button", { name: "off" })).toBeNull();
    expect(autoSave.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    autoSave.click();
    expect(onToggleAutoSave).toHaveBeenCalledOnce();
  });
});
