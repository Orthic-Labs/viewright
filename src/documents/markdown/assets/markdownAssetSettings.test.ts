import { describe, expect, it } from "vitest";
import {
  DEFAULT_MARKDOWN_ASSET_SETTINGS,
  resolveAssetsFolder,
  MarkdownAssetSettingsStore,
} from "./markdownAssetSettings";

describe("resolveAssetsFolder", () => {
  it("uses '<basename>.assets' for 'auto'", () => {
    expect(resolveAssetsFolder(DEFAULT_MARKDOWN_ASSET_SETTINGS, "doc")).toBe("doc.assets");
  });

  it("uses the explicit override when supplied", () => {
    expect(
      resolveAssetsFolder({ ...DEFAULT_MARKDOWN_ASSET_SETTINGS, assetsFolder: "files" }, "doc"),
    ).toBe("files");
  });
});

describe("MarkdownAssetSettingsStore", () => {
  it("starts at defaults", () => {
    const store = new MarkdownAssetSettingsStore();
    expect(store.snapshot).toEqual(DEFAULT_MARKDOWN_ASSET_SETTINGS);
  });

  it("applies partial updates", () => {
    const store = new MarkdownAssetSettingsStore();
    store.update({ smartPasteEnabled: false });
    expect(store.snapshot.smartPasteEnabled).toBe(false);
  });

  it("reset() restores defaults", () => {
    const store = new MarkdownAssetSettingsStore();
    store.update({ smartPasteEnabled: false });
    store.reset();
    expect(store.snapshot.smartPasteEnabled).toBe(true);
  });
});
