import { documentHasPinnedState, heavyResourcesForDocument } from "./resourceCensus";

/** Maximum number of ordinary document routers kept paint-warm (DocumentRouterTable's own limit). */
export const ORDINARY_LIVE_PANE_LIMIT = 2;

// Original policy (protected ∪ active ∪ previousActive) cold-remounted every tab on a A→B→C→A cycle,
// which reads as a bug in ordinary use even though it was the deliberate stress-test-tuned plateau from
// 553d6b55. An MRU window keeps recently-visited tabs mounted (not paint-warm — see DocumentRouterTable's
// separate, still-tight isPaintWarm) so returning to a tab you left seconds ago doesn't cold-mount it.
// 8 is generous headroom above the 2-pane paint-warm limit while still bounding a 50-tab stress session.
//
// The window is a resource BUDGET, not a slot count: a document currently holding a heavy runtime
// (docx-editor, pdf-document, html-iframe, image-viewer, …) consumes more of it than a light or
// medium one, so heavyweight background panes shell sooner than lightweight ones at the same MRU
// rank. This makes the limit resource-aware without lowering it — VR-P0-4.
export const LIVE_TAB_LIMIT = 8;

/** Heavy documents consume more of the MRU budget than light/medium ones, so they age out sooner. */
const HEAVY_CANDIDATE_WEIGHT = 2;
const ORDINARY_CANDIDATE_WEIGHT = 1;

function candidateWeight(path: string): number {
  return heavyResourcesForDocument(path) > 0 ? HEAVY_CANDIDATE_WEIGHT : ORDINARY_CANDIDATE_WEIGHT;
}

export type TabMountPolicyInput = Readonly<{
  activePath: string | null;
  previousActivePath: string | null;
  protectedPaths: ReadonlySet<string>;
  /** Recently-active paths, most-recent-first. Only the first LIVE_TAB_LIMIT entries stay live. */
  recentPaths?: readonly string[];
}>;

export type TabMountCounters = Readonly<{
  shellCount: number;
  liveCount: number;
  protectedLiveCount: number;
  ordinaryLiveLimit: number;
}>;

/**
 * Active + previous-active + a resource-weighted MRU window of recently-active panes stay live.
 * `protectedPaths` protection is deliberately additive and unbounded: a draft or pending save
 * cannot be evicted merely because another tab became active or aged out of the MRU window.
 *
 * Beyond that, every candidate is checked against the resource census before it can age out:
 * a document reporting pinned state (dirty with no external owner — `documentHasPinnedState`)
 * is kept live no matter its MRU rank or weight, full stop — there is no limit or heuristic that
 * overrides this. A document whose state is dirty-but-externalized, or simply clean, competes for
 * the MRU budget like any other, weighted by `heavyResourcesForDocument` so heavyweight panes
 * shell out before lightweight ones at the same recency.
 */
export function liveDocumentPaths({
  activePath,
  previousActivePath,
  protectedPaths,
  recentPaths = [],
}: TabMountPolicyInput): Set<string> {
  const paths = new Set(protectedPaths);
  let budget = LIVE_TAB_LIMIT;

  // Active and previous-active are unconditionally live, but they still spend from the same
  // shared budget as everything else — otherwise the window would exceed LIVE_TAB_LIMIT whenever
  // they also show up in recentPaths (which they normally do).
  for (const path of [activePath, previousActivePath]) {
    if (!path || paths.has(path)) continue;
    paths.add(path);
    budget = Math.max(0, budget - candidateWeight(path));
  }

  for (const path of recentPaths) {
    if (paths.has(path)) continue;
    if (documentHasPinnedState(path)) {
      // Never evict a pane with pinned state. No heuristic, no limit, no exception.
      paths.add(path);
      continue;
    }
    const weight = candidateWeight(path);
    if (weight > budget) continue;
    paths.add(path);
    budget -= weight;
  }
  return paths;
}

/** Deterministic observability for stress tests & diagnostics; never reads wall-clock time. */
export function tabMountCounters(
  documentPaths: readonly string[],
  livePaths: ReadonlySet<string>,
  protectedPaths: ReadonlySet<string>,
): TabMountCounters {
  let protectedLiveCount = 0;
  for (const path of documentPaths)
    if (livePaths.has(path) && protectedPaths.has(path)) protectedLiveCount++;
  const liveCount = documentPaths.filter((path) => livePaths.has(path)).length;
  return {
    shellCount: documentPaths.length - liveCount,
    liveCount,
    protectedLiveCount,
    ordinaryLiveLimit: ORDINARY_LIVE_PANE_LIMIT,
  };
}
