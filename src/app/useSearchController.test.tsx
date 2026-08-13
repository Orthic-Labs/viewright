// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import type { LoadedDocument, SearchProvider, ViewMode } from "../documents/types";
import { useSearchController } from "./useSearchController";

const htmlDoc: LoadedDocument = {
  path: "D:/site/index.html",
  displayName: "index.html",
  format: "html",
  content: "<h1>Hi</h1>",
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

function Harness({
  provider,
  view = "interactive",
}: {
  provider: SearchProvider | null;
  view?: ViewMode;
}) {
  const { registerSearchProvider, viewerPlacesFind } = useSearchController(
    htmlDoc.path,
    htmlDoc,
    view,
  );
  useEffect(() => {
    // Providers are now path-scoped (keep-alive): register the active doc's provider by its path.
    registerSearchProvider(htmlDoc.path, provider);
  }, [provider, registerSearchProvider]);
  return <div>{viewerPlacesFind ? "viewer" : "app"}</div>;
}

describe("useSearchController placement", () => {
  it("lets the HTML source drawer place the FindBar when its source provider is current", async () => {
    render(<Harness provider={sourceProvider} />);

    expect(await screen.findByText("viewer")).toBeInTheDocument();
  });

  // Keep-alive: several panes are mounted, each registering its OWN path's provider. The LIVE provider
  // must follow the ACTIVE tab on switch (no remount) — this is the regression risk keep-alive adds.
  it("the live provider follows the active path across switches (path-scoped registration)", () => {
    const { result, rerender } = renderHook(
      ({ p }) => useSearchController(p, htmlDoc, "interactive"),
      {
        initialProps: { p: "A" },
      },
    );
    act(() => {
      result.current.registerSearchProvider("A", sourceProvider); // tab A has a source provider
      result.current.registerSearchProvider("B", null); // tab B has none
    });
    expect(result.current.viewerPlacesFind).toBe(true); // A active → its source provider drives placement

    rerender({ p: "B" });
    expect(result.current.viewerPlacesFind).toBe(false); // B active (no provider) → App places the bar

    rerender({ p: "A" });
    expect(result.current.viewerPlacesFind).toBe(true); // back to A's provider WITHOUT re-registering
  });

  it("opens content search in all-tabs scope from the sidebar action", () => {
    const docs = [
      { ...htmlDoc, path: "A", displayName: "A" },
      { ...htmlDoc, path: "B", displayName: "B" },
    ];
    const activate = async () => {};
    const { result } = renderHook(() =>
      useSearchController("A", docs[0], "interactive", docs, activate),
    );
    act(() => {
      result.current.registerSearchProvider("A", sourceProvider);
      result.current.registerSearchProvider("B", sourceProvider);
      result.current.openFindAll();
    });

    expect(result.current.scope).toBe("all");
    expect(result.current.findOpen).toBe(true);
  });
});
