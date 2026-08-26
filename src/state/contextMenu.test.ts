// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { installNativeContextMenuBlocker } from "./contextMenu";

let cleanup = () => {};

afterEach(() => {
  cleanup();
  cleanup = () => {};
});

describe("installNativeContextMenuBlocker", () => {
  it("prevents the WebView context menu on chrome without stopping app handlers", () => {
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

  it("prevents native Inspect Element on non-HTML document content planes", () => {
    cleanup = installNativeContextMenuBlocker();
    const plane = document.createElement("div");
    plane.dataset.vrContentPlane = "";
    const target = document.createElement("p");
    plane.appendChild(target);
    document.body.appendChild(plane);

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    target.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    plane.remove();
  });
});
