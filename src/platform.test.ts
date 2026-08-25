// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { formatShortcut, isMac, isWindows } from "./platform";

const originalPlatform = window.navigator.platform;

function setPlatform(platform: string) {
  Object.defineProperty(window.navigator, "platform", { configurable: true, value: platform });
}

afterEach(() => {
  setPlatform(originalPlatform);
  window.history.replaceState({}, "", "/");
});

describe("platform detection", () => {
  it("distinguishes native Mac and Windows platforms", () => {
    setPlatform("MacIntel");
    expect(isMac()).toBe(true);
    expect(isWindows()).toBe(false);

    setPlatform("Win32");
    expect(isMac()).toBe(false);
    expect(isWindows()).toBe(true);
  });

  it("supports deterministic cross-platform browser QA overrides", () => {
    setPlatform("MacIntel");
    window.history.replaceState({}, "", "/?qa=1&qaPlatform=windows");
    expect(isMac()).toBe(false);
    expect(isWindows()).toBe(true);
  });
});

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
