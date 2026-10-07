// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { TextEditor } from "./TxtEditor";

const printDocumentContent = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../../app/documentPrinting", () => ({ printDocumentContent }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  printDocumentContent.mockClear();
});

// Retained case: read-only reconfiguration has no user path (no caller passes readOnly).
describe("TextEditor CodeMirror source surface", () => {
  it("reconfigures read-only mode without recreating the EditorView", () => {
    const { container, rerender } = render(
      <SettingsProvider>
        <TextEditor
          text="alpha"
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    const editor = container.querySelector(".cm-editor");
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("contenteditable", "true");

    rerender(
      <SettingsProvider>
        <TextEditor
          text="alpha"
          readOnly
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBe(editor);
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("contenteditable", "false");
    expect(screen.getByLabelText("Source editor")).toHaveAttribute("spellcheck", "false");
  });
});
