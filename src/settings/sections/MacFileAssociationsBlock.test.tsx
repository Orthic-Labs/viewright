// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  FileAssociationFormatStatus,
  FileAssociationStatus,
  MarkdownUtiHandlerStatus,
} from "../../state/tauriBridge";
import {
  allFormatsSelected,
  allHandlersPreferred,
  describeHandler,
  extensionsForFormat,
  formatExtensionPreview,
  formatOwnership,
  MacFileAssociationsBlock,
  selectedFormatsVerified,
  SUPPORTED_ASSOCIATION_FORMATS,
  toggleFormatSelection,
} from "./MacFileAssociationsBlock";

const bridge = vi.hoisted(() => ({
  fileAssociationStatus: vi.fn(),
  inTauri: vi.fn(() => true),
  isBrowserQaMode: vi.fn(() => false),
  openFileAssociationSettings: vi.fn(),
  setFileAssociationDefaults: vi.fn(),
}));
const platform = vi.hoisted(() => ({ mac: true, windows: false }));

vi.mock("../../state/tauriBridge", async () => {
  const actual =
    await vi.importActual<typeof import("../../state/tauriBridge")>("../../state/tauriBridge");
  return {
    ...actual,
    fileAssociationStatus: bridge.fileAssociationStatus,
    inTauri: bridge.inTauri,
    isBrowserQaMode: bridge.isBrowserQaMode,
    openFileAssociationSettings: bridge.openFileAssociationSettings,
    setFileAssociationDefaults: bridge.setFileAssociationDefaults,
  };
});
vi.mock("../../platform", () => ({
  isMac: () => platform.mac,
  isWindows: () => platform.windows,
}));

function handler(uti: string, preferred: string | null): MarkdownUtiHandlerStatus {
  return { uti, preferredHandler: preferred, viewrightIsPreferred: preferred === "app.viewright" };
}

function formatStatus(formatId: string, allSet: boolean): FileAssociationFormatStatus {
  return {
    formatId,
    extensions: extensionsForFormat(formatId),
    handlers: [handler(`app.viewright.${formatId}`, allSet ? "app.viewright" : null)],
    allSet,
  };
}

function status(allSet: boolean): FileAssociationStatus {
  return { formats: SUPPORTED_ASSOCIATION_FORMATS.map(({ id }) => formatStatus(id, allSet)) };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  platform.mac = true;
  platform.windows = false;
});

describe("macOS file-association helpers", () => {
  it("derives exact extension previews from canonical entries", () => {
    expect(extensionsForFormat("md")).toEqual([".md", ".markdown"]);
    expect(formatExtensionPreview("image")).toBe(
      ".png, .jpg, .jpeg, .webp, .gif, .bmp, .svg, .ico, .avif",
    );
    expect(
      SUPPORTED_ASSOCIATION_FORMATS.reduce(
        (sum, { id }) => sum + extensionsForFormat(id).length,
        0,
      ),
    ).toBe(86);
  });

  it("supports master and per-format selection", () => {
    const all = SUPPORTED_ASSOCIATION_FORMATS.map(({ id }) => id);
    expect(allFormatsSelected(all)).toBe(true);
    expect(toggleFormatSelection(all, "pdf", false)).toEqual([
      "md",
      "mdx",
      "txt",
      "html",
      "docx",
      "image",
    ]);
    expect(toggleFormatSelection(["md"], "pdf", true)).toEqual(["md", "pdf"]);
  });

  it("checks selected format status only", () => {
    expect(selectedFormatsVerified(status(true), ["md", "pdf"])).toBe(true);
    expect(selectedFormatsVerified(status(false), ["md"])).toBe(false);
    expect(selectedFormatsVerified(status(true), [])).toBe(false);
  });

  it("retains Markdown handler diagnostics", () => {
    expect(describeHandler(handler("net.daringfireball.markdown", "app.viewright"))).toBe(
      "net.daringfireball.markdown → ViewRight",
    );
    expect(allHandlersPreferred(null)).toBe(false);
  });

  it("reports partial Windows ownership without collapsing it into another app", () => {
    const partial: FileAssociationFormatStatus = {
      formatId: "md",
      extensions: ["md", "markdown"],
      handlers: [
        handler("extension:.md", "app.viewright"),
        handler("extension:.markdown", "other.app"),
      ],
      allSet: false,
    };
    expect(formatOwnership(partial)).toBe("1/2 ViewRight");
  });
});

describe("MacFileAssociationsBlock", () => {
  it("keeps raw extensions and handler identifiers behind technical details", async () => {
    bridge.fileAssociationStatus.mockResolvedValue(status(true));

    render(<MacFileAssociationsBlock />);
    await screen.findByTestId("file-association-formats");

    expect(screen.getByText("86 file types")).toBeVisible();
    expect(screen.getByText(".md, .markdown")).not.toBeVisible();
    fireEvent.click(screen.getByText("Technical details"));
    expect(screen.getByText(".md, .markdown")).toBeVisible();
  });

  it("sends selected format IDs, then verifies with a fresh status query", async () => {
    bridge.fileAssociationStatus
      .mockResolvedValueOnce(status(false))
      .mockResolvedValueOnce(status(true));
    bridge.setFileAssociationDefaults.mockResolvedValue({
      formats: status(true).formats,
      allSet: true,
    });

    render(<MacFileAssociationsBlock />);
    await screen.findByTestId("file-association-formats");

    fireEvent.click(screen.getByTestId("file-association-select-all"));
    fireEvent.click(screen.getByTestId("file-association-format-md"));
    fireEvent.click(screen.getByTestId("file-association-apply"));

    await waitFor(() => expect(bridge.setFileAssociationDefaults).toHaveBeenCalledWith(["md"]));
    await waitFor(() => expect(bridge.fileAssociationStatus).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId("file-association-result")).toHaveTextContent(
      "Selected formats verified",
    );
  });

  it("clears busy state and explains partial macOS consent", async () => {
    bridge.fileAssociationStatus.mockResolvedValue(status(false));
    bridge.setFileAssociationDefaults.mockResolvedValue({
      formats: status(false).formats,
      allSet: false,
    });

    render(<MacFileAssociationsBlock />);
    await screen.findByTestId("file-association-formats");
    fireEvent.click(screen.getByTestId("file-association-apply"));

    expect(
      await screen.findByText(/macOS did not approve every selected content type/i),
    ).toBeVisible();
    expect(screen.getByTestId("file-association-apply")).toBeEnabled();
  });

  it("routes Windows users to protected Default Apps settings without claiming a change", async () => {
    platform.mac = false;
    platform.windows = true;
    bridge.fileAssociationStatus.mockResolvedValue(status(false));
    bridge.openFileAssociationSettings.mockResolvedValue(undefined);

    render(<MacFileAssociationsBlock />);
    await screen.findByTestId("file-association-formats");

    expect(screen.queryByTestId("file-association-select-all")).toBeNull();
    expect(screen.getByText(/Windows protects default-app choices/i)).toBeVisible();
    fireEvent.click(screen.getByTestId("file-association-open-windows"));

    await waitFor(() =>
      expect(bridge.openFileAssociationSettings).toHaveBeenCalledWith(
        SUPPORTED_ASSOCIATION_FORMATS.map(({ id }) => id),
      ),
    );
    expect(await screen.findByText(/Windows Settings opened/i)).toBeVisible();
    expect(bridge.setFileAssociationDefaults).not.toHaveBeenCalled();
  });
});
