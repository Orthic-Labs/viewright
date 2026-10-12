> Historical (2026-08-19). Current state: docs/FEATURES.md.

# Execution tickets

Bounded units of work derived from the format architecture pack. Each is written to be handed to
an executor who has not read the pack.

## How these tickets work

The verification is **machine-checked, not described**. Every ticket names a command that is red
before the work and green after. An executor does not need to judge whether the change is
architecturally correct — the guard does that.

Two guards carry most of the weight:

```text
node scripts/check-format-module-graph.mjs
  → static-import closure over the real module graph
  → known leaks are baseline groups; NEW leaks fail
  → a baseline group matching nothing ALSO fails, so a fix
    cannot leave dead baseline behind

pnpm vitest run src/app/resourceCensus.test.ts
  → deterministic live-resource counts by kind, format, and
    pinned-vs-evictable dirty state
```

## Rules for every ticket

1. **Do not edit the guard to make it pass.** Deleting a baseline group is part of finishing a
   ticket; adding one, widening a pattern, or removing a rule is not. If a ticket seems to require
   weakening a guard, stop and escalate — that means the ticket is wrong.
2. **Do not change acceptance tests to match your implementation.** Same escalation.
3. **Scope is the ticket.** Do not fix adjacent problems you notice. Note them and move on.
4. **Run the ticket's verification before opening a PR**, plus `pnpm typecheck`.
5. `pnpm lint` currently exits non-zero on `main` from pre-existing warnings. Do not attempt to fix
   those; only ensure your own files add none.

## Order

`VR-P0-1a` and `VR-P0-1b` are independent and can run in parallel. `VR-P0-3` should land before
`VR-P0-4`, because `VR-P0-4` depends on a heavyweight format actually being evictable while dirty.

| Ticket | Title | Depends on |
|---|---|---|
| VR-P0-1a | Remove EigenPal DOCX core from the cold-launch graph | — |
| VR-P0-1b | Remove pdf.js from the cold-launch graph | — |
| VR-P0-2 | Isolate TXT from the Markdown engine | — |
| VR-P0-3 | Externalize the image edit recipe | — |
| VR-P0-4 | Resource-aware mount policy | VR-P0-3 |

## Not yet ticketed

`P0-1` (PDF range-loading benchmark), `P0-6` (Markdown QA lifecycle) and `P0-7` (HTML narrow source
fidelity) are deliberately absent. The first is a measurement study whose outcome decides whether
there is any work at all; the other two need a decision from the product owner about acceptable
behavior before an executor can be given a pass/fail condition. Ticketing them now would hand out
work with no way to tell done from not-done.
