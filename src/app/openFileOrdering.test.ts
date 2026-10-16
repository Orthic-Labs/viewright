import { describe, expect, it } from "vitest";
import { handleOpenFileEvent } from "./useDocumentRuntimeEffects";

describe("handleOpenFileEvent", () => {
  it("opens a rapid batch of paths one at a time, in order, surviving a failure", async () => {
    const log: string[] = [];
    let active = 0;
    let maxActive = 0;
    const open = async (path: string) => {
      active++;
      maxActive = Math.max(maxActive, active);
      log.push(`start:${path}`);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      if (path === "b") throw new Error("boom");
      log.push(`end:${path}`);
    };
    for (const p of ["a", "b", "c", "d", "e", "f"]) handleOpenFileEvent(p, open);
    await new Promise((r) => setTimeout(r, 80));
    expect(maxActive).toBe(1);
    expect(log.filter((l) => l.startsWith("start:")).map((l) => l.slice(6))).toEqual([
      "a", "b", "c", "d", "e", "f",
    ]);
  });
});
