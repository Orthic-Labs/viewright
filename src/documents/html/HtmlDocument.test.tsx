// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlDocument } from "./HtmlDocument";
import { SettingsProvider } from "../../settings/settings";

const bridge = vi.hoisted(() => ({
  readDocument: vi.fn(async () => ({ content: "<p>nav</p>" })),
  grantRelativeFile: vi.fn(async () => null),
  openExternal: vi.fn(async () => {}),
  openFileDialog: vi.fn(async () => null),
  readRelativeAsset: vi.fn(async () => null),
  readRelativeScript: vi.fn(async () => null),
}));
vi.mock("../../state/bridge", () => bridge);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const noop = () => {};
const base = {
  entryPath: "D:\\site\\index.html",
  text: "<h1>Hi</h1>",
  onChange: noop,
  onSave: noop,
  registerSearchProvider: noop,
};

// HtmlDocument reads useSettings (for the theme key), so every render needs the provider.
const renderHtml = (view: "interactive" | "source" | "preview") =>
  render(
    <SettingsProvider>
      <HtmlDocument {...base} view={view} />
    </SettingsProvider>,
  );

describe("HtmlDocument modes", () => {
  // SECURITY INVARIANT: Interactive runs scripts, so it MUST be an opaque origin — allow-scripts
  // WITHOUT allow-same-origin. If a future change adds allow-same-origin, the script could reach the
  // parent/app and the no-network confinement breaks. This guard fails loud if that ever happens.
  it("Interactive runs scripts in an opaque-origin sandbox (allow-scripts, never allow-same-origin)", async () => {
    renderHtml("interactive");
    const iframe = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
    const sandbox = iframe.getAttribute("sandbox") ?? "";
    expect(sandbox).toBe("allow-scripts");
    expect(sandbox).not.toContain("allow-same-origin");
  });

  // Safe is the scriptless render: same-origin is fine BECAUSE scripts can't run (allow-same-origin
  // WITHOUT allow-scripts), which is what lets the app read its DOM for find.
  it("Safe renders the scriptless viewer (allow-same-origin, never allow-scripts)", async () => {
    renderHtml("preview");
    const iframe = (await screen.findByTitle("HTML preview")) as HTMLIFrameElement;
    const sandbox = iframe.getAttribute("sandbox") ?? "";
    expect(sandbox).toBe("allow-same-origin");
    expect(sandbox).not.toContain("allow-scripts");
  });

  it("Code shows the entry source as an editable textarea (entry stays editable)", async () => {
    renderHtml("source");
    const ta = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    expect(ta).not.toHaveAttribute("readonly");
  });
});
