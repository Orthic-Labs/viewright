// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";
import { docxPrintMarkup } from "./docxPrint";

function source(markup: string): HTMLElement {
  const root = document.createElement("div");
  root.className = "paged-editor__pages";
  root.innerHTML = markup;
  return root;
}

describe("docxPrintMarkup", () => {
  it("removes Eigenpal's empty trailing layout page", () => {
    const markup = docxPrintMarkup(
      source(`
      <div class="layout-page"><div class="layout-page-content"><p>Release notes</p></div></div>
      <div class="layout-page"><div class="layout-page-content"></div></div>
    `),
    );
    const printed = document.createElement("div");
    printed.innerHTML = markup;

    expect(printed.querySelectorAll(".layout-page")).toHaveLength(1);
    expect(printed.textContent).toContain("Release notes");
  });

  it("keeps empty pages between printable pages", () => {
    const markup = docxPrintMarkup(
      source(`
      <div class="layout-page"><div class="layout-page-content">One</div></div>
      <div class="layout-page"><div class="layout-page-content"></div></div>
      <div class="layout-page"><div class="layout-page-content">Three</div></div>
    `),
    );
    const printed = document.createElement("div");
    printed.innerHTML = markup;
    const pages = printed.querySelectorAll<HTMLElement>(".layout-page");

    expect(pages).toHaveLength(3);
    expect(pages[0].style.breakAfter).toBe("page");
    expect(pages[1].style.breakAfter).toBe("page");
    expect(pages[2].style.breakAfter).toBe("");
  });
});
