import { describe, expect, it } from "vitest";
import conf from "../../../src-tauri/tauri.conf.json";

const directive = (csp: string, name: string): string[] =>
  (csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${name} `)) ?? "")
    .split(/\s+/)
    .slice(1);

// The main webview ships no inline <script> (index.html uses external /boot.js and a module entry);
// every preview document is served from viewright-preview:// under its own response CSP, never
// srcdoc inside Tauri. So the base CSP must not need 'unsafe-inline' for scripts (#389).
describe("tauri.conf.json base CSP", () => {
  const { csp, dangerousDisableAssetCspModification } = conf.app.security;

  it("script-src has no 'unsafe-inline', 'unsafe-eval', or remote sources", () => {
    const scripts = directive(csp, "script-src");
    expect(scripts).toEqual(["'self'", "'wasm-unsafe-eval'"]);
  });

  it("keeps style-src inline and the preview scheme framable", () => {
    expect(directive(csp, "style-src")).toContain("'unsafe-inline'");
    expect(directive(csp, "frame-src")).toContain("viewright-preview:");
    expect(directive(csp, "frame-src")).toContain("http://viewright-preview.localhost");
  });

  it("still opts script-src and style-src out of Tauri's asset CSP rewriting", () => {
    expect(dangerousDisableAssetCspModification).toEqual(
      expect.arrayContaining(["style-src", "script-src"]),
    );
  });
});
