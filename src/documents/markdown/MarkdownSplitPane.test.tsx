// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchProvider } from "../types";
import { SettingsProvider } from "../../settings/settings";
import { MarkdownSplitPane } from "./MarkdownSplitPane";

afterEach(() => cleanup());

describe("MarkdownSplitPane", () => {
  it("opens a source drawer on the right and hands find to the source editor", async () => {
    const calls: (SearchProvider | null)[] = [];
    const { container } = render(
      <SettingsProvider>
        <MarkdownSplitPane
          text="# Title\n\nPreview body"
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={(provider) => calls.push(provider)}
        />
      </SettingsProvider>,
    );

    await waitFor(() => expect(calls.filter(Boolean).at(-1)?.kind).toBe("source"));
    expect(screen.queryByRole("button", { name: "Find preview" })).not.toBeInTheDocument();
    expect(container.querySelector("article")?.textContent).toContain("Title");
    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
  });

  it("can toggle the markdown source drawer between split and fullscreen", async () => {
    const { container } = render(
      <SettingsProvider>
        <MarkdownSplitPane text="# Title\n\nPreview body" onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} />
      </SettingsProvider>,
    );

    expect(container.querySelector("article")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Expand markdown source" }));
    expect(container.querySelector("article")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore markdown split" }));
    expect(container.querySelector("article")).toBeInTheDocument();
  });
});
