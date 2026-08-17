import { describe, expect, it } from "vitest";
import { LIVE_TAB_LIMIT, liveDocumentPaths, tabMountCounters } from "./tabMountPolicy";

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

  it("keeps a revisited tab live across an A-B-C-A cycle", () => {
    // The reported bug: returning to a tab you left seconds ago cold-remounted it (logged as
    // html:mount / md:cold-mount on every revisit) because only the immediately previous tab
    // survived. Recency has to carry A through B and C for the revisit to be warm.
    const recent: string[] = [];
    const visit = (path: string) => {
      recent.unshift(path);
      return liveDocumentPaths({
        activePath: path,
        previousActivePath: recent[1] ?? null,
        protectedPaths: new Set(),
        recentPaths: recent,
      });
    };

    visit("/a.html");
    visit("/b.md");
    const atC = visit("/c.md");

    expect(atC.has("/a.html")).toBe(true);
  });

  it("bounds the MRU window so a long session cannot keep every tab live", () => {
    const recent = Array.from({ length: LIVE_TAB_LIMIT + 5 }, (_, i) => `/doc-${i}.md`);

    const live = liveDocumentPaths({
      activePath: recent[0],
      previousActivePath: recent[1],
      protectedPaths: new Set(),
      recentPaths: recent,
    });

    expect(live.size).toBe(LIVE_TAB_LIMIT);
    expect(live.has(recent[LIVE_TAB_LIMIT - 1])).toBe(true);
    // Everything past the window ages out — that bound is the whole reason the window exists.
    expect(live.has(recent[LIVE_TAB_LIMIT])).toBe(false);
  });

  it("never evicts a protected document that has aged out of the MRU window", () => {
    // A dirty editor or pending save losing its router would lose the user's work, so protection
    // is additive and deliberately unbounded — it outranks the window.
    const recent = Array.from({ length: LIVE_TAB_LIMIT + 3 }, (_, i) => `/doc-${i}.md`);
    const stale = recent[recent.length - 1];

    const live = liveDocumentPaths({
      activePath: recent[0],
      previousActivePath: recent[1],
      protectedPaths: new Set([stale]),
      recentPaths: recent,
    });

    expect(live.has(stale)).toBe(true);
    expect(live.size).toBe(LIVE_TAB_LIMIT + 1);
  });

  it("reports deterministic live-shell plateau counters", () => {
    const paths = Array.from({ length: 50 }, (_, index) => `/doc-${index}.md`);
    const recent: string[] = [];
    let previous: string | null = null;
    for (const activePath of paths) {
      recent.unshift(activePath);
      const livePaths = liveDocumentPaths({
        activePath,
        previousActivePath: previous,
        protectedPaths: new Set(),
        recentPaths: recent,
      });
      const counters = tabMountCounters(paths, livePaths, new Set());
      // The plateau moved from 2 to the MRU window, but it is still a plateau: walking 50 tabs
      // must never leave more than the window live.
      expect(counters.liveCount).toBeLessThanOrEqual(LIVE_TAB_LIMIT);
      expect(counters.liveCount + counters.shellCount).toBe(paths.length);
      previous = activePath;
    }
  });
});
