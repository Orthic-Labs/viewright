// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchProvider } from "../types";
import { SettingsProvider } from "../../settings/settings";
import { MarkdownSplitPane } from "./MarkdownSplitPane";

afterEach(() => cleanup());

describe("MarkdownSplitPane", () => {
  it("shows only the preview when the drawer is closed", () => {
    const calls: (SearchProvider | null)[] = [];
    const { container } = render(
      <SettingsProvider>
        <MarkdownSplitPane text="# Title" showSource={false} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={(p) => calls.push(p)} />
      </SettingsProvider>,
    );
    expect(container.querySelector("article")?.textContent).toContain("Title");
    expect(container.querySelector(".cm-editor")).not.toBeInTheDocument();
    // Find is owned by the preview while the drawer is closed.
    expect(calls.filter(Boolean).at(-1)?.kind).toBe("markdown-preview");
  });

  it("opens a source drawer (preview stays mounted) and hands find to the source editor", async () => {
    const calls: (SearchProvider | null)[] = [];
    const { container } = render(
      <SettingsProvider>
        <MarkdownSplitPane text="# Title" showSource onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={(provider) => calls.push(provider)} />
      </SettingsProvider>,
    );

    // The source editor is lazy (keeps md-open light); allow generous time for the chunk under a busy
    // full-suite run.
    await waitFor(() => expect(container.querySelector(".cm-editor")).toBeInTheDocument(), { timeout: 8000 });
    await waitFor(() => expect(calls.filter(Boolean).at(-1)?.kind).toBe("source"), { timeout: 8000 });
    expect(container.querySelector("article")?.textContent).toContain("Title"); // preview still mounted
  });

  it("can toggle the markdown source drawer between split and fullscreen", async () => {
    const { container } = render(
      <SettingsProvider>
        <MarkdownSplitPane text="# Title" showSource onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} />
      </SettingsProvider>,
    );

    expect(container.querySelector("article")).toBeInTheDocument();
    fireEvent.mouseDown(await screen.findByRole("button", { name: "Expand markdown source" }, { timeout: 8000 }));
    expect(container.querySelector("article")).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("button", { name: "Restore markdown split" }));
    expect(container.querySelector("article")).toBeInTheDocument();
  });

  it("shows source aids for outline, focus, and typewriter mode", async () => {
    render(
      <SettingsProvider>
        <MarkdownSplitPane text={"# Alpha\n\n## Beta"} showSource onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} />
      </SettingsProvider>,
    );

    expect(await screen.findByRole("button", { name: "Jump to heading" }, { timeout: 8000 })).toBeInTheDocument();
    const focus = screen.getByRole("button", { name: "Focus current source line" });
    const type = screen.getByRole("button", { name: "Typewriter source mode" });
    fireEvent.mouseDown(focus);
    fireEvent.mouseDown(type);

    expect(focus).toHaveAttribute("aria-pressed", "true");
    expect(type).toHaveAttribute("aria-pressed", "true");
  });
});
