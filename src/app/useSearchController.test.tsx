// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import type { LoadedDocument, SearchProvider } from "../documents/types";
import { useSearchController } from "./useSearchController";

const htmlDoc: LoadedDocument = {
  path: "D:/site/index.html",
  displayName: "index.html",
  format: "html",
  content: "<h1>Hi</h1>",
};

const txtDoc: LoadedDocument = {
  path: "D:/notes.txt",
  displayName: "notes.txt",
  format: "txt",
  content: "notes",
};

const sourceProvider: SearchProvider = {
  kind: "source",
  canReplace: true,
  supportsMatchCase: true,
  supportsWholeWord: true,
  find: () => ({ count: 0, activeIndex: -1 }),
  next: () => ({ count: 0, activeIndex: -1 }),
  prev: () => ({ count: 0, activeIndex: -1 }),
  close: () => {},
};

function Harness({ provider }: { provider: SearchProvider | null }) {
  const { registerSearchProvider, openFind, findBarEl } = useSearchController(
    htmlDoc.path,
    htmlDoc,
  );
  useEffect(() => {
    // Providers are now path-scoped (keep-alive): register the active doc's provider by its path.
    registerSearchProvider(htmlDoc.path, provider);
    openFind(false);
  }, [provider, registerSearchProvider, openFind]);
  return <>{findBarEl}</>;
}

describe("useSearchController", () => {
  it("creates one toolbar-owned FindBar for the current provider", async () => {
    render(<Harness provider={sourceProvider} />);

    expect(
      (await screen.findByLabelText("Find text")).closest("[data-vr-find-placement]"),
    ).toHaveAttribute("data-vr-find-placement", "toolbar");
  });

  it("uses a floating FindBar for TXT instead of creating document toolbar chrome", () => {
    const { result } = renderHook(() => useSearchController(txtDoc.path, txtDoc));
    act(() => result.current.registerSearchProvider(txtDoc.path, sourceProvider));
    act(() => result.current.openFind(false));

    const { container } = render(<>{result.current.findBarEl}</>);
    expect(container.querySelector('[data-vr-find-placement="floating"]')).not.toBeNull();
    expect(container.querySelector('[data-vr-find-placement="toolbar"]')).toBeNull();
  });

  // Keep-alive: several panes are mounted, each registering its OWN path's provider. The LIVE provider
  // must follow the ACTIVE tab on switch (no remount) — this is the regression risk keep-alive adds.
  it("the live provider follows the active path across switches (path-scoped registration)", () => {
    const { result, rerender } = renderHook(({ p }) => useSearchController(p, htmlDoc), {
      initialProps: { p: "A" },
    });
    act(() => {
      result.current.registerSearchProvider("A", sourceProvider); // tab A has a source provider
      result.current.registerSearchProvider("B", null); // tab B has none
    });
    expect(result.current.searchProvider).toBe(sourceProvider);

    rerender({ p: "B" });
    expect(result.current.searchProvider).toBeNull();

    rerender({ p: "A" });
    expect(result.current.searchProvider).toBe(sourceProvider);
  });

  it("opens content search in all-tabs scope from the sidebar action", () => {
    const docs = [
      { ...htmlDoc, path: "A", displayName: "A" },
      { ...htmlDoc, path: "B", displayName: "B" },
    ];
    const activate = async () => {};
    const { result } = renderHook(() => useSearchController("A", docs[0], docs, activate));
    act(() => {
      result.current.registerSearchProvider("A", sourceProvider);
      result.current.registerSearchProvider("B", sourceProvider);
      result.current.openFindAll();
    });

    expect(result.current.scope).toBe("all");
    expect(result.current.findOpen).toBe(true);
  });

  it("toggles matching toolbar mode closed and switches between Find and Replace", () => {
    const { result } = renderHook(() => useSearchController(htmlDoc.path, htmlDoc));
    act(() => result.current.registerSearchProvider(htmlDoc.path, sourceProvider));

    act(() => result.current.toggleFind(false));
    expect(result.current.findOpen).toBe(true);
    expect(result.current.findMode).toBe("find");

    act(() => result.current.toggleFind(true));
    expect(result.current.findOpen).toBe(true);
    expect(result.current.findMode).toBe("replace");

    act(() => result.current.toggleFind(true));
    expect(result.current.findOpen).toBe(false);
  });
});

describe("find availability before a provider registers", () => {
  const mdDoc: LoadedDocument = {
    path: "D:/notes.md",
    displayName: "notes.md",
    format: "md",
    content: "# Notes",
  };
  const mdxDoc: LoadedDocument = { ...mdDoc, path: "D:/n.mdx", format: "mdx" };

  it("lets Cmd/Ctrl+F open Find on Markdown before its editor registers a provider", () => {
    // The bug this pins: Markdown was absent from the early-open allowlist, so Cmd+F did nothing
    // at all until the ProseMirror view happened to win the race — silently, with no error.
    const { result } = renderHook(() => useSearchController(mdDoc.path, mdDoc));

    expect(result.current.searchProvider).toBeNull();
    expect(result.current.canOpenFind).toBe(true);
  });

  it("covers MDX on the same path", () => {
    const { result } = renderHook(() => useSearchController(mdxDoc.path, mdxDoc));

    expect(result.current.canOpenFind).toBe(true);
  });

  it("still opens once a Markdown provider has registered", () => {
    const { result } = renderHook(() => useSearchController(mdDoc.path, mdDoc));

    act(() => result.current.registerSearchProvider(mdDoc.path, sourceProvider));

    expect(result.current.searchProvider).not.toBeNull();
    expect(result.current.canOpenFind).toBe(true);
  });

  it("does not offer early Find for a format with no find surface", () => {
    const webDoc: LoadedDocument = {
      path: "D:/page.unknownfmt",
      displayName: "page",
      format: "web" as LoadedDocument["format"],
      content: "",
    };
    const { result } = renderHook(() => useSearchController(webDoc.path, webDoc));

    expect(result.current.canOpenFind).toBe(false);
  });
});
