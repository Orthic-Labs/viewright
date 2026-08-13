/**
 * Deterministic source-map reconciliation.
 *
 * Given an old {@link MarkdownSourceMap}, a new logical source, a
 * {@link MarkdownChangeMap} mapping old positions to new positions,
 * and an {@link MarkdownNodeIdFactory} for minting new IDs, this
 * module produces a new source-map whose node IDs are preserved
 * across edits whenever possible.
 *
 * The algorithm runs in five deterministic passes per Packet 02
 * §12.9. Two nodes are considered matched only after they are
 * committed to `assignedOld` and `assignedNew`. Deleted nodes are
 * never reassigned to unrelated new nodes.
 */

import { rangeOf, isValidRange } from "./MarkdownSourceMap";
import type {
  MarkdownSourceMap,
  MarkdownSourceNode,
  MarkdownSourceNodeCandidate,
} from "./MarkdownSourceMap";
import type { MarkdownNodeId } from "./MarkdownNodeIdFactory";
import { buildMarkdownSourceMapCandidates } from "./buildMarkdownSourceMap";
import GithubSlugger from "github-slugger";

/**
 * Inputs for {@link reconcileMarkdownSourceMap}.
 */
export interface MarkdownReconcileOptions {
  readonly oldMap: MarkdownSourceMap;
  readonly newLogicalSource: string;
  readonly newRevision: number;
  /**
   * Change-map describing how positions in the old logical source
   * map to positions in the new logical source.
   */
  readonly changeMap: MarkdownChangeMapLike;
  /**
   * Explicit node IDs the caller wants preserved across the
   * reconciliation. Order matters: the algorithm honors the
   * request order.
   */
  readonly preserveNodeIds?: readonly MarkdownNodeId[];
  readonly ids: MarkdownNodeIdFactoryLike;
}

/**
 * Minimal change-map surface used by reconciliation. The full
 * {@link import("./MarkdownChangeMap").MarkdownChangeMap} satisfies
 * this contract.
 */
export interface MarkdownChangeMapLike {
  mapRange(from: number, to: number): { from: number; to: number; deleted: boolean };
  readonly changes?: readonly {
    fromA: number;
    toA: number;
    fromB: number;
    toB: number;
  }[];
}

/**
 * Minimal ID-factory surface used by reconciliation. The full
 * {@link import("./MarkdownNodeIdFactory").MarkdownNodeIdFactory}
 * satisfies this contract.
 */
export interface MarkdownNodeIdFactoryLike {
  create(): MarkdownNodeId;
}

const KIND_MATCH_THRESHOLD = 300;
const STRUCTURAL_THRESHOLD = 450;

export function reconcileMarkdownSourceMap(options: MarkdownReconcileOptions): MarkdownSourceMap {
  const local = reconcileSingleTopLevelChange(options);
  if (local) return local;
  const { oldMap, newLogicalSource, newRevision, changeMap, ids } = options;
  const preserveOrder = options.preserveNodeIds ?? [];

  const built = buildMarkdownSourceMapCandidates(newLogicalSource);
  const newCandidates = built.candidates;

  const assignedOld = new Set<MarkdownNodeId>();
  const assignedNew = new Map<number, MarkdownNodeId>();

  // Pre-build a parent-id index for old nodes.
  const oldParentById = new Map<MarkdownNodeId, MarkdownNodeId | null>();
  for (const node of oldMap.nodes) {
    oldParentById.set(node.id, node.parentId);
  }

  // Pass 1: explicit preserved targets.
  for (const preserveId of preserveOrder) {
    const oldNode = oldMap.nodes.find((n) => n.id === preserveId);
    if (!oldNode) continue;
    const mapped = changeMap.mapRange(oldNode.range.from, oldNode.range.to);
    const parentId = oldParentById.get(preserveId) ?? null;
    const bestIdx = pickBestCandidate(newCandidates, oldNode, mapped, parentId, assignedNew);
    if (bestIdx === null) continue;
    const score = computeScore(
      oldNode,
      newCandidates[bestIdx],
      mapped,
      oldParentMatchesParent(parentId, newCandidates[bestIdx].parentCandidateIndex, assignedNew),
    );
    if (score < KIND_MATCH_THRESHOLD) continue;
    assignedOld.add(preserveId);
    assignedNew.set(bestIdx, preserveId);
  }
  // Pass 2: exact raw fingerprint.
  for (let i = 0; i < oldMap.nodes.length; i++) {
    const oldNode = oldMap.nodes[i];
    if (assignedOld.has(oldNode.id)) continue;
    const mapped = changeMap.mapRange(oldNode.range.from, oldNode.range.to);
    const bestIdx = pickBestByExactFingerprint(newCandidates, oldNode, mapped, assignedNew);
    if (bestIdx === null) continue;
    assignedOld.add(oldNode.id);
    assignedNew.set(bestIdx, oldNode.id);
  }
  // Pass 3: structural overlap.
  // Top-level pass.
  for (let i = 0; i < oldMap.nodes.length; i++) {
    const oldNode = oldMap.nodes[i];
    if (assignedOld.has(oldNode.id)) continue;
    if (oldNode.parentId !== null) continue;
    const mapped = changeMap.mapRange(oldNode.range.from, oldNode.range.to);
    const bestIdx = pickBestByStructuralOverlap(newCandidates, oldNode, mapped, null, assignedNew);
    if (bestIdx === null) continue;
    const score = computeScore(
      oldNode,
      newCandidates[bestIdx],
      mapped,
      oldParentMatchesParent(
        oldParentById.get(oldNode.id) ?? null,
        newCandidates[bestIdx].parentCandidateIndex,
        assignedNew,
      ),
    );
    if (score < STRUCTURAL_THRESHOLD) continue;
    assignedOld.add(oldNode.id);
    assignedNew.set(bestIdx, oldNode.id);
  }
  // Nested pass: only re-consider nodes whose parent was matched.
  for (let i = 0; i < oldMap.nodes.length; i++) {
    const oldNode = oldMap.nodes[i];
    if (assignedOld.has(oldNode.id)) continue;
    if (oldNode.parentId === null) continue;
    if (!assignedOld.has(oldNode.parentId)) continue;
    const mapped = changeMap.mapRange(oldNode.range.from, oldNode.range.to);
    const bestIdx = pickBestByStructuralOverlap(
      newCandidates,
      oldNode,
      mapped,
      oldNode.parentId,
      assignedNew,
    );
    if (bestIdx === null) continue;
    const score = computeScore(oldNode, newCandidates[bestIdx], mapped, true);
    if (score < STRUCTURAL_THRESHOLD) continue;
    assignedOld.add(oldNode.id);
    assignedNew.set(bestIdx, oldNode.id);
  }

  // Pass 4: order-preserving fingerprint LCS, top-level only.
  const oldTop = oldMap.nodes.filter((n) => n.parentId === null);
  const newTopCandidates = newCandidates
    .map((c, idx) => ({ candidate: c, idx }))
    .filter((entry) => entry.candidate.parentCandidateIndex === null);
  const oldUnmatched = oldTop
    .map((n, idx) => ({ node: n, idx }))
    .filter((entry) => !assignedOld.has(entry.node.id));
  const newUnmatched = newTopCandidates
    .map((entry) => entry)
    .filter((entry) => !assignedNew.has(entry.idx));
  if (
    oldUnmatched.length <= 500 &&
    newUnmatched.length <= 500 &&
    oldUnmatched.length > 0 &&
    newUnmatched.length > 0
  ) {
    runLcsPass(oldUnmatched, newUnmatched, assignedOld, assignedNew, oldMap, newCandidates);
  } else if (oldUnmatched.length > 0 && newUnmatched.length > 0) {
    runUniqueFingerprintPass(oldUnmatched, newUnmatched, assignedOld, assignedNew);
  }

  // Pass 5: mint IDs for unmatched candidates.
  for (let i = 0; i < newCandidates.length; i++) {
    if (assignedNew.has(i)) continue;
    assignedNew.set(i, ids.create());
  }

  // Build the final node list.
  const nodes: MarkdownSourceNode[] = [];
  const topLevelStarts: number[] = [];
  let lastTopLevelIndex = -1;
  for (let i = 0; i < newCandidates.length; i++) {
    const candidate = newCandidates[i];
    const id = assignedNew.get(i);
    if (!id) continue;
    const parentId =
      candidate.parentCandidateIndex !== null
        ? (assignedNew.get(candidate.parentCandidateIndex) ?? null)
        : null;
    const range = rangeOf(candidate.range.from, candidate.range.to);
    if (!isValidRange(range, newLogicalSource.length)) {
      continue;
    }
    const node: MarkdownSourceNode = {
      id,
      kind: candidate.kind,
      mdastType: candidate.mdastType,
      parentId,
      topLevelIndex: candidate.topLevelCandidateIndex,
      ordinal: candidate.ordinal,
      depth: candidate.depth,
      headingId: candidate.headingId,
      range,
      prefixRange: rangeOf(candidate.prefixFrom, candidate.prefixTo),
      rawHash: candidate.rawHash,
      semanticKey: candidate.semanticKey,
    };
    nodes.push(node);
    if (node.topLevelIndex !== lastTopLevelIndex) {
      topLevelStarts.push(nodes.length - 1);
      lastTopLevelIndex = node.topLevelIndex;
    }
  }
  topLevelStarts.push(nodes.length);
  return {
    revision: newRevision,
    nodes,
    topLevelStartIndex: topLevelStarts,
    logicalSource: newLogicalSource,
  };
}

function reconcileSingleTopLevelChange(
  options: MarkdownReconcileOptions,
): MarkdownSourceMap | null {
  const { oldMap, newLogicalSource, newRevision, changeMap, ids } = options;
  const changes = changeMap.changes;
  if (changes?.length !== 1) return null;
  const change = changes[0];
  if (
    /[\r\n]/.test(oldMap.logicalSource.slice(change.fromA, change.toA)) ||
    /[\r\n]/.test(newLogicalSource.slice(change.fromB, change.toB))
  )
    return null;
  const top = oldMap.nodes.find(
    (node) =>
      node.parentId === null && change.fromA >= node.range.from && change.toA <= node.range.to,
  );
  if (!top) return null;
  const mapped = changeMap.mapRange(top.range.from, top.range.to);
  if (mapped.deleted) return null;
  const nextSlice = newLogicalSource.slice(mapped.from, mapped.to);
  const candidates = buildMarkdownSourceMapCandidates(nextSlice).candidates;
  const localTops = candidates.filter((node) => node.parentCandidateIndex === null);
  if (localTops.length !== 1 || localTops[0]?.kind !== top.kind) return null;

  const group = oldMap.nodes.filter((node) => node.topLevelIndex === top.topLevelIndex);
  const localOld: MarkdownSourceMap = {
    revision: oldMap.revision,
    logicalSource: oldMap.logicalSource.slice(top.range.from, top.range.to),
    topLevelStartIndex: [0, group.length],
    nodes: group.map((node) => ({
      ...node,
      topLevelIndex: 0,
      ordinal: node.parentId === null ? 0 : node.ordinal,
      range: rangeOf(node.range.from - top.range.from, node.range.to - top.range.from),
      prefixRange:
        node.parentId === null
          ? rangeOf(0, 0)
          : rangeOf(node.prefixRange.from - top.range.from, node.prefixRange.to - top.range.from),
    })),
  };
  const local = reconcileMarkdownSourceMap({
    oldMap: localOld,
    newLogicalSource: nextSlice,
    newRevision,
    ids,
    changeMap: {
      mapRange(from, to) {
        const next = changeMap.mapRange(from + top.range.from, to + top.range.from);
        return { ...next, from: next.from - mapped.from, to: next.to - mapped.from };
      },
    },
  });
  const prefix = changeMap.mapRange(top.prefixRange.from, top.prefixRange.to);
  const localNodes = local.nodes.map((node) => ({
    ...node,
    topLevelIndex: top.topLevelIndex,
    ordinal: node.parentId === null ? top.ordinal : node.ordinal,
    range: rangeOf(node.range.from + mapped.from, node.range.to + mapped.from),
    prefixRange:
      node.parentId === null
        ? rangeOf(prefix.from, prefix.to)
        : rangeOf(node.prefixRange.from + mapped.from, node.prefixRange.to + mapped.from),
  }));
  const nodes: MarkdownSourceNode[] = [];
  const starts: number[] = [];
  for (let index = 0; index < oldMap.topLevelStartIndex.length - 1; index++) {
    const start = oldMap.topLevelStartIndex[index];
    const end = oldMap.topLevelStartIndex[index + 1];
    starts.push(nodes.length);
    if (oldMap.nodes[start]?.id === top.id) nodes.push(...localNodes);
    else
      for (const node of oldMap.nodes.slice(start, end)) {
        const range = changeMap.mapRange(node.range.from, node.range.to);
        const owned = changeMap.mapRange(node.prefixRange.from, node.prefixRange.to);
        nodes.push({
          ...node,
          range: rangeOf(range.from, range.to),
          prefixRange: rangeOf(owned.from, owned.to),
        });
      }
  }
  starts.push(nodes.length);
  const slugger = new GithubSlugger();
  return {
    revision: newRevision,
    logicalSource: newLogicalSource,
    topLevelStartIndex: starts,
    nodes: nodes.map((node) =>
      node.kind === "heading"
        ? { ...node, headingId: slugger.slug(node.semanticKey.split("\0").slice(1).join("\0")) }
        : node,
    ),
  };
}

function pickBestCandidate(
  candidates: readonly MarkdownSourceNodeCandidate[],
  oldNode: MarkdownSourceNode,
  mapped: { from: number; to: number; deleted: boolean },
  parentId: MarkdownNodeId | null,
  assignedNew: Map<number, MarkdownNodeId>,
): number | null {
  let bestIdx: number | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < candidates.length; i++) {
    if (assignedNew.has(i)) continue;
    const candidate = candidates[i];
    const sameParent = oldParentMatchesParent(
      parentId,
      candidate.parentCandidateIndex,
      assignedNew,
    );
    const score = computeScore(oldNode, candidate, mapped, sameParent);
    if (score > bestScore || (score === bestScore && bestIdx !== null && i < bestIdx)) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function pickBestByExactFingerprint(
  candidates: readonly MarkdownSourceNodeCandidate[],
  oldNode: MarkdownSourceNode,
  mapped: { from: number; to: number; deleted: boolean },
  assignedNew: Map<number, MarkdownNodeId>,
): number | null {
  let bestIdx: number | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < candidates.length; i++) {
    if (assignedNew.has(i)) continue;
    const candidate = candidates[i];
    if (candidate.kind !== oldNode.kind) continue;
    if (candidate.rawHash !== oldNode.rawHash) continue;
    if (candidate.semanticKey !== oldNode.semanticKey) continue;
    const distance = Math.abs(mapped.from - candidate.range.from);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function pickBestByStructuralOverlap(
  candidates: readonly MarkdownSourceNodeCandidate[],
  oldNode: MarkdownSourceNode,
  mapped: { from: number; to: number; deleted: boolean },
  constrainParent: MarkdownNodeId | null,
  assignedNew: Map<number, MarkdownNodeId>,
): number | null {
  let bestIdx: number | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < candidates.length; i++) {
    if (assignedNew.has(i)) continue;
    const candidate = candidates[i];
    if (candidate.kind !== oldNode.kind) continue;
    if (constrainParent !== null) {
      const candidateParentId = assignedNew.get(candidate.parentCandidateIndex ?? -1);
      if (candidateParentId !== constrainParent) continue;
    }
    const score = computeScore(oldNode, candidate, mapped, constrainParent !== null);
    if (score > bestScore || (score === bestScore && bestIdx !== null && i < bestIdx)) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function runLcsPass(
  oldUnmatched: ReadonlyArray<{ node: MarkdownSourceNode; idx: number }>,
  newUnmatched: ReadonlyArray<{ candidate: MarkdownSourceNodeCandidate; idx: number }>,
  assignedOld: Set<MarkdownNodeId>,
  assignedNew: Map<number, MarkdownNodeId>,
  oldMap: MarkdownSourceMap,
  newCandidates: readonly MarkdownSourceNodeCandidate[],
): void {
  const dp = buildLcsTable(oldUnmatched, newUnmatched);
  const matches = backtrackLcs(dp, oldUnmatched, newUnmatched);
  for (const { oldIdx, newIdx } of matches) {
    const oldNode = oldUnmatched[oldIdx]?.node;
    const newIdxInFlat = newUnmatched[newIdx]?.idx;
    if (!oldNode || newIdxInFlat === undefined) continue;
    if (assignedOld.has(oldNode.id)) continue;
    if (assignedNew.has(newIdxInFlat)) continue;
    assignedOld.add(oldNode.id);
    assignedNew.set(newIdxInFlat, oldNode.id);
  }
  void oldMap;
  void newCandidates;
}

function runUniqueFingerprintPass(
  oldUnmatched: ReadonlyArray<{ node: MarkdownSourceNode; idx: number }>,
  newUnmatched: ReadonlyArray<{ candidate: MarkdownSourceNodeCandidate; idx: number }>,
  assignedOld: Set<MarkdownNodeId>,
  assignedNew: Map<number, MarkdownNodeId>,
): void {
  const fingerprintToNew = new Map<
    string,
    { candidate: MarkdownSourceNodeCandidate; idx: number }
  >();
  for (const entry of newUnmatched) {
    if (assignedNew.has(entry.idx)) continue;
    const fp = `${entry.candidate.kind}\0${entry.candidate.rawHash}\0${entry.candidate.semanticKey}`;
    if (!fingerprintToNew.has(fp)) fingerprintToNew.set(fp, entry);
  }
  for (const entry of oldUnmatched) {
    if (assignedOld.has(entry.node.id)) continue;
    const fp = `${entry.node.kind}\0${entry.node.rawHash}\0${entry.node.semanticKey}`;
    const target = fingerprintToNew.get(fp);
    if (!target) continue;
    assignedOld.add(entry.node.id);
    assignedNew.set(target.idx, entry.node.id);
    fingerprintToNew.delete(fp);
  }
}

function buildLcsTable(
  old: ReadonlyArray<{ node: MarkdownSourceNode }>,
  next: ReadonlyArray<{ candidate: MarkdownSourceNodeCandidate }>,
): number[][] {
  const m = old.length;
  const n = next.length;
  const table: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (
        sameFingerprint(
          old[i - 1] as { node: MarkdownSourceNode },
          next[j - 1] as { candidate: MarkdownSourceNodeCandidate },
        )
      ) {
        (table[i] as number[])[j] = (table[i - 1]?.[j - 1] ?? 0) + 1;
      } else {
        (table[i] as number[])[j] = Math.max(table[i - 1]?.[j] ?? 0, table[i]?.[j - 1] ?? 0);
      }
    }
  }
  return table;
}

function backtrackLcs(
  table: number[][],
  old: ReadonlyArray<{ node: MarkdownSourceNode }>,
  next: ReadonlyArray<{ candidate: MarkdownSourceNodeCandidate }>,
): Array<{ oldIdx: number; newIdx: number }> {
  const result: Array<{ oldIdx: number; newIdx: number }> = [];
  let i = old.length;
  let j = next.length;
  while (i > 0 && j > 0) {
    if (
      sameFingerprint(
        old[i - 1] as { node: MarkdownSourceNode },
        next[j - 1] as { candidate: MarkdownSourceNodeCandidate },
      )
    ) {
      result.push({ oldIdx: i - 1, newIdx: j - 1 });
      i--;
      j--;
    } else if ((table[i - 1]?.[j] ?? 0) >= (table[i]?.[j - 1] ?? 0)) {
      i--;
    } else {
      j--;
    }
  }
  return result.reverse();
}

interface NodeLike {
  readonly node?: MarkdownSourceNode;
  readonly candidate?: MarkdownSourceNodeCandidate;
}

function sameFingerprint(a: NodeLike, b: NodeLike): boolean {
  if (a.node && b.candidate) {
    return (
      a.node.kind === b.candidate.kind &&
      a.node.rawHash === b.candidate.rawHash &&
      a.node.semanticKey === b.candidate.semanticKey
    );
  }
  return false;
}

function oldParentMatchesParent(
  oldParentId: MarkdownNodeId | null,
  newParentCandidateIndex: number | null,
  assignedNew: ReadonlyMap<number, MarkdownNodeId>,
): boolean {
  if (oldParentId === null && newParentCandidateIndex === null) return true;
  if (oldParentId === null || newParentCandidateIndex === null) return false;
  return assignedNew.get(newParentCandidateIndex) === oldParentId;
}

/**
 * Score a candidate against an old node. Mirrors Packet 02 §12.10
 * exactly. Negative-infinity for mismatched kinds so unrelated
 * candidates never win.
 */
function computeScore(
  oldNode: MarkdownSourceNode,
  candidate: MarkdownSourceNodeCandidate,
  mapped: { from: number; to: number; deleted: boolean },
  sameParent: boolean,
): number {
  if (oldNode.kind !== candidate.kind) return Number.NEGATIVE_INFINITY;
  const overlap = Math.max(
    0,
    Math.min(mapped.to, candidate.range.to) - Math.max(mapped.from, candidate.range.from),
  );
  const union =
    Math.max(mapped.to, candidate.range.to) - Math.min(mapped.from, candidate.range.from);
  const overlapRatio = union > 0 ? overlap / union : 0;
  const distance = Math.abs(mapped.from - candidate.range.from);
  let score = 0;
  if (sameParent) score += 250;
  if (oldNode.rawHash === candidate.rawHash) score += 500;
  if (oldNode.semanticKey === candidate.semanticKey) score += 220;
  score += Math.round(overlapRatio * 300);
  score += Math.max(0, 128 - Math.min(128, distance));
  if (oldNode.ordinal === candidate.ordinal) score += 40;
  if (mapped.deleted) score -= 200;
  return score;
}
