// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({
  invoke: vi.fn(),
  convertFileSrc: vi.fn((path: string, protocol?: string) => `${protocol ?? "asset"}://${path}`),
}));

vi.mock("@tauri-apps/api/core", () => core);

import {
  deleteSecureUpdateLicense,
  editPdfText,
  getLicenseLifecycleSnapshot,
  getSecureUpdateLicense,
  getOrCreateSecureDeviceId,
  listSystemFonts,
  parseViewRightError,
  printCurrentWebview,
  readDocument,
  refreshAndReanchorLicense,
  setSecureUpdateLicense,
} from "./tauriBridge";

describe("readDocument binary stream URLs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      configurable: true,
      value: {},
    });
  });

  it("uses the opaque stream token instead of the file path for binary asset URLs", async () => {
    core.invoke.mockResolvedValueOnce({
      path: "D:\\docs\\sample.pdf",
      content: "",
      stream_token: "stream-1",
      mtime_ms: 1,
      size: 10,
    });

    const doc = await readDocument("D:\\docs\\sample.pdf");

    expect(core.convertFileSrc).toHaveBeenCalledWith("stream-1", "viewright-stream");
    expect(core.convertFileSrc).not.toHaveBeenCalledWith("D:\\docs\\sample.pdf");
    expect(doc.assetUrl).toMatch(/^viewright-stream:\/\/stream-1\?t=/);
  });

  it("does not retain an image data URI after the brokered stream URL is available", async () => {
    core.invoke.mockResolvedValueOnce({
      path: "D:\\images\\sample.png",
      content: "data:image/png;base64,stale-open-payload",
      stream_token: "image-stream-1",
      mtime_ms: 1,
      size: 10,
    });

    const doc = await readDocument("D:\\images\\sample.png");

    expect(doc.assetUrl).toMatch(/^viewright-stream:\/\/image-stream-1\?t=/);
    expect(doc.content).toBe("");
  });

  it("loads system fonts through the desktop bridge", async () => {
    core.invoke.mockResolvedValueOnce(["Arial", "Cooper Black"]);

    await expect(listSystemFonts()).resolves.toEqual(["Arial", "Cooper Black"]);

    expect(core.invoke).toHaveBeenCalledWith("list_system_fonts", undefined);
  });

  it("prints through the native desktop bridge when available", async () => {
    core.invoke.mockResolvedValueOnce(undefined);

    await expect(printCurrentWebview()).resolves.toBe(true);

    expect(core.invoke).toHaveBeenCalledWith("print_current_webview", undefined);
  });

  it("falls back when native desktop printing is unavailable", async () => {
    core.invoke.mockRejectedValueOnce(new Error("unsupported"));

    await expect(printCurrentWebview()).resolves.toBe(false);
  });

  it("applies PDF text edits and maps the snake_case result to camelCase", async () => {
    core.invoke.mockResolvedValueOnce({
      edits_applied: 1,
      edits_skipped: [
        {
          target: "Café",
          replacement: "Cafe™",
          font_name: "Subset+Helvetica",
          missing_chars: ["™"],
        },
      ],
      edits_not_found: ["Nonexistent"],
    });

    const result = await editPdfText("D:\\docs\\sample.pdf", [
      { target: "Hello", replacement: "Hi" },
      { target: "Café", replacement: "Cafe™" },
      { target: "Nonexistent", replacement: "x" },
    ]);

    expect(core.invoke).toHaveBeenCalledWith("edit_pdf_text", {
      path: "D:\\docs\\sample.pdf",
      edits: [
        { target: "Hello", replacement: "Hi" },
        { target: "Café", replacement: "Cafe™" },
        { target: "Nonexistent", replacement: "x" },
      ],
    });
    expect(result).toEqual({
      editsApplied: 1,
      editsSkipped: [
        {
          target: "Café",
          replacement: "Cafe™",
          fontName: "Subset+Helvetica",
          missingChars: ["™"],
        },
      ],
      editsNotFound: ["Nonexistent"],
    });
  });

  it("converts a located PDF text edit's camelCase location to the backend's snake_case fields", async () => {
    core.invoke.mockResolvedValueOnce({
      edits_applied: 1,
      edits_skipped: [],
      edits_not_found: [],
    });

    await editPdfText("D:\\docs\\sample.pdf", [
      {
        target: "Total",
        replacement: "Sum",
        location: { page: 3, occurrenceIndex: 1, x: 100.5, y: 200.25 },
      },
    ]);

    expect(core.invoke).toHaveBeenCalledWith("edit_pdf_text", {
      path: "D:\\docs\\sample.pdf",
      edits: [
        {
          target: "Total",
          replacement: "Sum",
          location: { page: 3, occurrence_index: 1, x: 100.5, y: 200.25 },
        },
      ],
    });
  });

  it("routes the ViewRight license contract through the shared Tauri adapter", async () => {
    const license = { status: "active", deviceId: "dev-1" };
    core.invoke
      .mockResolvedValueOnce(license)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined);

    await expect(getSecureUpdateLicense<typeof license>()).resolves.toEqual(license);
    await expect(setSecureUpdateLicense(license)).resolves.toBe(true);
    await expect(deleteSecureUpdateLicense()).resolves.toBe(true);

    expect(core.invoke.mock.calls).toEqual([
      ["secure_update_license_get", undefined],
      ["secure_update_license_set", { value: license }],
      ["secure_update_license_delete", undefined],
    ]);
  });

  it("propagates desktop license-storage errors so callers fail closed", async () => {
    core.invoke.mockRejectedValue(new Error("keyring unavailable"));

    await expect(getSecureUpdateLicense()).rejects.toThrow("keyring unavailable");
    await expect(setSecureUpdateLicense({ status: "active" })).rejects.toThrow(
      "keyring unavailable",
    );
    await expect(deleteSecureUpdateLicense()).rejects.toThrow("keyring unavailable");
  });

  it("passes secure values under the ViewRight `value` arg key", async () => {
    core.invoke.mockResolvedValueOnce(undefined);

    const license = { status: "active", deviceId: "dev-1" };
    await expect(setSecureUpdateLicense(license)).resolves.toBe(true);

    expect(core.invoke).toHaveBeenCalledWith("secure_update_license_set", { value: license });
  });

  it("gets or creates the device identity natively without renderer arguments", async () => {
    core.invoke.mockResolvedValueOnce({ id: "native-device" });

    await expect(getOrCreateSecureDeviceId()).resolves.toEqual({ id: "native-device" });

    expect(core.invoke).toHaveBeenCalledWith("secure_device_id_get_or_create", undefined);
  });

  it("routes lifecycle reads and explicit re-anchors to native commands", async () => {
    const snapshot = { kind: "active_lifetime", isPro: true };
    core.invoke.mockResolvedValueOnce(snapshot).mockResolvedValueOnce(undefined);

    await expect(getLicenseLifecycleSnapshot()).resolves.toEqual(snapshot);
    await expect(refreshAndReanchorLicense()).resolves.toBeUndefined();

    expect(core.invoke.mock.calls).toEqual([
      ["license_lifecycle_snapshot", undefined],
      ["license_refresh_and_reanchor", undefined],
    ]);
  });
});

describe("parseViewRightError", () => {
  it("classifies a migrated command's {code, message} envelope rejection", () => {
    expect(parseViewRightError({ code: "broker_denied", message: "access denied: nope" })).toEqual({
      code: "broker_denied",
      message: "access denied: nope",
    });
  });

  it("falls back to unknown for a raw string rejection", () => {
    expect(parseViewRightError("plain string failure")).toEqual({
      code: "unknown",
      message: "plain string failure",
    });
  });

  it("falls back to unknown for a raw JS Error", () => {
    expect(parseViewRightError(new Error("boom"))).toEqual({
      code: "unknown",
      message: "boom",
    });
  });

  it("falls back to unknown for undefined/null", () => {
    expect(parseViewRightError(undefined)).toEqual({ code: "unknown", message: "undefined" });
    expect(parseViewRightError(null)).toEqual({ code: "unknown", message: "null" });
  });

  it("does not misclassify an object with only one of code/message", () => {
    expect(parseViewRightError({ code: "broker_denied" })).toEqual({
      code: "unknown",
      message: "[object Object]",
    });
    expect(parseViewRightError({ message: "no code here" })).toEqual({
      code: "unknown",
      message: "[object Object]",
    });
  });
});
