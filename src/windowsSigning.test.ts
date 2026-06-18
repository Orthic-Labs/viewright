import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Windows signing wiring", () => {
  it("keeps the Windows signCommand pointed at the repo wrapper", () => {
    const config = JSON.parse(readFileSync(resolve(process.cwd(), "src-tauri", "tauri.conf.json"), "utf8")) as {
      bundle: { windows: { signCommand?: string } };
    };
    expect(config.bundle.windows.signCommand).toBe(
      "powershell -ExecutionPolicy Bypass -File ../scripts/sign-windows.ps1 %1",
    );
  });
});
