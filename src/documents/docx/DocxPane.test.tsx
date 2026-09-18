// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import {
  documentHasPinnedState,
  getResourceCensus,
  heavyResourcesForDocument,
  resetResourceCensusForTests,
} from "../../app/resourceCensus";
import { detectBlankDocxRender } from "./docxFallback";

const { setGoogleFontsEnabledMock } = vi.hoisted(() => ({
  setGoogleFontsEnabledMock: vi.fn(),
}));
vi.mock("@eigenpal/docx-editor-core", () => ({
  setGoogleFontsEnabled: setGoogleFontsEnabledMock,
}));

// The resource assertion only needs the host lifecycle callbacks. Keep the vendor editor out of
// this focused test so a vendor rendering/parser change cannot hide a census identity regression.
vi.mock("./eigenpalReact", () => ({
  DocxEditor: ({ onChange }: { onChange?: (document: unknown) => void }) => (
    <button type="button" onClick={() => onChange?.({})}>
      edit document
    </button>
  ),
}));
vi.mock("./ViewRightDocxToolbar", () => ({
  ViewRightDocxToolbar: () => null,
}));

import { DocxPane } from "./DocxPane";

describe("DOCX font policy", () => {
  it("disables implicit Google Fonts requests", async () => {
    // The policy is a module-scope side effect (DocxPane.tsx calls
    // setGoogleFontsEnabled at import). clearMocks erases the import-time
    // call before this test runs, so re-evaluate the module to observe it.
    vi.resetModules();
    await import("./DocxPane");
    expect(setGoogleFontsEnabledMock).toHaveBeenCalledWith(false);
  });
});

describe("detectBlankDocxRender", () => {
  it("returns extracted text when rendered pages are blank", () => {
    const root = document.createElement("div");
    root.innerHTML = '<div class="layout-page"></div>';

    expect(detectBlankDocxRender(root, "Visible in the DOCX package")).toBe(
      "Visible in the DOCX package",
    );
  });

  it("does not show a fallback when the renderer produced page text", () => {
    const root = document.createElement("div");
    root.innerHTML = '<div class="layout-page">Rendered text</div>';

    expect(detectBlankDocxRender(root, "Rendered text")).toBeNull();
  });

  it("waits for the renderer when no page has mounted yet", () => {
    const root = document.createElement("div");

    expect(detectBlankDocxRender(root, "Parsed text")).toBeNull();
  });

  it("shows extracted text for CJK documents because the vendor renderer can paint them blank", () => {
    const root = document.createElement("div");
    root.innerHTML = '<div class="layout-page">装箱单</div>';

    expect(detectBlankDocxRender(root, "装箱单（Packing List）")).toBe("装箱单（Packing List）");
  });
});

describe("DocxPane resource lifecycle", () => {
  beforeEach(() => resetResourceCensusForTests());
  afterEach(cleanup);

  it("accounts by canonical document path, pins dirty state, and releases on unmount", async () => {
    const documentPath = "D:\\docs\\report.docx";
    const brokerUrl = "viewright-asset://opaque/report.docx?token=one";
    const view = render(
      <SettingsProvider>
        <DocxPane
          documentPath={documentPath}
          url={brokerUrl}
          initialBase64="AA=="
          onSave={vi.fn()}
          onChange={vi.fn()}
          registerSave={vi.fn()}
        />
      </SettingsProvider>,
    );

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "edit document" })).toBeVisible(),
    );

    expect(heavyResourcesForDocument(documentPath)).toBe(1);
    expect(heavyResourcesForDocument(brokerUrl)).toBe(0);
    expect(getResourceCensus().byKind["docx-editor"]).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "edit document" }));
    expect(documentHasPinnedState(documentPath)).toBe(true);
    expect(documentHasPinnedState(brokerUrl)).toBe(false);

    view.unmount();
    const census = getResourceCensus();
    expect(census.byKind["docx-editor"] ?? 0).toBe(0);
    expect(census.totals.acquired).toBe(census.totals.released);
  });
});
