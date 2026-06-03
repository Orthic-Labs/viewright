// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../documents/types";
import { useGlobalShortcuts } from "./useGlobalShortcuts";

const activeHtml: LoadedDocument = {
  path: "/test/page.html",
  displayName: "page.html",
  format: "html",
  content: "<p>hello</p>",
};

function Harness({ openFind }: { openFind: (replace: boolean) => void }) {
  useGlobalShortcuts({
    active: activeHtml,
    activeEditable: true,
    searchProvider: null,
    canOpenFind: true,
    docxMenu: null,
    newDocument: vi.fn(),
    onOpenDialog: vi.fn(),
    onPrint: vi.fn(),
    onSave: vi.fn(),
    onSaveAs: vi.fn(),
    requestClose: vi.fn(),
    togglePalette: vi.fn(),
    openFind,
    onHtmlSaveShortcut: vi.fn(),
  });
  return null;
}

afterEach(() => cleanup());

describe("useGlobalShortcuts", () => {
  it("opens find for a searchable viewer even while its provider is still registering", () => {
    const openFind = vi.fn();
    render(<Harness openFind={openFind} />);

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "f", ctrlKey: true, bubbles: true }));
    });

    expect(openFind).toHaveBeenCalledWith(false);
  });
});
