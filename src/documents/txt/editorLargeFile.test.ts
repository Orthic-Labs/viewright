import { describe, expect, it } from "vitest";
import { runEditorLargeFileBenchmark } from "./textEditing";

describe("editor large-file benchmark", () => {
  it("keeps Markdown-source text operations inside the V1 performance gates", () => {
    const result = runEditorLargeFileBenchmark();

    expect(result.bytes).toBeGreaterThanOrEqual(1024 * 1024);
    expect(result.openMs).toBeLessThanOrEqual(250);
    expect(result.typingP95Ms).toBeLessThanOrEqual(50);
    expect(result.typingMaxMs).toBeLessThanOrEqual(150);
  });
});
