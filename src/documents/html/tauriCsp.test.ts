import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function directive(policy: string, name: string): string[] {
  const segment = policy
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `));
  return segment ? segment.split(/\s+/).slice(1) : [];
}

describe("interactive HTML CSP", () => {
  it("allows the sandboxed srcdoc bridge to execute in packaged WebView2", () => {
    const configPath = resolve(process.cwd(), "src-tauri", "tauri.conf.json");
    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      app: {
        security: { csp: string; devCsp: string; dangerousDisableAssetCspModification: string[] };
      };
    };

    expect(config.app.security.dangerousDisableAssetCspModification).toContain("script-src");
    for (const policy of [config.app.security.csp, config.app.security.devCsp]) {
      expect(directive(policy, "script-src")).toContain("'unsafe-inline'");
    }
  });

  it("allows local MDX runtime evaluation inside sandboxed srcdoc frames", () => {
    const configPath = resolve(process.cwd(), "src-tauri", "tauri.conf.json");
    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      app: { security: { csp: string; devCsp: string } };
    };

    for (const policy of [config.app.security.csp, config.app.security.devCsp]) {
      expect(directive(policy, "script-src")).toContain("'unsafe-eval'");
    }
  });

  // INTENTIONAL RELAXATION (2026-06-06, browser-parity for the interactive preview — see
  // docs/ARCHITECTURE.md): the app CSP must allow remote http:/https: scripts AND
  // network, because a sandboxed `srcdoc` iframe INHERITS the embedder CSP and intersects it with
  // its own meta CSP. With `script-src 'self' 'unsafe-inline'` only, CDN libs (GSAP/three.js/etc.)
  // are silently blocked in PACKAGED builds — coderight/mailright animations went static (fixed in
  // e6fbbe4). This guard fails loud if a future "CSP hardening" re-locks it. The opaque-origin
  // sandbox (HtmlDocument.test.tsx: allow-scripts, never allow-same-origin) is the real wall — NOT
  // the CSP. Do NOT delete these assertions to satisfy an audit; redesign the runtime instead.
  it("keeps remote scripts + network allowed (CDN-driven pages must animate in packaged WebView2)", () => {
    const configPath = resolve(process.cwd(), "src-tauri", "tauri.conf.json");
    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      app: { security: { csp: string; devCsp: string } };
    };
    for (const policy of [config.app.security.csp, config.app.security.devCsp]) {
      const scriptSrc = directive(policy, "script-src");
      expect(scriptSrc).toContain("http:");
      expect(scriptSrc).toContain("https:");
      const connectSrc = directive(policy, "connect-src");
      expect(connectSrc).toContain("http:");
      expect(connectSrc).toContain("https:");
    }
  });
});
