// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { installNativeContextMenuBlocker } from "./contextMenu";

let cleanup = () => {};

afterEach(() => {
  cleanup();
  cleanup = () => {};
});

describe("installNativeContextMenuBlocker", () => {
  it("prevents the WebView/Chromium context menu without stopping app handlers", () => {
    cleanup = installNativeContextMenuBlocker();
    let bubbled = false;
    document.body.addEventListener("contextmenu", () => {
      bubbled = true;
    });

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(bubbled).toBe(true);
  });
});
