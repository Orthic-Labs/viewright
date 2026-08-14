import { describe, expect, it } from "vitest";
import { bridgeScript } from "./htmlBridgeScript";

describe("bridgeScript", () => {
  it("keeps transparent-background detection intact in emitted iframe code", () => {
    const script = bridgeScript("session");

    expect(script).toContain(
      String.raw`normalized.match(/^(?:rgba|hsla)\([^)]*,\s*([\d.]+)\s*\)$/)`,
    );
    expect(script).toContain("backgroundElement = backgroundElement.parentElement");
  });
});
