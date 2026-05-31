// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCommandPalette } from "./useCommandPalette";
import type { Settings } from "../settings/settings";

function Harness() {
  const items = useCommandPalette({
    openDocs: [],
    recents: [],
    active: null,
    activeEditable: false,
    titleFor: (doc) => doc.displayName,
    activate: vi.fn(),
    openRecent: vi.fn(),
    newDocument: vi.fn(),
    onOpenDialog: vi.fn(),
    onOpenUrl: vi.fn(),
    onSave: vi.fn(),
    onSaveAs: vi.fn(),
    onPrint: vi.fn(),
    onChangeView: vi.fn(),
    settings: {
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
    } satisfies Settings,
    update: vi.fn(),
    openSettings: vi.fn(),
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
});
