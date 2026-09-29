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

interface StructureOptions {
  /** Include `headingId` (off where the historical slug approximation applies). */
  readonly headingIds?: boolean;
  /** Include `semanticKey` (off where references resolve document-wide). */
  readonly semanticKeys?: boolean;
  /** Compare top-level nodes only (reference-dependent nested nodes differ). */
  readonly topLevelOnly?: boolean;
}

function structure(map: MarkdownSourceMap, options: StructureOptions = {}) {
  const { headingIds = true, semanticKeys = true, topLevelOnly = false } = options;
  const indexById = new Map(map.nodes.map((node, index) => [node.id, index]));
  const nodes = map.nodes
    .filter((node) => !topLevelOnly || node.parentId === null)
    .map((node) => ({
      kind: node.kind,
      mdastType: node.mdastType,
      parent: node.parentId === null ? -1 : indexById.get(node.parentId),
      topLevelIndex: node.topLevelIndex,
      ordinal: node.ordinal,
      depth: node.depth,
      headingId: headingIds ? node.headingId : undefined,
      range: { from: node.range.from, to: node.range.to },
      prefixRange: { from: node.prefixRange.from, to: node.prefixRange.to },
      rawHash: node.rawHash,
      semanticKey: semanticKeys ? node.semanticKey : undefined,
    }));
  return {
    logicalSource: map.logicalSource,
    topLevelStartIndex: topLevelOnly ? undefined : [...map.topLevelStartIndex],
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

function expectMatchesOracle(
  source: string,
  from: number,
  to: number,
  insert: string,
  options: StructureOptions = {},
) {
  const ids = new MarkdownNodeIdFactory("doc");
  const oldMap = createInitialMarkdownSourceMap(source, 0, ids);
  const { next, changeMap } = applyEdit(oldMap, ids, from, to, insert);
  const expected = freshBuild(next.logicalSource);
  expect(structure(next, options)).toEqual(structure(expected, options));
  expectUniqueIds(next);
  expectUnaffectedIdsPreserved(oldMap, next, changeMap);
  return { oldMap, next };
}

function at(source: string, needle: string, offset = 0): number {
  const index = source.indexOf(needle);
  if (index < 0) throw new Error(`fixture is missing ${JSON.stringify(needle)}`);
  return index + offset;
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

describe("reconcileMarkdownSourceMap — windowed newline edits match a full rebuild", () => {
  const cases: Array<[string, number, number, string]> = [
    ["Enter mid-paragraph", at(MIXED, "a [link]"), at(MIXED, "a [link]"), "\n\n"],
    ["soft break mid-paragraph", at(MIXED, "a [link]"), at(MIXED, "a [link]"), "\n"],
    ["Enter at paragraph end", at(MIXED, "line.\n", 5), at(MIXED, "line.\n", 5), "\n\n"],
    ["Enter at paragraph start", at(MIXED, "First"), at(MIXED, "First"), "\n\n"],
    ["newline paste", at(MIXED, "a [link]"), at(MIXED, "a [link]"), "alpha\n\nbeta\n\ngamma "],
    ["join paragraph lines", at(MIXED, "\nIt continues"), at(MIXED, "It continues"), " "],
    ["Enter inside a heading", at(MIXED, "Intro", 2), at(MIXED, "Intro", 2), "\n\n"],
    ["Enter after a heading", at(MIXED, "Intro", 5), at(MIXED, "Intro", 5), "\n\n"],
    ["join heading and paragraph", at(MIXED, "\n\nFirst"), at(MIXED, "First"), ""],
    ["Enter inside a list item", at(MIXED, "item two", 4), at(MIXED, "item two", 4), "\n"],
    ["new list item", at(MIXED, "item two", 8), at(MIXED, "item two", 8), "\n- item three"],
    ["split a list", at(MIXED, "- item two"), at(MIXED, "- item two"), "\n"],
    ["Enter inside an ordered list", at(MIXED, "2. second"), at(MIXED, "2. second"), "\n\n"],
    ["Enter inside a blockquote", at(MIXED, "text that"), at(MIXED, "text that"), "\n"],
    ["break out of a blockquote", at(MIXED, "> two"), at(MIXED, "> two"), "\n\n"],
    ["Enter inside a table row", at(MIXED, "| 1 |"), at(MIXED, "| 1 |"), "\n"],
    ["new table row", at(MIXED, "| 1 | 2 |", 9), at(MIXED, "| 1 | 2 |", 9), "\n| 3 | 4 |"],
    ["Enter inside a fence", at(MIXED, "const x"), at(MIXED, "const x"), "\n\n"],
    ["open an unclosed fence", at(MIXED, "a [link]"), at(MIXED, "a [link]"), "\n```\n"],
    ["break a closing fence", at(MIXED, "```\n\n<!--"), at(MIXED, "```\n\n<!--", 3), "\n``"],
    ["Enter inside an HTML block", at(MIXED, "html block"), at(MIXED, "html block"), "\n\n"],
    ["unclose an HTML comment", at(MIXED, "block -->", 6), at(MIXED, "block -->", 9), "\n"],
    ["open an HTML comment", at(MIXED, "Tail"), at(MIXED, "Tail"), "<!--\n"],
    ["open a pre block", at(MIXED, "Tail"), at(MIXED, "Tail"), "<pre>\n"],
    ["Enter inside math", at(MIXED, "x^2"), at(MIXED, "x^2"), "\n"],
    ["open math block", at(MIXED, "Tail"), at(MIXED, "Tail"), "$$\n"],
    ["Enter inside frontmatter", at(MIXED, "tags:"), at(MIXED, "tags:"), "\n"],
    ["break frontmatter", at(MIXED, "---\n\n# Intro"), at(MIXED, "---\n\n# Intro", 3), "\n"],
    ["setext underline", at(MIXED, "Last paragraph"), at(MIXED, "Last paragraph"), "===\n"],
    ["setext underline after text", at(MIXED, "\n\nLast"), at(MIXED, "\n\nLast"), "\n---"],
    ["Enter in setext text", at(MIXED, "Setext heading", 6), at(MIXED, "Setext heading", 6), "\n"],
    ["definition term split", at(MIXED, "Term"), at(MIXED, "Term", 4), "Term\n\nMore"],
    ["new definition detail", at(MIXED, "Tail"), at(MIXED, "Tail"), "Word\n: detail\n\n"],
    ["detail merges backwards", at(MIXED, "Tail"), at(MIXED, "Tail"), ": detail\n\n"],
    ["duplicate heading slug", at(MIXED, "Tail"), at(MIXED, "Tail"), "## Details\n\n"],
    ["remove duplicate heading", at(MIXED, "## Details\n\nTail"), at(MIXED, "Tail"), ""],
    ["indented code", at(MIXED, "Tail"), at(MIXED, "Tail"), "    indented\n\n"],
    ["lazy continuation", at(MIXED, "\n\n> Quoted"), at(MIXED, "> Quoted"), "\n"],
    ["Enter at document start", 0, 0, "\n\n"],
    ["Enter at document end", MIXED.length, MIXED.length, "\n\nNew end\n"],
    ["delete across blocks", at(MIXED, "second line"), at(MIXED, "item two"), "\n\n- "],
  ];

  it.each(cases)("%s", (_name, from, to, insert) => {
    expectMatchesOracle(MIXED, from, to, insert);
  });

  it("keeps IDs for every block outside a paragraph split", () => {
    const from = at(MIXED, "a [link]");
    const { oldMap, next } = expectMatchesOracle(MIXED, from, from, "\n\n");
    const kept = new Set(next.nodes.map((node) => node.id));
    const lost = oldMap.nodes.filter((node) => !kept.has(node.id));
    // Only the split paragraph's nested nodes can be re-minted; the
    // paragraph keeps its ID through structural overlap.
    expect(lost.every((node) => node.range.from >= at(MIXED, "First"))).toBe(true);
    expect(lost.every((node) => node.range.to <= at(MIXED, "line.") + 5)).toBe(true);
  });
});

describe("reconcileMarkdownSourceMap — heading slugs stay exact", () => {
  const LONG = "A very long heading ".repeat(6).trim();
  const HEADINGS = `# Alpha

para one

# Alpha

para two

- # Alpha
- item

## ${LONG}

## Spaced  heading

para three

# Alpha
`;

  const cases: Array<[string, number, number, string]> = [
    ["split before a duplicate", at(HEADINGS, "para one", 4), at(HEADINGS, "para one", 4), "\n\n"],
    ["new duplicate heading", at(HEADINGS, "para two"), at(HEADINGS, "para two"), "# Alpha\n\n"],
    ["remove a duplicate", at(HEADINGS, "# Alpha\n\npara two"), at(HEADINGS, "para two"), ""],
    ["list heading removed", at(HEADINGS, "- # Alpha"), at(HEADINGS, "- item"), ""],
    [
      "new heading after a list heading",
      at(HEADINGS, "para three"),
      at(HEADINGS, "para three"),
      "# Alpha\n\n",
    ],
    [
      "rename into a list heading's slug",
      at(HEADINGS, "Spaced"),
      at(HEADINGS, "Spaced  heading", 15),
      "Alpha\n\nx",
    ],
    ["split long heading", at(HEADINGS, "long heading"), at(HEADINGS, "long heading"), "\n\n"],
    ["split spaced heading", at(HEADINGS, "Spaced  ", 7), at(HEADINGS, "Spaced  ", 7), "\n"],
    ["join into heading", at(HEADINGS, "\n\npara three"), at(HEADINGS, "para three"), " "],
  ];

  it.each(cases)("%s", (_name, from, to, insert) => {
    expectMatchesOracle(HEADINGS, from, to, insert);
  });

  it("counts headings hidden inside list items when a new heading collides", () => {
    // List-item headings are not recorded in the map but still consume
    // slugs, so the new "Beta" heading must become "beta-1".
    const source = "# Alpha\n\n- # Beta\n- item\n\npara\n\n# Gamma\n";
    const from = at(source, "para");
    const { next } = expectMatchesOracle(source, from, from, "# Beta\n\n");
    expect(
      next.nodes.filter((node) => node.kind === "heading").map((node) => node.headingId),
    ).toEqual(["alpha", "beta-1", "gamma"]);
  });
});

const DEFS = `# Notes

See [the docs][docs] and a footnote[^1].

Another paragraph.

[docs]: https://example.com

[^1]: The footnote text.

*[HTML]: Hyper Text Markup Language

Final HTML paragraph.
`;

describe("reconcileMarkdownSourceMap — documents with definitions", () => {
  const cases: Array<[string, number, number, string]> = [
    ["Enter near a reference", at(DEFS, "and a"), at(DEFS, "and a"), "\n\n"],
    ["Enter in another paragraph", at(DEFS, "paragraph."), at(DEFS, "paragraph."), "\n\n"],
    ["split a definition", at(DEFS, "]: https"), at(DEFS, "]: https", 1), "\n"],
    ["new definition", at(DEFS, "Final"), at(DEFS, "Final"), "[more]: /x\n\n"],
    ["new footnote definition", at(DEFS, "Final"), at(DEFS, "Final"), "[^2]: two\n\n"],
  ];

  it.each(cases)("%s uses an exact path", (_name, from, to, insert) => {
    expectMatchesOracle(DEFS, from, to, insert);
  });

  it("keeps the historical single-block path for typing", () => {
    const from = at(DEFS, "Another");
    // Typing inside a block keeps block structure exact; references are
    // resolved without document-wide definitions, as before.
    expectMatchesOracle(DEFS, from, from, "x", { semanticKeys: false, topLevelOnly: true });
  });
});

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

  function runChain(
    seed: number,
    source: string,
    steps: number,
    // Single-block typing inside a heading may keep the historical slug
    // approximation, and later steps build on it, so chains compare heading
    // slugs only through the single-edit oracle below.
    options: StructureOptions = { headingIds: false },
  ) {
    const random = mulberry32(seed);
    const ids = new MarkdownNodeIdFactory(`chain-${seed}`);
    let map = createInitialMarkdownSourceMap(source, 0, ids);
    for (let step = 0; step < steps; step++) {
      const [from, to, insert] = randomEdit(map.logicalSource, random);
      const { next, changeMap } = applyEdit(map, ids, from, to, insert);
      const context = `seed ${seed} step ${step}: ${JSON.stringify([from, to, insert])}`;
      expect(structure(next, options), context).toEqual(
        structure(freshBuild(next.logicalSource), options),
      );
      expectUniqueIds(next);
      expectUnaffectedIdsPreserved(map, next, changeMap);
      map = next;
    }
  }

  function runSingleEdits(seed: number, source: string, steps: number, exactTyping: boolean) {
    const random = mulberry32(seed);
    for (let step = 0; step < steps; step++) {
      const [from, to, insert] = randomEdit(source, random);
      const ids = new MarkdownNodeIdFactory("doc");
      const oldMap = createInitialMarkdownSourceMap(source, 0, ids);
      const { next, changeMap } = applyEdit(oldMap, ids, from, to, insert);
      const touchesNewline = /\n/.test(source.slice(from, to)) || insert.includes("\n");
      const options = exactTyping || touchesNewline ? {} : { headingIds: false };
      expect(
        structure(next, options),
        `seed ${seed} step ${step}: ${JSON.stringify([from, to, insert])}`,
      ).toEqual(structure(freshBuild(next.logicalSource), options));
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
      runSingleEdits(seed, MIXED, 40, true);
    },
  );

  it.each(Array.from({ length: 8 }, (_, i) => i + 3000))(
    "single edits with tricky headings (seed %i)",
    (seed) => {
      // Newline edits must be slug-exact even here; typing inside a heading
      // of a document whose other slugs cannot be re-derived locally keeps
      // the historical approximation.
      runSingleEdits(seed, TRICKY, 40, false);
    },
  );

  it.each(Array.from({ length: 6 }, (_, i) => i + 4000))(
    "chained edits with definitions keep block structure (seed %i)",
    (seed) => {
      // References resolve document-wide; single-block typing keeps the
      // historical per-block approximation of nested/semantic data, so
      // compare the top-level block structure.
      runChain(seed, `${DEFS}\n${MIXED.slice(MIXED.indexOf("# Intro"))}`, 40, {
        headingIds: false,
        semanticKeys: false,
        topLevelOnly: true,
      });
    },
  );
});
