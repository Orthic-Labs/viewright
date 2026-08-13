/**
 * Performance event counters for the performance contract.
 *
 * Tracks the six dimensions named in pending.md:
 *  source writes, parse/projection rebuilds, history entries,
 *  preview-generation changes, iframe loads, disk writes.
 *
 * The counters are global singletons so integration tests can
 * reset them, drive a user interaction sequence, then assert
 * exact event counts as per the table in pending.md.
 *
 * Counters increment only on the commit boundary (Done) or
 * explicit save, never on pointer movement, draft typing, or
 * Cancel. Cache misses increment parse/projection counters;
 * cache hits are free.
 */

export interface PerfEventCounters {
  /** Canonical source mutations (core applyCommand or HTML splice). */
  sourceWrites: number;
  /** Parse invocations that actually parsed (cache miss). */
  parseCount: number;
  /** Projection rebuilds that actually rebuilt (cache miss). */
  projectionRebuilds: number;
  /** History entries / undo groups created. */
  historyEntries: number;
  /** Preview generations advanced (rendered-revision change). */
  previewGenerations: number;
  /** Iframe loads triggered (srcDoc swap that would reload). */
  iframeLoads: number;
  /** Disk writes (persist to Tauri). */
  diskWrites: number;
}

const counters: PerfEventCounters = {
  sourceWrites: 0,
  parseCount: 0,
  projectionRebuilds: 0,
  historyEntries: 0,
  previewGenerations: 0,
  iframeLoads: 0,
  diskWrites: 0,
};

export function resetPerfCounters(): void {
  counters.sourceWrites = 0;
  counters.parseCount = 0;
  counters.projectionRebuilds = 0;
  counters.historyEntries = 0;
  counters.previewGenerations = 0;
  counters.iframeLoads = 0;
  counters.diskWrites = 0;
}

export function getPerfCounters(): Readonly<PerfEventCounters> {
  return { ...counters };
}

export function incSourceWrites(delta = 1): void {
  counters.sourceWrites += delta;
}

export function incParseCount(delta = 1): void {
  counters.parseCount += delta;
}

export function incProjectionRebuilds(delta = 1): void {
  counters.projectionRebuilds += delta;
}

export function incHistoryEntries(delta = 1): void {
  counters.historyEntries += delta;
}

export function incPreviewGenerations(delta = 1): void {
  counters.previewGenerations += delta;
}

export function incIframeLoads(delta = 1): void {
  counters.iframeLoads += delta;
}

export function incDiskWrites(delta = 1): void {
  counters.diskWrites += delta;
}

// Legacy aliases used by some test imports
export const perfCounters = counters;
export const markdownPerfCounters = counters;
export const htmlPerfCounters = counters;
export const resetMarkdownPerfCounters = resetPerfCounters;
export const resetHtmlPerfCounters = resetPerfCounters;
export const getMarkdownPerfCounters = getPerfCounters;
export const getHtmlPerfCounters = getPerfCounters;
