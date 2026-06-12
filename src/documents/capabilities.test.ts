import { describe, expect, it } from "vitest";
import { capabilitiesFor } from "./capabilities";

describe("document capabilities", () => {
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

  it("keeps unknown formats read-only and out of shell actions", () => {
    const caps = capabilitiesFor("unknown");
    expect(caps.canEdit).toBe(false);
    expect(caps.canSaveAs).toBe(false);
    expect(caps.canPrintInApp).toBe(false);
    expect(caps.canSwitchView).toBe(false);
    expect(caps.canReplace).toBe(false);
  });
});
