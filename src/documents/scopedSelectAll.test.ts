// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { isEditableSelectionTarget } from "./scopedSelectAll";

describe("isEditableSelectionTarget", () => {
  it("detects bare and inherited contenteditable regions", () => {
    document.body.innerHTML = `<div contenteditable><span id="child">editable</span></div>`;

    expect(isEditableSelectionTarget(document.querySelector("div"))).toBe(true);
    expect(isEditableSelectionTarget(document.querySelector("#child"))).toBe(true);
  });

  it("does not treat contenteditable=false descendants as editable", () => {
    document.body.innerHTML = `<div contenteditable><span id="child" contenteditable="false">not editable</span></div>`;

    expect(isEditableSelectionTarget(document.querySelector("#child"))).toBe(false);
  });
});
