import { beforeEach, describe, expect, it, vi } from "vitest";
const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => tauri);
import {
  validateMarkdownAsset,
  sanitizeAssetHint,
  generateAssetFileName,
  MAX_MARKDOWN_ASSET_BYTES,
  MarkdownAssetError,
  decodeBase64Bytes,
  decodedBase64ByteLength,
  validateBase64AssetSize,
  NativeMarkdownAssetClient,
} from "./markdownAsset";

const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe("NativeMarkdownAssetClient", () => {
  beforeEach(() => vi.clearAllMocks());

  it("wraps native command payloads under req", async () => {
    tauri.invoke.mockResolvedValue({});
    const client = new NativeMarkdownAssetClient();
    const request = {
      payloadBase64: "iVBORw0KGgo=",
      hintName: "image.png",
      mimeKind: "png" as const,
      documentPath: "D:\\docs\\sample.md",
    };

    await client.save(request);
    await client.commit("commit-token");
    await client.rollback("rollback-token");

    expect(tauri.invoke).toHaveBeenNthCalledWith(1, "save_markdown_asset", { req: request });
    expect(tauri.invoke).toHaveBeenNthCalledWith(2, "commit_markdown_asset", {
      req: { rollbackToken: "commit-token" },
    });
    expect(tauri.invoke).toHaveBeenNthCalledWith(3, "rollback_markdown_asset", {
      req: { rollbackToken: "rollback-token" },
    });
  });
});

describe("validateMarkdownAsset", () => {
  it("accepts a small PNG", () => {
    const err = validateMarkdownAsset({
      source: pngBytes,
      hintName: "img.png",
      mimeKind: "png",
    });
    expect(err).toBeNull();
  });

  it("rejects disallowed MIME", () => {
    const err = validateMarkdownAsset({
      source: pngBytes,
      hintName: "x.bmp",
      mimeKind: "bmp" as never,
    });
    expect(err).toBeInstanceOf(MarkdownAssetError);
    expect((err as MarkdownAssetError).code).toBe("mime-not-allowed");
  });

  it("rejects oversized payloads", () => {
    const huge = new Uint8Array(MAX_MARKDOWN_ASSET_BYTES + 1);
    const err = validateMarkdownAsset({
      source: huge,
      hintName: "big.png",
      mimeKind: "png",
    });
    expect(err?.code).toBe("size-limit");
  });

  it("rejects SVG with a <script> tag", () => {
    const svg = "<svg><script>alert(1)</script></svg>";
    const err = validateMarkdownAsset({
      source: svg,
      hintName: "evil.svg",
      mimeKind: "svg",
    });
    expect(err?.code).toBe("svg-unsafe");
  });

  it("rejects SVG with an event handler", () => {
    const svg = '<svg onload="alert(1)"></svg>';
    const err = validateMarkdownAsset({
      source: svg,
      hintName: "evil.svg",
      mimeKind: "svg",
    });
    expect(err?.code).toBe("svg-unsafe");
  });

  it("accepts a benign SVG", () => {
    const svg = '<svg viewBox="0 0 10 10"><circle r="5"/></svg>';
    const err = validateMarkdownAsset({
      source: svg,
      hintName: "good.svg",
      mimeKind: "svg",
    });
    expect(err).toBeNull();
  });

  it("measures decoded data-URL bytes instead of encoded text", () => {
    const payload = btoa("tiny");
    expect(decodedBase64ByteLength(payload)).toBe(4);
    expect(
      validateMarkdownAsset({
        source: `data:image/png;base64,${payload}`,
        hintName: "x.png",
        mimeKind: "png",
      }),
    ).toBeNull();
  });

  it("rejects malformed Base64 instead of treating it as zero bytes", () => {
    expect(decodeBase64Bytes("not base64!")).toBeNull();
    expect(decodedBase64ByteLength("not base64!")).toBe(-1);
    expect(validateBase64AssetSize("not base64!")?.code).toBe("invalid-payload");
  });
});

describe("sanitizeAssetHint", () => {
  it("replaces unsafe characters with underscore", () => {
    expect(sanitizeAssetHint("a/b\\c d.png")).toBe("a_b_c_d.png");
  });

  it("truncates to 80 chars", () => {
    const long = "a".repeat(200) + ".png";
    expect(sanitizeAssetHint(long).length).toBe(80);
  });
});

describe("generateAssetFileName", () => {
  it("emits sanitized stem + hash + extension", () => {
    const name = generateAssetFileName("screen shot.png", pngBytes, "png");
    expect(name.endsWith(".png")).toBe(true);
    expect(name).toMatch(/-[0-9a-f]{12}\.png$/);
  });

  it("uses mime-derived extension", () => {
    const svg = "<svg></svg>";
    const name = generateAssetFileName("hello.svg", new TextEncoder().encode(svg), "svg");
    expect(name.endsWith(".svg")).toBe(true);
  });
});
