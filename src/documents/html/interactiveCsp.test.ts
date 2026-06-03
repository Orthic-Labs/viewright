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
      app: { security: { csp: string; devCsp: string; dangerousDisableAssetCspModification: string[] } };
    };

    expect(config.app.security.dangerousDisableAssetCspModification).toContain("script-src");
    for (const policy of [config.app.security.csp, config.app.security.devCsp]) {
      expect(directive(policy, "script-src")).toContain("'unsafe-inline'");
    }
  });
});
