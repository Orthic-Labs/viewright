import { describe, expect, it } from "vitest";
import { allowOrigin, corsHeaders } from "./cors";

describe("allowOrigin", () => {
  it("allows the production site", () => {
    expect(allowOrigin("https://viewright.cc")).toBe("https://viewright.cc");
    expect(allowOrigin("https://www.viewright.cc")).toBe("https://www.viewright.cc");
  });

  it("allows local desktop and dev origins", () => {
    expect(allowOrigin("https://tauri.localhost")).toBe("https://tauri.localhost");
    expect(allowOrigin("tauri://localhost")).toBe("tauri://localhost");
    expect(allowOrigin("http://localhost:1422")).toBe("http://localhost:1422");
    expect(allowOrigin("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
  });

  it("falls back to the production origin for unknown websites", () => {
    expect(allowOrigin("https://evil.example")).toBe("https://viewright.cc");
  });

  it("keeps non-browser callers permissive", () => {
    expect(allowOrigin(null)).toBe("*");
    expect(corsHeaders(null, "GET, OPTIONS")["Access-Control-Allow-Origin"]).toBe("*");
  });
});
