import { afterEach, describe, expect, it } from "vitest";
import {
  dirtyPaneMayShell,
  LIVE_TAB_LIMIT,
  liveDocumentPaths,
  tabMountCounters,
} from "./tabMountPolicy";
import { acquireResource, resetResourceCensusForTests, updateResource } from "./resourceCensus";

afterEach(() => resetResourceCensusForTests());

describe("tab mount policy", () => {
  it("allows dirty shells only for externally-owned text or HTML source", () => {
    for (const format of ["txt", "md", "html"]) expect(dirtyPaneMayShell(format, true)).toBe(true);

    for (const format of ["txt", "md", "html", "docx", "pdf", "image", "mdx"])
      expect(dirtyPaneMayShell(format, false)).toBe(false);
    expect(dirtyPaneMayShell("docx", true)).toBe(false);
    expect(dirtyPaneMayShell("pdf", true)).toBe(false);
  });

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

  it("keeps a pinned-state document live regardless of MRU position", () => {
    // Dirty with no external owner — the census's definition of pinned. It sits at the very
    // tail of a recency list far past LIVE_TAB_LIMIT, yet must stay live no matter what.
    const release = acquireResource({
      kind: "docx-editor",
      documentPath: "/pinned.docx",
      format: "docx",
    });
    updateResource(release, { dirty: true, stateExternalized: false });

    const recent = [
      ...Array.from({ length: LIVE_TAB_LIMIT + 5 }, (_, i) => `/doc-${i}.md`),
      "/pinned.docx",
    ];

    const live = liveDocumentPaths({
      activePath: recent[0],
      previousActivePath: recent[1],
      protectedPaths: new Set(),
      recentPaths: recent,
    });

    expect(live.has("/pinned.docx")).toBe(true);
    release();
  });

  it("lets a dirty-but-externalized heavyweight document leave the live set", () => {
    // An edited image after VR-P0-3: dirty, but its edit recipe is externalized, so the census
    // reports it as evictable. Pushed past the MRU budget by a wall of clean light docs, it
    // should age out just like any other ordinary heavyweight candidate.
    const release = acquireResource({
      kind: "image-viewer",
      documentPath: "/edited.png",
      format: "image",
    });
    updateResource(release, { dirty: true, stateExternalized: true });

    const recent = [
      ...Array.from({ length: LIVE_TAB_LIMIT + 5 }, (_, i) => `/doc-${i}.md`),
      "/edited.png",
    ];

    const live = liveDocumentPaths({
      activePath: recent[0],
      previousActivePath: recent[1],
      protectedPaths: new Set(),
      recentPaths: recent,
    });

    expect(live.has("/edited.png")).toBe(false);
    release();
  });

  it("shells a clean heavyweight background pane sooner than a clean lightweight one at the same MRU rank", () => {
    // Active + previous-active spend 2 of the budget unconditionally. Fill the rest down to a
    // 1-slot margin with light docs (weight 1 each), then compare what happens to the
    // next-oldest candidate depending on whether it is heavy or light.
    const filler = Array.from({ length: LIVE_TAB_LIMIT - 3 }, (_, i) => `/filler-${i}.md`);

    const heavyRelease = acquireResource({
      kind: "pdf-document",
      documentPath: "/background.pdf",
      format: "pdf",
    });
    const heavyRecent = ["/active.md", "/previous.md", ...filler, "/background.pdf"];
    const heavyLive = liveDocumentPaths({
      activePath: "/active.md",
      previousActivePath: "/previous.md",
      protectedPaths: new Set(),
      recentPaths: heavyRecent,
    });
    expect(heavyLive.has("/background.pdf")).toBe(false);
    heavyRelease();

    const lightRecent = ["/active.md", "/previous.md", ...filler, "/background.md"];
    const lightLive = liveDocumentPaths({
      activePath: "/active.md",
      previousActivePath: "/previous.md",
      protectedPaths: new Set(),
      recentPaths: lightRecent,
    });
    expect(lightLive.has("/background.md")).toBe(true);
  });

  it("always keeps active and previous-active live even under a heavy-weighted MRU squeeze", () => {
    const heavyFiller = Array.from({ length: LIVE_TAB_LIMIT }, (_, i) => {
      const path = `/heavy-${i}.pdf`;
      acquireResource({ kind: "pdf-document", documentPath: path, format: "pdf" });
      return path;
    });

    const live = liveDocumentPaths({
      activePath: "/active.md",
      previousActivePath: "/previous.md",
      protectedPaths: new Set(),
      recentPaths: [...heavyFiller, "/active.md", "/previous.md"],
    });

    expect(live.has("/active.md")).toBe(true);
    expect(live.has("/previous.md")).toBe(true);
  });

  it("keeps a shelled heavyweight document's cost intact after its census resources are released", () => {
    // Regression for the eviction-cost-decay gap: heavyResourcesForDocument alone answers "what is
    // resident right now", which drops to zero the instant a shelled pane releases its resources.
    // Without a format-derived floor, a shelled heavyweight document would then look like an
    // ordinary weight-1 candidate on the NEXT policy recalculation and could be silently
    // re-admitted into the live window without the user ever activating it.
    const formatByPath = new Map([["/heavy.pdf", "pdf" as const]]);

    // 1. Heavyweight document is mounted — its census entry exists and it correctly costs 2.
    const release = acquireResource({
      kind: "pdf-document",
      documentPath: "/heavy.pdf",
      format: "pdf",
    });
    const filler = Array.from({ length: LIVE_TAB_LIMIT - 3 }, (_, i) => `/filler-${i}.md`);
    const mountedLive = liveDocumentPaths({
      activePath: "/active.md",
      previousActivePath: "/previous.md",
      protectedPaths: new Set(),
      recentPaths: ["/active.md", "/previous.md", ...filler, "/heavy.pdf"],
      formatByPath,
    });
    expect(mountedLive.has("/heavy.pdf")).toBe(false); // budget already exhausted by the filler+weight-2 cost

    // 2. It ages out / becomes shelled, and 3. its census resources are released.
    release();

    // 4. Another tab switch causes policy recalculation — same shape of call, fresh budget.
    const afterShellLive = liveDocumentPaths({
      activePath: "/active.md",
      previousActivePath: "/previous.md",
      protectedPaths: new Set(),
      recentPaths: ["/active.md", "/previous.md", ...filler, "/heavy.pdf"],
      formatByPath,
    });

    // 5. It remains shelled: still too expensive to re-enter the budget, exactly as when it was
    //    resident — NOT re-admitted as a cheap weight-1 candidate merely because it is unmounted.
    expect(afterShellLive.has("/heavy.pdf")).toBe(false);

    // Cross-check: without formatByPath (the pre-fix signal), the same shelled document WOULD look
    // like ordinary weight-1 and get re-admitted — proving the floor is what fixes this, not a
    // coincidence of the filler math.
    const withoutFormatInfo = liveDocumentPaths({
      activePath: "/active.md",
      previousActivePath: "/previous.md",
      protectedPaths: new Set(),
      recentPaths: ["/active.md", "/previous.md", ...filler, "/heavy.pdf"],
    });
    expect(withoutFormatInfo.has("/heavy.pdf")).toBe(true);
  });

  it.each([
    ["/notes.mdx", "mdx"],
    ["web:https://example.test/", "web"],
  ] as const)("keeps shelled %s intrinsically heavyweight", (path, format) => {
    const filler = Array.from({ length: LIVE_TAB_LIMIT - 3 }, (_, i) => `/filler-${i}.md`);
    const release = acquireResource({
      kind: format === "mdx" ? "mdx-iframe" : "web-iframe",
      documentPath: path,
      format,
    });

    release();
    const live = liveDocumentPaths({
      activePath: "/active.md",
      previousActivePath: "/previous.md",
      protectedPaths: new Set(),
      recentPaths: ["/active.md", "/previous.md", ...filler, path],
      formatByPath: new Map([[path, format]]),
    });

    expect(live.has(path)).toBe(false);
  });

  it("bounds a mixed ten-tab MDX/Web stress session after iframe release", () => {
    const paths = Array.from({ length: 10 }, (_, i) =>
      i % 2 === 0 ? `/notes-${i}.mdx` : `web:https://example.test/${i}`,
    );
    const releases = paths.map((path, i) =>
      acquireResource({
        kind: i % 2 === 0 ? "mdx-iframe" : "web-iframe",
        documentPath: path,
        format: i % 2 === 0 ? "mdx" : "web",
      }),
    );
    for (const release of releases) release();

    const live = liveDocumentPaths({
      activePath: paths[0],
      previousActivePath: paths[1],
      protectedPaths: new Set(),
      recentPaths: paths,
      formatByPath: new Map(paths.map((path, i) => [path, i % 2 === 0 ? "mdx" : "web"])),
    });

    expect(live.size).toBeLessThanOrEqual(LIVE_TAB_LIMIT);
    expect(live.has(paths[0])).toBe(true);
    expect(live.has(paths[1])).toBe(true);
  });
});
