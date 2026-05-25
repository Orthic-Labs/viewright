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
});
