import { describe, expect, it } from "vitest";
import { MarkdownValidationOrchestrator } from "./markdownAnalysisOrchestrator";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("MarkdownValidationOrchestrator", () => {
  it("drops a stale overlapping result that resolves after a newer request", async () => {
    const gates = [deferred<string>(), deferred<string>()];
    let call = 0;
    const orchestrator = new MarkdownValidationOrchestrator<string, string>(
      () => gates[call++].promise,
    );

    const first = orchestrator.validate(1, "old");
    const second = orchestrator.validate(2, "new");

    // The newer request resolves first, then the older one resolves last.
    gates[1].resolve("new-result");
    expect(await second).toEqual({ revision: 2, value: "new-result" });

    gates[0].resolve("old-result");
    expect(await first).toBeNull();
  });

  it("drops an in-flight result after invalidate()", async () => {
    const gate = deferred<string>();
    const orchestrator = new MarkdownValidationOrchestrator<string, string>(
      () => gate.promise,
    );

    const pending = orchestrator.validate(1, "doc");
    orchestrator.invalidate();
    gate.resolve("late-result");

    expect(await pending).toBeNull();
  });

  it("delivers the latest result when no later request supersedes it", async () => {
    const orchestrator = new MarkdownValidationOrchestrator<string, string>(
      async (value) => `validated:${value}`,
    );

    const stale = orchestrator.validate(1, "a");
    const latest = orchestrator.validate(2, "b");

    expect(await latest).toEqual({ revision: 2, value: "validated:b" });
    expect(await stale).toBeNull();
  });
});
