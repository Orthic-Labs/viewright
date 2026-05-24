// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedDocument } from "../types";
import { LivePreviewPane } from "./LivePreviewPane";

const bridge = vi.hoisted(() => ({
  openExternal: vi.fn(async () => {}),
  readDocument: vi.fn(async () => ({ content: "<p>ok</p>" })),
  grantRelativeFile: vi.fn(async () => null),
  openFileDialog: vi.fn(async () => null),
}));

vi.mock("../../state/bridge", () => bridge);

afterEach(() => {
  cleanup();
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
  it("renders loopback URL previews with the intended sandbox and chrome", () => {
    render(<LivePreviewPane doc={urlDoc} />);

    const iframe = screen.getByTitle("Live URL preview") as HTMLIFrameElement;
    expect(iframe).toHaveAttribute("src", "http://localhost:5173/");
    expect(iframe).toHaveAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");
    expect(screen.getByText("http://localhost:5173/")).toBeInTheDocument();
  });

  it("reloads by remounting the iframe and opens the URL externally", () => {
    render(<LivePreviewPane doc={urlDoc} />);
    const before = screen.getByTitle("Live URL preview");

    fireEvent.click(screen.getByRole("button", { name: "Reload live preview" }));
    expect(screen.getByTitle("Live URL preview")).not.toBe(before);

    fireEvent.click(screen.getByRole("button", { name: "Open live preview in browser" }));
    expect(bridge.openExternal).toHaveBeenCalledWith("http://localhost:5173/");
  });
});
