// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { formatShortcut } from "./platform";

const originalPlatform = window.navigator.platform;

function setPlatform(platform: string) {
  Object.defineProperty(window.navigator, "platform", { configurable: true, value: platform });
}

afterEach(() => setPlatform(originalPlatform));

describe("formatShortcut", () => {
  it("keeps Windows modifier names on non-Mac platforms", () => {
    setPlatform("Win32");
    expect(formatShortcut("Ctrl+Shift+S")).toBe("Ctrl+Shift+S");
  });

  it("uses compact Mac modifier symbols", () => {
    setPlatform("MacIntel");
    expect(formatShortcut("Ctrl+Alt+Shift+S")).toBe("⌘+⌥+⇧+S");
    expect(formatShortcut("Ctrl+Click to follow link")).toBe("⌘+Click to follow link");
  });
});
