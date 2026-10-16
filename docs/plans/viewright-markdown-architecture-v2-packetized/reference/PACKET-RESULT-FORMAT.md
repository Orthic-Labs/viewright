# Required packet result format

> No standalone per-packet result files were kept. Packet outcomes are recorded as entries in
> `docs/plans/markdown-architecture-v2-status.md`; current status is its Reconciliation 2026-10-17
> section.

Every packet final response must use exactly:

```md
# Packet NN result

## Status
COMPLETE | BLOCKED

## Plan versus actual
- Planned elapsed-clock budget:
- Actual elapsed-clock:
- Planned file ceiling:
- Actual files changed:
- Planned changed-line ceiling:
- Actual insertions + deletions:
- Variance:
- Variance explanation:

## Baseline
- Requested SHA:
- Actual starting SHA:
- Starting working-tree state:

## Files changed
- `path` — exact purpose
- ...

## Architecture and behavior
- Requirement:
  - Evidence:
- ...

## Source fidelity
- Raw-source cases:
- Line-ending cases:
- Untouched-range evidence:
- Stable-ID evidence:
- Shared-history evidence:

## Verification
- `command`
  - Result: PASS | FAIL
  - Evidence:
- ...

## Manual QA
- Case:
  - Result:
  - Evidence:
- ...

## Security
- PathBroker containment:
- Stale-command handling:
- Unsafe-content handling:
- No content leakage:

## Preservation
- Unrelated changes preserved:
- No branch/worktree:
- No commit/push/release/publication/version change:

## Remaining issue
None | exact blocker and unmet acceptance IDs

## Ledger
Updated `docs/plans/markdown-architecture-v2-status.md`: yes | no
```

Never write:

- “should work”;
- “appears correct”;
- “mostly complete”;
- “left for later” when it is a packet criterion.

Evidence must name a test, command, diff, hash, or observed result.

---
