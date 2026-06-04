// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import type { LoadedDocument, SearchProvider, ViewMode } from "../documents/types";
import { useSearchController } from "./useSearchController";

const htmlDoc: LoadedDocument = { path: "D:/site/index.html", displayName: "index.html", format: "html", content: "<h1>Hi</h1>" };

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

function Harness({ provider, view = "interactive" }: { provider: SearchProvider | null; view?: ViewMode }) {
  const { setSearchProvider, viewerPlacesFind } = useSearchController(htmlDoc.path, htmlDoc, view);
  useEffect(() => {
    setSearchProvider(provider);
  }, [provider, setSearchProvider]);
  return <div>{viewerPlacesFind ? "viewer" : "app"}</div>;
}

describe("useSearchController placement", () => {
  it("lets the HTML source drawer place the FindBar when its source provider is current", async () => {
    render(<Harness provider={sourceProvider} />);

    expect(await screen.findByText("viewer")).toBeInTheDocument();
  });
});
