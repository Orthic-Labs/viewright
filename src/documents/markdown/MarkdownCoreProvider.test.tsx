// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act } from "@testing-library/react";
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownCoreProvider, useMarkdownCoreContext } from "./MarkdownCoreProvider";

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
});

function Probe({ onCore }: { onCore: (core: ReturnType<typeof useMarkdownCoreContext>) => void }) {
  const core = useMarkdownCoreContext();
  onCore(core);
  return null;
}

describe("MarkdownCoreProvider lifecycle (StrictMode-safety)", () => {
  it("survives real StrictMode effect replay, then disposes on final unmount", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    const onChange = vi.fn();
    let latestCore: ReturnType<typeof useMarkdownCoreContext> | null = null;

    expect(() => {
      act(() => {
        root?.render(
          <StrictMode>
            <MarkdownCoreProvider documentId="doc-1" initialText="hello" onChange={onChange}>
              <Probe onCore={(core) => (latestCore = core)} />
            </MarkdownCoreProvider>
          </StrictMode>,
        );
      });
    }).not.toThrow();

    expect(latestCore).not.toBeNull();
    const core = latestCore;
    expect(core?.state.lifecycle).toBe("ready");
    expect(() => latestCore?.snapshot()).not.toThrow();
    expect(() => latestCore?.replaceFromExternal("hello again")).not.toThrow();

    act(() => {
      root?.unmount();
    });
    root = null;

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(core?.state.lifecycle).toBe("disposed");
    expect(() => core?.snapshot()).toThrow(/lifecycle 'disposed'/);
  });

  it("still disposes the core on a genuine unmount (no remount)", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    const onChange = vi.fn();
    let latestCore: ReturnType<typeof useMarkdownCoreContext> | null = null;

    act(() => {
      root?.render(
        <MarkdownCoreProvider documentId="doc-2" initialText="hello" onChange={onChange}>
          <Probe onCore={(core) => (latestCore = core)} />
        </MarkdownCoreProvider>,
      );
    });

    const core = latestCore;
    expect(core).not.toBeNull();

    act(() => {
      root?.unmount();
    });
    root = null;

    // Disposal is deferred to a microtask so it can be cancelled by a
    // synchronous StrictMode remount; flush microtasks to let it run.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(core?.state.lifecycle).toBe("disposed");
    expect(() => core?.snapshot()).toThrow(/lifecycle 'disposed'/);
  });
});
