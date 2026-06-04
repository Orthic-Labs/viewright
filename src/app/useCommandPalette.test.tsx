// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCommandPalette } from "./useCommandPalette";
import type { Settings } from "../settings/settings";
import type { LoadedDocument } from "../documents/types";

const settings = {
  themeId: "viewright-paper",
  customPrimary: null,
  customSecondary: null,
  fontFamily: "source-serif",
  fontSizePx: 16,
  lineHeight: 1.7,
  wordWrap: true,
  spellcheck: true,
  contrast: "normal",
  diagnostics: true,
  brandDefaultMigrated: true,
} satisfies Settings;

function Harness({ active = null }: { active?: LoadedDocument | null }) {
  const items = useCommandPalette({
    openDocs: [],
    recents: [],
    active,
    activeEditable: active ? true : false,
    titleFor: (doc) => doc.displayName,
    activate: vi.fn(),
    openRecent: vi.fn(),
    newDocument: vi.fn(),
    onOpenDialog: vi.fn(),
    onOpenUrl: vi.fn(),
    onSave: vi.fn(),
    onSaveAs: vi.fn(),
    onPrint: vi.fn(),
    docxMenu: null,
    onChangeView: vi.fn(),
    settings,
    update: vi.fn(),
    openSettings: vi.fn(),
    reopenClosed: vi.fn(),
    showHelp: vi.fn(),
    copyContents: active ? vi.fn() : null,
  });
  return (
    <ul>
      {items.map((it) => (
        <li key={it.id}>{it.label}</li>
      ))}
    </ul>
  );
}

afterEach(() => cleanup());

describe("useCommandPalette", () => {
  it("exposes Open URL", () => {
    render(<Harness />);
    expect(screen.getByText("Open URL…")).toBeInTheDocument();
  });

  it("exposes Reopen closed tab and Keyboard shortcuts", () => {
    render(<Harness />);
    expect(screen.getByText("Reopen closed tab")).toBeInTheDocument();
    expect(screen.getByText("Keyboard shortcuts")).toBeInTheDocument();
  });

  it("offers Copy document contents only for text-like docs", () => {
    const { rerender } = render(<Harness active={{ path: "/tmp/notes.md", displayName: "notes.md", format: "md", content: "# hi" }} />);
    expect(screen.getByText("Copy document contents")).toBeInTheDocument();
    rerender(<Harness />);
    expect(screen.queryByText("Copy document contents")).not.toBeInTheDocument();
  });

  it("exposes DOCX Save As and Print", () => {
    render(<Harness active={{ path: "/tmp/report.docx", displayName: "report.docx", format: "docx", content: "" }} />);
    expect(screen.getByText("Save As…")).toBeInTheDocument();
    expect(screen.getByText("Print")).toBeInTheDocument();
  });
});
