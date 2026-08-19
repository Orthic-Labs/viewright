// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act } from "@testing-library/react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MarkdownCoreProvider,
  useMarkdownCoreContext,
} from "./MarkdownCoreProvider";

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
  it("survives a synchronous mount -> unmount -> remount without disposing the live core", () => {
    // Simulates React 19 StrictMode's synthetic double-invoke of a
    // mount: render, run effects, immediately unmount (running
    // cleanup), then immediately remount (running effects again) —
    // all synchronously, in the same tick, against the same
    // component instance. Before the VR-P0-6 fix this exposed a
    // disposed `MarkdownDocumentCore` to the surviving tree and threw
    // "cannot snapshot()/replaceFromExternal() in lifecycle
    // 'disposed'".
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    const onChange = vi.fn();
    let latestCore: ReturnType<typeof useMarkdownCoreContext> | null = null;

    const tree = (
      <MarkdownCoreProvider documentId="doc-1" initialText="hello" onChange={onChange}>
        <Probe onCore={(core) => (latestCore = core)} />
      </MarkdownCoreProvider>
    );

    expect(() => {
      act(() => {
        root?.render(tree);
      });
      // Synthetic StrictMode unmount+remount: unmount synchronously,
      // then remount synchronously in the same act() batch, before
      // any deferred (microtask) disposal has a chance to run.
      act(() => {
        root?.unmount();
      });
      root = createRoot(container as HTMLDivElement);
      act(() => {
        root?.render(tree);
      });
    }).not.toThrow();

    expect(latestCore).not.toBeNull();
    // The surviving core must still be usable: snapshot() and
    // replaceFromExternal() must not throw a "disposed" lifecycle
    // error.
    expect(() => latestCore?.snapshot()).not.toThrow();
    expect(() => latestCore?.replaceFromExternal("hello again")).not.toThrow();
    expect(latestCore?.state.lifecycle).toBe("ready");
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
