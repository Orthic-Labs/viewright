# Brief for the comparison (not blind)

The generated suite is frozen & has run. You wrote none of it. The owner's words:

"Unblind and independently compare. Only now may a separate reviewer see the existing tests. Compare by distinct
behavioral requirement, not raw test count. Report existing behaviors absent from generated tests, generated behaviors
absent from the existing suite, duplicates, weak assertions, incorrect expectations, genuine interface constraints and
design gaps. Preserve legitimate historical regressions. Do not delete an existing test solely because the new suite is
smaller."

Everything is in `D:/Claude/viewright` (branch `bench/blind-contracts`); change nothing there. Write only your one output
file. Do not run builds, tests or the app. Do not read `D:/scratch/vr-blind` besides this brief & your output.

Generated side, in `qa/blind`: `contracts/current.json`, `pending.json`, `unresolved.json`; `product/*.md` (sources);
`bindings/*.json`; `go/unbound.json` (cases no interface could run, with reasons);
`evidence/run-windows/evidence.jsonl` (the run: 83 passed, 12 failed).

Existing side: part 1 is `qa/go/engine`, `qa/go/functions`, `qa/go/fixture`, `qa/go/vr/*_test.go` & the four
`src/**/*.test.ts*`. Part 2 is `qa/go/journeys` (the window tests).

For your part, read every existing test & say which behaviour it protects. Judge by reading the assertions, not the names.
Write one JSON file with:

- `existing`: one row per distinct behaviour: `{behaviour, tests: ["file:line Name"], contract: [ids] or [], covered:
  "ran" | "contract-only" | "pending-only" | "unresolved" | "absent", note}`. `ran` needs a case in the evidence that passed
  or failed for that same behaviour & would catch the same break; say in `note` when it is weaker. `contract-only` means a
  current contract states it but its cases are held.
- `design_gap`: behaviours that are `absent` because no design document states them (check `docs` & `PRODUCT.md`).
- `regressions`: existing tests that protect a past bug & have no generated counterpart. They must stay.
- `weak`: existing or generated assertions that could pass while the behaviour is broken, with `file:line` & why.
- `duplicates`: the same behaviour checked twice, on either side.
- `questions`: anything you could not settle.

Part 1 also writes:
- `new`: current contracts with a case that ran & whose behaviour no existing test checks (look in both existing parts).
- `failures`: each of the 12 failed cases with `verdict`: `product defect`, `wrong expectation`, `wrong binding` or
  `harness limit`, & the proof (`path:line` in the product, the design source & the binding). Read the source line the
  contract cites; the contract decides what is right unless it misread its source.
- `false_passes`: check every one of the 83 passing cases for a pass that proves nothing (refused for another reason, a
  call that did nothing, a wrong place read). List the doubtful ones with the reason.

Count rows with a command, never by hand, & give the totals in your answer (under 200 words).
