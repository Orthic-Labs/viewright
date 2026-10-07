// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import { documentMenuCommands } from "./DocActionBar";
import type { LoadedDocument } from "../documents/types";

// Document menus, view switches and autosave are covered in scripts/qa-chrome-e2e.mjs. The macOS
// menu-bar bridge only runs inside Tauri on macOS, so its command forwarding stays here.
describe("documentMenuCommands (macOS menu bar)", () => {
  const base = {
    view: "preview" as const,
    onChangeView: vi.fn(),
    spellcheck: true,
    wordWrap: false,
    toggleSpellcheck: vi.fn(),
    toggleWordWrap: vi.fn(),
  };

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
