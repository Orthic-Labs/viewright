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
  it("keeps production app-origin scripts external-only", () => {
    const configPath = resolve(process.cwd(), "src-tauri", "tauri.conf.json");
    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      app: { security: { csp: string; devCsp: string } };
    };

    expect(directive(config.app.security.csp, "script-src")).not.toContain("'unsafe-inline'");
    expect(config.app.security.devCsp).toContain("'unsafe-inline'");
  });
});
