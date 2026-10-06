import { describe, expect, it } from "vitest";
import { createInitialMarkdownSourceMap } from "./buildMarkdownSourceMap";
import { MarkdownChangeMap } from "./MarkdownChangeMap";
import { MarkdownNodeIdFactory } from "./MarkdownNodeIdFactory";
import type { MarkdownSourceMap } from "./MarkdownSourceMap";
import { MarkdownTextBuffer } from "./MarkdownTextBuffer";
import { reconcileMarkdownSourceMap } from "./reconcileMarkdownSourceMap";

/**
 * Oracle tests for local (windowed) reconciliation: after any single
 * edit the reconciled map must be structurally identical to a fresh full
 * build of the new source, and blocks the edit did not touch must keep
 * their node IDs.
 */

function freshBuild(source: string): MarkdownSourceMap {
  return createInitialMarkdownSourceMap(source, 0, new MarkdownNodeIdFactory("oracle"));
}

function structure(map: MarkdownSourceMap) {
  const indexById = new Map(map.nodes.map((node, index) => [node.id, index]));
  const nodes = map.nodes.map((node) => ({
    kind: node.kind,
    mdastType: node.mdastType,
    parent: node.parentId === null ? -1 : indexById.get(node.parentId),
    topLevelIndex: node.topLevelIndex,
    ordinal: node.ordinal,
    depth: node.depth,
    headingId: node.headingId,
    range: { from: node.range.from, to: node.range.to },
    prefixRange: { from: node.prefixRange.from, to: node.prefixRange.to },
    rawHash: node.rawHash,
    semanticKey: node.semanticKey,
  }));
  return {
    logicalSource: map.logicalSource,
    topLevelStartIndex: [...map.topLevelStartIndex],
    nodes,
  };
}

function applyEdit(
  map: MarkdownSourceMap,
  ids: MarkdownNodeIdFactory,
  from: number,
  to: number,
  insert: string,
) {
  const applied = MarkdownTextBuffer.fromRaw(map.logicalSource).apply([
    { from, to, insert, inheritMode: "preserve" },
  ]);
  const changeMap = new MarkdownChangeMap(applied.changeMap.codeMirror);
  const next = reconcileMarkdownSourceMap({
    oldMap: map,
    newLogicalSource: applied.buffer.logicalSource,
    newRevision: map.revision + 1,
    changeMap,
    ids,
  });
  return { next, changeMap };
}

/**
 * Every old top-level block that lies clear of the change and re-appears
 * verbatim at its mapped position keeps its ID (and so do its nested
 * nodes, pairwise). Blocks with duplicate fingerprints are skipped: the
 * global path assigns duplicates greedily in document order by design.
 */
function expectUnaffectedIdsPreserved(
  oldMap: MarkdownSourceMap,
  next: MarkdownSourceMap,
  changeMap: MarkdownChangeMap,
) {
  const change = changeMap.changes[0];
  if (!change) return;
  const fingerprintCounts = new Map<string, number>();
  for (const node of [...oldMap.nodes, ...next.nodes]) {
    const key = `${node.kind}\0${node.rawHash}\0${node.semanticKey}`;
    fingerprintCounts.set(key, (fingerprintCounts.get(key) ?? 0) + 1);
  }
  const isUnique = (node: MarkdownSourceMap["nodes"][number]) =>
    (fingerprintCounts.get(`${node.kind}\0${node.rawHash}\0${node.semanticKey}`) ?? 0) <= 2;
  const newTopByFrom = new Map<number, number>();
  for (let g = 0; g < next.topLevelStartIndex.length - 1; g++) {
    newTopByFrom.set(next.nodes[next.topLevelStartIndex[g]].range.from, g);
  }
  for (let g = 0; g < oldMap.topLevelStartIndex.length - 1; g++) {
    const oldStart = oldMap.topLevelStartIndex[g];
    const oldEnd = oldMap.topLevelStartIndex[g + 1];
    const top = oldMap.nodes[oldStart];
    if (top.range.to >= change.fromA && top.range.from <= change.toA) continue;
    if (!oldMap.nodes.slice(oldStart, oldEnd).every(isUnique)) continue;
    const mapped = changeMap.mapRange(top.range.from, top.range.to);
    const ng = newTopByFrom.get(mapped.from);
    if (ng === undefined) continue;
    const newStart = next.topLevelStartIndex[ng];
    const newEnd = next.topLevelStartIndex[ng + 1];
    const candidate = next.nodes[newStart];
    if (
      candidate.kind !== top.kind ||
      candidate.rawHash !== top.rawHash ||
      candidate.semanticKey !== top.semanticKey ||
      newEnd - newStart !== oldEnd - oldStart
    ) {
      continue;
    }
    for (let i = 0; i < oldEnd - oldStart; i++) {
      expect(next.nodes[newStart + i].id).toBe(oldMap.nodes[oldStart + i].id);
    }
  }
}

function expectUniqueIds(map: MarkdownSourceMap) {
  expect(new Set(map.nodes.map((node) => node.id)).size).toBe(map.nodes.length);
}

const MIXED = `---
title: Window fixture
tags:
  - a
---

# Intro

First paragraph with a [link](https://example.com) and \`code\`.
It continues on a second line.

## Details

- item one
- item two with *emphasis*
  - nested item

1. first
2. second

> Quoted text that spans
> two lines.

| A | B |
| - | - |
| 1 | 2 |

\`\`\`ts
const x = 1;

const y = 2;
\`\`\`

<!-- protected block -->

<div>
html block
</div>

$$
x^2
$$

Term
: Definition

---

Setext heading
==============

Last paragraph with [[Wiki Link]] and [@cite].

## Details

Tail paragraph.
`;

const DEFS = `# Notes

See [the docs][docs] and a footnote[^1].

Another paragraph.

[docs]: https://example.com

[^1]: The footnote text.

*[HTML]: Hyper Text Markup Language

Final HTML paragraph.
`;

describe("reconcileMarkdownSourceMap — randomized edits against a full rebuild", () => {
  const INSERTS = [
    "\n",
    "\n\n",
    "x",
    " ",
    "\n\n# Head\n\n",
    "\n## Head\n",
    "#",
    "# ",
    "```",
    "\n```\n",
    "~~~\n",
    "-",
    "- ",
    "\n- item\n",
    "1. ",
    "=",
    "\n===\n",
    "\n---\n",
    "---",
    "> ",
    "\n> quote\n",
    "|",
    "\n| a | b |\n| - | - |\n",
    "<!--",
    "-->",
    "<div>\n",
    "\n</div>\n",
    "<pre>",
    "$$\n",
    ": detail\n",
    "\nTerm\n: def\n",
    "    ",
    "\n    code\n",
    "*",
    "[a](b)",
    "[[wiki]]",
    "[@key]",
    "\n\n## Alpha\n\n",
    "\t",
    "\\",
  ];

  function mulberry32(seed: number) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomEdit(source: string, random: () => number): [number, number, string] {
    const from = Math.floor(random() * (source.length + 1));
    const roll = random();
    if (roll < 0.2) {
      const to = Math.min(source.length, from + 1 + Math.floor(random() * 12));
      return [from, to, ""];
    }
    const insert = INSERTS[Math.floor(random() * INSERTS.length)];
    if (roll < 0.3) {
      const to = Math.min(source.length, from + 1 + Math.floor(random() * 6));
      return [from, to, insert];
    }
    return [from, from, insert];
  }

  function runChain(seed: number, source: string, steps: number) {
    const random = mulberry32(seed);
    const ids = new MarkdownNodeIdFactory(`chain-${seed}`);
    let map = createInitialMarkdownSourceMap(source, 0, ids);
    for (let step = 0; step < steps; step++) {
      const [from, to, insert] = randomEdit(map.logicalSource, random);
      const { next, changeMap } = applyEdit(map, ids, from, to, insert);
      const context = `seed ${seed} step ${step}: ${JSON.stringify([from, to, insert])}`;
      expect(structure(next), context).toEqual(structure(freshBuild(next.logicalSource)));
      expectUniqueIds(next);
      expectUnaffectedIdsPreserved(map, next, changeMap);
      map = next;
    }
  }

  function runSingleEdits(seed: number, source: string, steps: number) {
    const random = mulberry32(seed);
    for (let step = 0; step < steps; step++) {
      const [from, to, insert] = randomEdit(source, random);
      const ids = new MarkdownNodeIdFactory("doc");
      const oldMap = createInitialMarkdownSourceMap(source, 0, ids);
      const { next, changeMap } = applyEdit(oldMap, ids, from, to, insert);
      expect(
        structure(next),
        `seed ${seed} step ${step}: ${JSON.stringify([from, to, insert])}`,
      ).toEqual(structure(freshBuild(next.logicalSource)));
      expectUniqueIds(next);
      expectUnaffectedIdsPreserved(oldMap, next, changeMap);
    }
  }

  const TRICKY = `${MIXED}\n## ${"Long title words ".repeat(6)}\n\n- # Nested\n\n## Spaced  Details\n`;

  it.each(Array.from({ length: 12 }, (_, i) => i + 100))("chained edits (seed %i)", (seed) => {
    runChain(seed, MIXED, 40);
  });

  it.each(Array.from({ length: 6 }, (_, i) => i + 1000))(
    "chained edits with tricky headings (seed %i)",
    (seed) => {
      runChain(seed, TRICKY, 40);
    },
  );

  it.each(Array.from({ length: 8 }, (_, i) => i + 2000))(
    "single edits including heading slugs (seed %i)",
    (seed) => {
      runSingleEdits(seed, MIXED, 40);
    },
  );

  it.each(Array.from({ length: 8 }, (_, i) => i + 3000))(
    "single edits with tricky headings (seed %i)",
    (seed) => {
      runSingleEdits(seed, TRICKY, 40);
    },
  );

  it.each(Array.from({ length: 6 }, (_, i) => i + 4000))(
    "chained edits with definitions keep block structure (seed %i)",
    (seed) => {
      runChain(seed, `${DEFS}\n${MIXED.slice(MIXED.indexOf("# Intro"))}`, 40);
    },
  );
});
