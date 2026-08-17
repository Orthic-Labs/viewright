/** Maximum number of ordinary document routers kept paint-warm (DocumentRouterTable's own limit). */
export const ORDINARY_LIVE_PANE_LIMIT = 2;

// Original policy (protected ∪ active ∪ previousActive) cold-remounted every tab on a A→B→C→A cycle,
// which reads as a bug in ordinary use even though it was the deliberate stress-test-tuned plateau from
// 553d6b55. An MRU window keeps recently-visited tabs mounted (not paint-warm — see DocumentRouterTable's
// separate, still-tight isPaintWarm) so returning to a tab you left seconds ago doesn't cold-mount it.
// 8 is generous headroom above the 2-pane paint-warm limit while still bounding a 50-tab stress session.
export const LIVE_TAB_LIMIT = 8;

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
 * Active + previous-active + an MRU window of recently-active panes stay live. Protection is
 * deliberately additive and unbounded: a draft, dirty editor, or pending save cannot be evicted
 * merely because another tab became active or aged out of the MRU window.
 */
export function liveDocumentPaths({
  activePath,
  previousActivePath,
  protectedPaths,
  recentPaths = [],
}: TabMountPolicyInput): Set<string> {
  const paths = new Set(protectedPaths);
  for (const path of recentPaths.slice(0, LIVE_TAB_LIMIT)) paths.add(path);
  if (previousActivePath) paths.add(previousActivePath);
  if (activePath) paths.add(activePath);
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
