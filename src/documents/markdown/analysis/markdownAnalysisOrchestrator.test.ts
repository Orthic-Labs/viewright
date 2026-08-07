import { describe, expect, it } from "vitest";
import { MarkdownValidationOrchestrator } from "./markdownAnalysisOrchestrator";

describe("MarkdownValidationOrchestrator", () => {
  it("discards a stale validator result", async () => {
    let finishOld: ((value: string | null) => void) | undefined;
    const orchestrator = new MarkdownValidationOrchestrator<string>((value) =>
      value === "old"
        ? new Promise((resolve) => {
            finishOld = resolve;
          })
        : Promise.resolve(null),
    );
    const old = orchestrator.validate(4, "old");
    const current = await orchestrator.validate(5, "current");
    finishOld?.("old error");
    expect(current).toEqual({ revision: 5, value: null });
    expect(await old).toBeNull();
  });
});
