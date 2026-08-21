// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../types";
import { LivePreviewPane } from "./LivePreviewPane";
import {
  getResourceCensus,
  heavyResourcesForDocument,
  resetResourceCensusForTests,
} from "../../app/resourceCensus";

const bridge = vi.hoisted(() => ({
  openDevtools: vi.fn(async () => {}),
  readDocument: vi.fn(async () => ({ content: "<p>ok</p>" })),
  grantRelativeFile: vi.fn(async () => null),
  openFileDialog: vi.fn(async () => null),
}));

vi.mock("../../state/tauriBridge", () => bridge);

afterEach(() => {
  cleanup();
  resetResourceCensusForTests();
  vi.clearAllMocks();
});

const urlDoc: LoadedDocument = {
  path: "web:http://localhost:5173/",
  displayName: "Live: localhost:5173",
  format: "web",
  content: "",
  web: { kind: "url", url: "http://localhost:5173/" },
};

describe("LivePreviewPane URL mode", () => {
  it("registers and releases its owned iframe runtime", () => {
    const { unmount } = render(<LivePreviewPane doc={urlDoc} />);

    expect(getResourceCensus().byKind["web-iframe"]).toBe(1);
    expect(getResourceCensus().byFormat.web?.heavy).toBe(1);
    expect(heavyResourcesForDocument(urlDoc.path)).toBe(1);
    unmount();
    expect(getResourceCensus().live).toBe(0);
  });

  it("does not register a runtime when the app-origin URL is blocked", () => {
    const blockedDoc: LoadedDocument = {
      ...urlDoc,
      path: "web:http://localhost/",
      web: { kind: "url", url: "http://localhost/" },
    };
    render(<LivePreviewPane doc={blockedDoc} />);

    expect(screen.getByText("ViewRight cannot frame itself")).toBeInTheDocument();
    expect(getResourceCensus().byKind["web-iframe"]).toBeUndefined();
    expect(getResourceCensus().live).toBe(0);
  });

  it("renders URL previews with the intended sandbox and chrome", () => {
    render(<LivePreviewPane doc={urlDoc} />);

    const iframe = screen.getByTitle("Live URL preview") as HTMLIFrameElement;
    expect(iframe).toHaveAttribute("src", "http://localhost:5173/");
    expect(iframe).toHaveAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms allow-popups",
    );
    expect(screen.getByText("http://localhost:5173/")).toBeInTheDocument();
  });

  it("reloads by remounting the iframe and opens DevTools", () => {
    render(<LivePreviewPane doc={urlDoc} />);
    const before = screen.getByTitle("Live URL preview");

    fireEvent.click(screen.getAllByRole("button", { name: "Reload preview" })[0]);
    expect(screen.getByTitle("Live URL preview")).not.toBe(before);

    fireEvent.click(screen.getByRole("button", { name: "Open DevTools" }));
    expect(bridge.openDevtools).toHaveBeenCalled();
  });
});
