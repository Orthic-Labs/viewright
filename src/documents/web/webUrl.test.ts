import { describe, expect, it } from "vitest";
import { isReadRightAppOrigin, normalizeLivePreviewUrl, webDisplayTitle, webTabPath } from "./webUrl";

describe("normalizeLivePreviewUrl", () => {
  it("normalizes loopback URLs", () => {
    expect(normalizeLivePreviewUrl("localhost:5173")).toBe("http://localhost:5173/");
    expect(normalizeLivePreviewUrl("http://localhost:5173/app")).toBe("http://localhost:5173/app");
    expect(normalizeLivePreviewUrl("https://localhost:5173/app")).toBe("https://localhost:5173/app");
    expect(normalizeLivePreviewUrl("127.0.0.1:3000/docs")).toBe("http://127.0.0.1:3000/docs");
    expect(normalizeLivePreviewUrl("https://127.0.0.1:8443/")).toBe("https://127.0.0.1:8443/");
    expect(normalizeLivePreviewUrl("http://[::1]:4173/")).toBe("http://[::1]:4173/");
  });

  it("rejects non-loopback and dangerous URLs", () => {
    expect(normalizeLivePreviewUrl("https://example.com")).toBeNull();
    expect(normalizeLivePreviewUrl("file:///tmp/index.html")).toBeNull();
    expect(normalizeLivePreviewUrl("data:text/html,hello")).toBeNull();
    expect(normalizeLivePreviewUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeLivePreviewUrl("not a url")).toBeNull();
    expect(normalizeLivePreviewUrl("")).toBeNull();
  });

  it("identifies the app dev origin separately from loopback validation", () => {
    const url = normalizeLivePreviewUrl("localhost:1422");
    expect(url).toBe("http://localhost:1422/");
    expect(isReadRightAppOrigin(url!, "http://localhost:1422")).toBe(true);
  });
});

describe("webDisplayTitle", () => {
  it("uses compact live and local titles", () => {
    expect(webDisplayTitle({ kind: "url", url: "http://localhost:5173/docs" })).toBe("Live: localhost:5173/docs");
    expect(webTabPath("http://localhost:5173/")).toBe("web:http://localhost:5173/");
  });
});
