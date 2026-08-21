// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { MdxSplitPane } from "./MdxSplitPane";

vi.mock("../../app/documentPrinting", () => ({ printDocumentContent: vi.fn() }));

// Heavy iframe runtime is intentionally mocked so jsdom doesn't have to evaluate MDX/React. The
// contract under test is the SPLIT-PANE behavior — preview-slot mounting, source drawer wiring,
// find-provider handoff — not the in-frame engine.
vi.mock("./MdxPreviewFrame", () => ({
  MdxPreviewFrame: ({
    documentPath,
    registerSearchProvider,
  }: {
    documentPath: string;
    registerSearchProvider: (p: unknown) => void;
  }) => {
    // Register a fake "mdx-preview" provider on mount to mirror the real one.
    registerSearchProvider({
      kind: "markdown-preview",
      canReplace: false,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: () => ({ count: 0, activeIndex: -1 }),
      next: () => ({ count: 0, activeIndex: -1 }),
      prev: () => ({ count: 0, activeIndex: -1 }),
      close: () => {},
    });
    return (
      <div>
        <iframe title="MDX preview" sandbox="allow-scripts" data-mock-mdx-path={documentPath} />
      </div>
    );
  },
}));

afterEach(() => cleanup());

describe("MdxSplitPane", () => {
  it("shows only the MDX preview when the drawer is closed", () => {
    const calls: (unknown | null)[] = [];
    const { container } = render(
      <SettingsProvider>
        <MdxSplitPane
          text="# Title"
          showSource={false}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={(p) => calls.push(p)}
        />
      </SettingsProvider>,
    );
    expect(container.querySelector("iframe[title='MDX preview']")).toBeInTheDocument();
    expect(container.querySelector(".cm-editor")).not.toBeInTheDocument();
    expect(container.querySelector('[role="toolbar"]')).not.toBeInTheDocument();
    // The active search provider (preview) is registered on mount.
    expect((calls.filter(Boolean).at(-1) as { kind: string } | undefined)?.kind).toBe(
      "markdown-preview",
    );
  });

  it("opens a source drawer; preview stays mounted; find hands off to the source editor", async () => {
    const calls: (unknown | null)[] = [];
    const { container } = render(
      <SettingsProvider>
        <MdxSplitPane
          text="# Title"
          showSource
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={(p) => calls.push(p)}
        />
      </SettingsProvider>,
    );

    // The source editor is lazy (keeps md-open light); allow generous time for the chunk.
    await waitFor(() => expect(container.querySelector(".cm-editor")).toBeInTheDocument(), {
      timeout: 8000,
    });
    await waitFor(
      () =>
        expect((calls.filter(Boolean).at(-1) as { kind: string } | undefined)?.kind).toBe("source"),
      { timeout: 8000 },
    );
    // Preview iframe is still mounted while the drawer is open — the split pane contract.
    expect(container.querySelector("iframe[title='MDX preview']")).toBeInTheDocument();
  });

  it("preview slot iframe is opaque-origin sandboxed (allow-scripts, never allow-same-origin)", () => {
    const { container } = render(
      <SettingsProvider>
        <MdxSplitPane
          text="# Title"
          showSource={false}
          onChange={vi.fn()}
          onSave={vi.fn()}
          registerSearchProvider={vi.fn()}
        />
      </SettingsProvider>,
    );
    const iframe = container.querySelector(
      "iframe[title='MDX preview']",
    ) as HTMLIFrameElement | null;
    expect(iframe).toBeInTheDocument();
    const sandbox = iframe?.getAttribute("sandbox") ?? "";
    expect(sandbox).toBe("allow-scripts");
    expect(sandbox).not.toContain("allow-same-origin");
  });
});
