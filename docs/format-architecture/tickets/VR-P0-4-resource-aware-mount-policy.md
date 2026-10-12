> Historical (2026-08-19). Current state: docs/FEATURES.md.

# VR-P0-4 — Resource-aware mount policy

**Size:** medium
**Depends on:** VR-P0-3 (do not start before it lands — without an evictable heavyweight format
there is nothing for this change to act on)
**Files:** `src/app/tabMountPolicy.ts`, `src/app/tabMountPolicy.test.ts`, callers of
`liveDocumentPaths`

---

## Problem

`liveDocumentPaths()` is format-blind. Eight live TXT panes and eight live PDF/DOCX/image panes cost
wildly different amounts, and the policy cannot tell them apart:

```ts
// src/app/tabMountPolicy.ts — current
const paths = new Set(protectedPaths);              // additive and UNBOUNDED
for (const path of recentPaths.slice(0, LIVE_TAB_LIMIT)) paths.add(path);
if (previousActivePath) paths.add(previousActivePath);
if (activePath) paths.add(activePath);
```

The file's own comment is explicit: *"Protection is deliberately additive and unbounded."* That was
correct — a pane holding unsaved state must not be evicted. But after VR-P0-3, an edited image no
longer needs protecting: its state survives unmount.

## What to do

Teach the policy the difference between "dirty" and "would lose state if evicted", using the census
that already tracks it:

```ts
// src/app/resourceCensus.ts — already available
documentHasPinnedState(documentPath): boolean   // true = must stay live
heavyResourcesForDocument(documentPath): number
runtimeClassFor(kind): "light" | "medium" | "heavy"
```

Target behavior, from the resource contract §1:

```text
active                          → always live
immediately previous            → may stay paint-warm
clean lightweight, recent MRU   → may stay live
clean heavyweight, background   → prefer shell after the previous-pane window
dirty + state externalized      → evictable
dirty + state pinned            → stays live, no exceptions
```

Hard constraints:

- **Never evict a pane with pinned state.** No heuristic, no limit, no exception. Losing a user's
  unsaved work is categorically worse than any memory win this ticket can deliver.
- Do not lower `LIVE_TAB_LIMIT` as the mechanism. The point is to make the limit
  resource-aware, not smaller. (Contract §1: "not: lower LIVE_TAB_LIMIT → lose edits".)
- Keep A→B→A switching smooth. The MRU window exists because the older policy cold-remounted every
  tab on an A→B→C→A cycle and read as a bug.

## Acceptance

1. `src/app/tabMountPolicy.test.ts` extended with cases proving:
   - a pane reporting pinned state is live regardless of MRU position;
   - a dirty-but-externalized heavyweight pane can leave the live set;
   - a clean heavyweight background pane shells sooner than a clean lightweight one;
   - active and previous-active are always live.
2. `pnpm vitest run src/app/` passes, including the existing 20-tab stress in
   `mountedTabResources.test.tsx` — its census/counter agreement assertions must still hold.
3. Extend the stress test so heavy engine count for a mixed heavyweight set plateaus **below** the
   count reached before this change. Record both numbers in the PR.
4. `pnpm typecheck` clean.
5. Manual check: open 10+ mixed documents, edit one image and one DOCX, cycle through tabs.
   Confirm no edit is lost and switching stays smooth.

## Out of scope

DOCX hibernation (still P2 — a dirty DOCX stays pinned after this ticket, by design), PDF range
loading, any toolbar or UX work.
