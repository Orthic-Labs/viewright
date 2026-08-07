import { describe, expect, it } from "vitest";

import { validateCodeLanguage } from "./validateMarkdown";

describe("validateCodeLanguage", () => {
  it("accepts bundled Shiki languages and aliases", async () => {
    await expect(validateCodeLanguage("javascript")).resolves.toBeNull();
    await expect(validateCodeLanguage(" JS ")).resolves.toBeNull();
  });

  it("rejects unknown languages", async () => {
    await expect(validateCodeLanguage("definitely-not-a-language")).resolves.toBe(
      "Unknown language: definitely-not-a-language.",
    );
  });
});
