// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPdfLinkService, type PdfLinkActions } from "./pdfLinkService";

const openExternal = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../state/tauriBridge", () => ({ openExternal }));

function makeActions(overrides: Partial<PdfLinkActions> = {}): PdfLinkActions {
  return {
    goToDest: vi.fn(),
    goToPage: vi.fn(),
    currentPage: () => 3,
    pagesCount: () => 10,
    ...overrides,
  };
}

describe("createPdfLinkService", () => {
  beforeEach(() => {
    openExternal.mockClear();
  });

  it("opens safe external URLs through openExternal and never puts the URL in href", () => {
    const svc = createPdfLinkService(makeActions());
    const link = document.createElement("a");
    svc.addLinkAttributes(link, "https://example.com/spec.pdf");

    expect(link.getAttribute("href")).toBe("#");
    expect(link.title).toBe("https://example.com/spec.pdf");
    expect(link.rel).toBe("noopener noreferrer");

    const clicked = link.dispatchEvent(new MouseEvent("click", { cancelable: true }));
    expect(clicked).toBe(false); // preventDefault fired — the webview never navigates
    expect(openExternal).toHaveBeenCalledWith("https://example.com/spec.pdf");
  });

  it("blocks non-http(s)/mailto schemes from a malicious document", () => {
    const svc = createPdfLinkService(makeActions());
    for (const url of [
      "javascript:alert(1)",
      "file:///etc/passwd",
      "vbscript:x",
      "data:text/html,x",
    ]) {
      const link = document.createElement("a");
      svc.addLinkAttributes(link, url);
      link.dispatchEvent(new MouseEvent("click", { cancelable: true }));
      link.dispatchEvent(new MouseEvent("auxclick", { cancelable: true }));
    }
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("allows mailto and intercepts middle-click (auxclick) too", () => {
    const svc = createPdfLinkService(makeActions());
    const link = document.createElement("a");
    svc.addLinkAttributes(link, "mailto:hi@example.com");
    const aux = link.dispatchEvent(new MouseEvent("auxclick", { cancelable: true }));
    expect(aux).toBe(false);
    expect(openExternal).toHaveBeenCalledWith("mailto:hi@example.com");
  });

  it("delegates internal destinations and page jumps to the live actions", () => {
    const actions = makeActions();
    const svc = createPdfLinkService(actions);
    const dest = ["ref", { name: "XYZ" }];
    svc.goToDestination(dest);
    expect(actions.goToDest).toHaveBeenCalledWith(dest);
    svc.goToPage(7);
    expect(actions.goToPage).toHaveBeenCalledWith(7);
  });

  it("maps page-navigation named actions and ignores the rest", () => {
    const actions = makeActions();
    const svc = createPdfLinkService(actions);
    svc.executeNamedAction("NextPage");
    svc.executeNamedAction("PrevPage");
    svc.executeNamedAction("FirstPage");
    svc.executeNamedAction("LastPage");
    svc.executeNamedAction("Print");
    expect(vi.mocked(actions.goToPage).mock.calls).toEqual([[4], [2], [1], [10]]);
  });

  it("returns null attachment content so attachment links are inert, not throwing", async () => {
    const svc = createPdfLinkService(makeActions());
    await expect(svc.getAttachmentContent("att1")).resolves.toBeNull();
  });
});
