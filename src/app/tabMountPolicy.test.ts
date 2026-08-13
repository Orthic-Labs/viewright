import { describe, expect, it } from "vitest";
import { liveDocumentPaths, tabMountCounters } from "./tabMountPolicy";

describe("tab mount policy", () => {
  it("keeps active plus MRU and adds protected documents", () => {
    expect(
      liveDocumentPaths({
        activePath: "/b.md",
        previousActivePath: "/a.md",
        protectedPaths: new Set(["/draft.md"]),
      }),
    ).toEqual(new Set(["/a.md", "/b.md", "/draft.md"]));
  });

  it("reports deterministic live-shell plateau counters", () => {
    const paths = Array.from({ length: 50 }, (_, index) => `/doc-${index}.md`);
    let previous: string | null = null;
    for (const activePath of paths) {
      const livePaths = liveDocumentPaths({
        activePath,
        previousActivePath: previous,
        protectedPaths: new Set(),
      });
      const counters = tabMountCounters(paths, livePaths, new Set());
      expect(counters.liveCount).toBeLessThanOrEqual(counters.ordinaryLiveLimit);
      expect(counters.liveCount + counters.shellCount).toBe(paths.length);
      previous = activePath;
    }
  });
});
