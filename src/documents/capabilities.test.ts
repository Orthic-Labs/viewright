import { describe, expect, it } from "vitest";
import { canReplace, capabilitiesFor } from "./capabilities";

describe("document capabilities", () => {
  it("shares the shell replace predicate with the capability map", () => {
    expect(canReplace("md")).toBe(capabilitiesFor("md").canReplace);
    expect(canReplace("image")).toBe(capabilitiesFor("image").canReplace);
  });

  it("treats images as editable but not text-replaceable, without a shell view switch", () => {
    const caps = capabilitiesFor("image");
    expect(caps.canEdit).toBe(true);
    expect(caps.canSaveAs).toBe(true);
    expect(caps.canPrintInApp).toBe(true);
    expect(caps.canSwitchView).toBe(false);
    expect(caps.canReplace).toBe(false);
  });

  it("treats DOCX as editor-bridge editable with Save As but without shell print", () => {
    const caps = capabilitiesFor("docx");
    expect(caps.canEdit).toBe(true);
    expect(caps.canSaveAs).toBe(true);
    expect(caps.canPrintInApp).toBe(false);
    expect(caps.canSwitchView).toBe(false);
    expect(caps.canReplace).toBe(false);
  });

  it("exposes PDF Save and Save As for annotation edits", () => {
    const caps = capabilitiesFor("pdf");
    expect(caps.canEdit).toBe(true);
    expect(caps.canSaveAs).toBe(true);
    expect(caps.canPrintInApp).toBe(true);
  });

  it("keeps unknown formats read-only and out of shell actions", () => {
    const caps = capabilitiesFor("unknown");
    expect(caps.canEdit).toBe(false);
    expect(caps.canSaveAs).toBe(false);
    expect(caps.canPrintInApp).toBe(false);
    expect(caps.canSwitchView).toBe(false);
    expect(caps.canReplace).toBe(false);
  });

  // MDX is JSX-execution content rendered in a sandboxed iframe, but the SHELL capabilities are
  // identical to .md: editable text, view switch (preview/source), text replace, save-as,
  // print. The preview's security model (sandbox) is owned by the viewer, not the capabilities.
  it("treats MDX as editable + view-switch + replace, identical to md", () => {
    const mdx = capabilitiesFor("mdx");
    const md = capabilitiesFor("md");
    expect(mdx).toEqual(md);
    expect(mdx.canEdit).toBe(true);
    expect(mdx.canSaveAs).toBe(true);
    expect(mdx.canPrintInApp).toBe(true);
    expect(mdx.canSwitchView).toBe(true);
    expect(mdx.canReplace).toBe(true);
  });
});
