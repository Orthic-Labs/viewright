import { describe, expect, it } from "vitest";
import { PREVIEW_SCHEME, previewFrameSrc } from "./previewFrame";

const TOKEN = "ab".repeat(32);

describe("previewFrameSrc", () => {
  it("builds the macOS custom-scheme form", () => {
    const convert = (t: string, s: string) => `${s}://localhost/${t}`;
    expect(previewFrameSrc(TOKEN, convert)).toBe(`viewright-preview://localhost/${TOKEN}`);
  });

  it("builds the Windows/WebView2 http .localhost form", () => {
    const convert = (t: string, s: string) => `http://${s}.localhost/${t}`;
    expect(previewFrameSrc(TOKEN, convert)).toBe(`http://viewright-preview.localhost/${TOKEN}`);
  });

  it("converts under the preview scheme, never a path", () => {
    let seen = "";
    previewFrameSrc(TOKEN, (_t, s) => {
      seen = s;
      return "x";
    });
    expect(seen).toBe(PREVIEW_SCHEME);
  });

  it("rejects anything that is not a 256-bit lowercase hex token", () => {
    const convert = (t: string, s: string) => `${s}://localhost/${t}`;
    for (const bad of ["", "abc", "/etc/passwd", "../x", TOKEN.toUpperCase(), `${TOKEN}0`]) {
      expect(() => previewFrameSrc(bad, convert)).toThrow();
    }
  });
});
