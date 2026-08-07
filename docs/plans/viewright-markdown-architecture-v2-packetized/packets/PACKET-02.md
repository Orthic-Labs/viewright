# Packet 02 — Stable source map and deterministic reconciliation

> **Required companion files:** `../00-CORE-RULES.md`, `../01-ARCHITECTURE.md`, and `../reference/PACKET-RESULT-FORMAT.md`.
>
> **Prerequisite:** `PACKET-01.md` must be complete and reviewed.
>
> **Execution boundary:** Implement this packet only. Do not begin Packet 03.

**Original combined-dispatch section:** 12

---

**Total elapsed-clock budget:** 330 minutes  
**File ceiling:** 16 changed + created files  
**Changed-line ceiling:** 2,450 insertions + deletions  
**Inputs:** Packet 01; `parseMarkdown.ts`, `headingSlugs.ts`, `detectors/nodeText.ts`, mdast positions, fixture corpus  
**Expected code volume:** 1,850 lines at 7 lines/minute = 265 typing minutes; inspect 14, baseline 8, tests 31, verification 8, report 4.

## 12.1 Fixed plan

```text
0–14: inspect parser, slugger, mdast positions, and fixtures
14–22: run Packet 01 tests
22–287: implement candidate-map build, IDs, reconciliation, and indexes
287–318: implement and run source-map tests
318–326: run typecheck and build
326–330: report and update ledger
```

## 12.2 Create files

```text
src/documents/markdown/core/markdownHash.ts
src/documents/markdown/core/MarkdownNodeIdFactory.ts
src/documents/markdown/core/MarkdownSourceMap.ts
src/documents/markdown/core/buildMarkdownSourceMap.ts
src/documents/markdown/core/reconcileMarkdownSourceMap.ts
src/documents/markdown/core/markdownSourceMapIndexes.ts
src/documents/markdown/core/buildMarkdownSourceMap.test.ts
src/documents/markdown/core/reconcileMarkdownSourceMap.test.ts
```

Modify `core/types.ts` only for types required by this packet.

## 12.3 Hashes

Use an internal deterministic FNV-1a 64-bit BigInt hash:

```ts
export function markdownHash(value: string): string {
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < value.length; i++) {
    hash ^= BigInt(value.charCodeAt(i));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}
```

Hashes are internal comparison keys only. They are not IDs and are never shown in UI.

## 12.4 Node IDs

Factory:

```ts
export class MarkdownNodeIdFactory {
  private next = 1;

  constructor(private readonly documentId: string) {}

  create(): MarkdownNodeId {
    return `mdn:${this.documentId}:${this.next++}` as MarkdownNodeId;
  }
}
```

`documentId` is a random opaque ID created when the core is created. Tests inject a deterministic value.

Never generate IDs from paths, source text, titles, hashes, or user data.

## 12.5 Candidate map

Create internal candidate types without IDs:

```ts
interface MarkdownSourceNodeCandidate {
  kind: MarkdownSourceNodeKind;
  mdastType: string;
  parentCandidateIndex: number | null;
  topLevelCandidateIndex: number;
  range: MarkdownSourceRange;
  prefixFrom: number;
  prefixTo: number;
  rawHash: string;
  semanticKey: string;
  ordinal: number;
  depth?: 1 | 2 | 3 | 4 | 5 | 6;
  headingId?: string;
}
```

`buildMarkdownSourceMapCandidates(logicalSource)`:

1. calls only `parseToTree(logicalSource)`;
2. builds heading slugs once with `buildHeadingSlugs(tree)`;
3. walks every top-level node;
4. records each top-level node;
5. recursively records:
   - headings;
   - links;
   - images;
   - inlineMath;
   - footnoteReference;
   - footnoteDefinition;
6. stores logical offsets from mdast positions;
7. validates every range;
8. records exact top-level prefix `[priorEnd, start)`;
9. stores top-level `prefixFrom=priorEnd`, `prefixTo=start`;
10. for nested nodes sets prefix equal to range start;
11. returns parse error and one fallback `other` candidate covering the full source if parsing throws.

Kind mapping is explicit. Unknown mdast types map to `other`.

## 12.6 Semantic keys

Use these keys:

```text
yaml                  yaml
heading               <depth>\0<plain heading text>
paragraph             first 80 normalized plain-text code units
blockquote             first 80 normalized plain-text code units
list                  ordered:<start> | unordered
table                 columns:<count>
code                  <language>\0<first 80 code code units>
math                  first 80 value code units
html                  first 80 raw code units
footnote-definition   identifier
link                  URL\0plain label
image                 URL\0alt
inline-math           first 80 value code units
footnote-reference    identifier
other                 mdastType
```

Normalization for semantic text:

- collapse whitespace to one space;
- trim;
- lowercase only for matching;
- preserve at most 80 UTF-16 code units;
- do not split a surrogate pair.

## 12.7 Initial map

```ts
export function createInitialMarkdownSourceMap(
  logicalSource: string,
  revision: number,
  ids: MarkdownNodeIdFactory,
): MarkdownSourceMap;
```

Assign IDs in candidate order. Parent/top-level IDs are resolved after all candidates are allocated.

## 12.8 Reconciliation inputs

```ts
export interface MarkdownReconcileOptions {
  oldMap: MarkdownSourceMap;
  newLogicalSource: string;
  newRevision: number;
  changeMap: MarkdownChangeMap;
  preserveNodeIds?: readonly MarkdownNodeId[];
  ids: MarkdownNodeIdFactory;
}
```

## 12.9 Reconciliation algorithm

The algorithm is deterministic and occurs in these passes.

### Pass 0 — Candidate build

Build new candidates. Initialize:

```ts
const assignedOld = new Set<MarkdownNodeId>();
const assignedNew = new Map<number, MarkdownNodeId>();
```

### Pass 1 — Explicit preserved targets

For every requested `preserveNodeId` in request order:

1. load old node;
2. map its range through `changeMap`;
3. consider unassigned new candidates with the same `kind`;
4. require the same parent’s ID when the parent has already matched;
5. choose highest `candidateScore`;
6. require score >= 300;
7. ties choose lower new candidate index;
8. assign old ID.

### Pass 2 — Exact raw fingerprint

For each unassigned old node in old source order:

1. find unassigned new candidates with same kind, rawHash, and semanticKey;
2. prefer same matched parent;
3. choose minimum absolute distance between mapped old start and new start;
4. tie by new index;
5. assign.

### Pass 3 — Structural overlap

For each unassigned old top-level node:

1. map old range;
2. consider unassigned new top-level candidates with same kind;
3. calculate score;
4. assign only when score >= 450.

Then repeat for nested nodes whose parents are matched, within that parent.

### Pass 4 — Order-preserving fingerprint LCS

For unmatched top-level nodes only:

- fingerprint is `${kind}\0${rawHash}\0${semanticKey}`;
- run dynamic-programming LCS when both unmatched sequences contain <= 500 nodes;
- for larger sequences use a unique-fingerprint nearest-position pass to avoid O(n²);
- assign matched exact fingerprints.

### Pass 5 — Mint

Mint IDs for every unmatched candidate in source order.

Never reuse a deleted node’s ID for an unrelated new node.

## 12.10 Candidate score

Implement exactly:

```ts
function candidateScore(
  oldNode: MarkdownSourceNode,
  candidate: MarkdownSourceNodeCandidate,
  mapped: { from: number; to: number; deleted: boolean },
  sameParent: boolean,
): number {
  if (oldNode.kind !== candidate.kind) return Number.NEGATIVE_INFINITY;

  const overlap = Math.max(
    0,
    Math.min(mapped.to, candidate.range.to) -
      Math.max(mapped.from, candidate.range.from),
  );
  const union = Math.max(mapped.to, candidate.range.to) -
    Math.min(mapped.from, candidate.range.from);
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
```

No random or locale-dependent comparison.

## 12.11 Indexes

`markdownSourceMapIndexes.ts` exports:

```ts
export function topLevelNodes(
  map: MarkdownSourceMap,
): readonly MarkdownSourceNode[];

export function childNodes(
  map: MarkdownSourceMap,
  parentId: MarkdownNodeId,
): readonly MarkdownSourceNode[];

export function nodesIntersecting(
  map: MarkdownSourceMap,
  from: number,
  to: number,
): readonly MarkdownSourceNode[];

export function nearestNodeAt(
  map: MarkdownSourceMap,
  offset: number,
  kinds?: ReadonlySet<MarkdownSourceNodeKind>,
): MarkdownSourceNode | null;
```

Sort by source range, then ordinal. Do not scan React DOM.

## 12.12 Tests

Required:

- initial IDs unique;
- BOM offset;
- LF logical positions;
- duplicate identical paragraphs;
- insert before a node preserves subsequent IDs;
- edit paragraph preserves its ID through overlap;
- rename heading preserves explicit target ID;
- move heading section preserves exact moved IDs;
- split paragraph:
  - original ID assigned to best-overlap half;
  - new half gets new ID;
- join paragraphs:
  - one ID survives deterministically;
- delete then insert unrelated node does not reuse ID;
- repeated identical links under different parents;
- parent constraints;
- 1,000-node large path avoids O(n²) LCS;
- parser fallback;
- randomized deterministic replay yields identical IDs.

## 12.13 Commands

```bash
pnpm exec vitest run \
  src/documents/markdown/core/buildMarkdownSourceMap.test.ts \
  src/documents/markdown/core/reconcileMarkdownSourceMap.test.ts \
  src/documents/markdown/core/MarkdownTextBuffer.test.ts \
  --no-file-parallelism --maxWorkers=1
pnpm typecheck
pnpm build
```

## 12.14 Acceptance criteria

- Stable IDs survive ordinary insertions and targeted edits.
- Duplicate content does not create nondeterministic matching.
- Deleted IDs are not reused.
- All positions use logical source offsets.
- One existing parser and slugger remain authoritative.
- No UI changes.


---

