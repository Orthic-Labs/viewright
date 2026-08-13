/** Maximum number of ordinary document routers kept paint-warm. */
export const ORDINARY_LIVE_PANE_LIMIT = 2;

export type TabMountPolicyInput = Readonly<{
  activePath: string | null;
  previousActivePath: string | null;
  protectedPaths: ReadonlySet<string>;
}>;

export type TabMountCounters = Readonly<{
  shellCount: number;
  liveCount: number;
  protectedLiveCount: number;
  ordinaryLiveLimit: number;
}>;

/**
 * Active + most-recent panes stay live. Protection is deliberately additive: a draft, dirty editor,
 * or pending save cannot be evicted merely because another tab became active.
 */
export function liveDocumentPaths({
  activePath,
  previousActivePath,
  protectedPaths,
}: TabMountPolicyInput): Set<string> {
  const paths = new Set(protectedPaths);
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
