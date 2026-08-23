import { describe, expect, it, vi } from "vitest";
import { releaseAppEventListener } from "./AppLifecycle";

describe("releaseAppEventListener", () => {
  it("contains a synchronous teardown failure", () => {
    expect(() =>
      releaseAppEventListener(() => {
        throw new Error("listener already gone");
      }),
    ).not.toThrow();
  });

  it("contains an asynchronous teardown failure", async () => {
    const unlisten = vi.fn(async () => {
      throw new Error("listener already gone");
    });

    releaseAppEventListener(unlisten);
    await Promise.resolve();
    await Promise.resolve();

    expect(unlisten).toHaveBeenCalledOnce();
  });
});
