import { describe, expect, it, vi } from "vitest";
import { waitFor } from "./qa-browser-functional-helpers.mjs";

describe("browser QA waitFor", () => {
  it("coerces readiness probes inside the page before CDP serializes them", async () => {
    const send = vi.fn(async () => ({ result: { value: true } }));

    await waitFor({ send }, "app ready", "document.querySelector('#app')");

    expect(send).toHaveBeenCalledWith("Runtime.evaluate", {
      expression: "Boolean(document.querySelector('#app'))",
      awaitPromise: true,
      returnByValue: true,
    });
  });
});
