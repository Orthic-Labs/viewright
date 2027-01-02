# Blind architecture, contract & test benchmark: ViewRight

2 January 2027. Ordered by Adrian: "contract defines the test; executing the test judges the code."

## Result

**The method works, but it can't replace ViewRight's existing tests today.** From the structured design on, the whole
chain is deterministic: two runs of the compiler & generator gave 45 identical files. But only 95 of 727 current cases
could run, because the rest need ViewRight's window (on hold), a missing call, a sample file or a better binding.

| | Count |
|---|---|
| Requirements | 329: 237 current, 57 pending, 13 disputed, 22 unknown |
| Cases for current requirements | 727: 268 positive, 322 negative, 137 boundary |
| Ran | 95: **83 pass, 12 fail** |
| Passes that prove little (reviewer) | 13 of the 83, so 70 solid passes |
| Held, never counted as a pass | 632; 355 of them at least partly for the window |
| Pending cases | 88, generated apart in `go-pending`; 5 could run, none was run |
| Current contracts with every case runnable | 11 of 237 |

## What the 12 failures are

| Cases | Verdict | Why |
|---|---|---|
| `VR-SAVE-007` N1, N3 | Product gap | A text or Word file over the limit is refused, but the message does not name the limit. `docs/contracts/document-io-and-save.md` C6 says it must. |
| `VR-SAVE-007` N2 | **Adrian decides** | An image one byte over 50 MiB opens. Two design documents say 50 MiB; RightKit allows 200 MiB on purpose. Either the documents or the product is out of date. |
| `VR-DOCX-006` N1, `VR-IMAGE-005` N1 | Wrong expectation | The author took the Rust name of an error code & an empty text from the code; the sources fix neither. |
| `VR-EXPLORER-007` B1, N1 | Wrong binding | The binding counts the characters of a text; the runner counts only lists. |
| `VR-WEB-001` P1, N1, `VR-WEB-004` N1, N2, P1 | Runner limit | The website handler gave no answer in the runner & the evidence does not record why. It needs a key-value store that the runner cannot supply, which is the likely cause but is unproven. |

No contract, case or binding was changed after the run.

## Compared with the existing tests

Two reviewers who wrote none of the suite read every existing test. Counted by behaviour, not by test:

| Existing behaviours | Rules (part 1) | Window (part 2) | Together |
|---|---|---|---|
| Checked by a generated case that ran | 20 | 1 | 21 |
| Stated by a current contract, case held | 37 | 46 | 83 |
| Only a pending contract | 4 | 8 | 12 |
| Only an open question | 7 | 2 | 9 |
| In no contract | 25 | 36 | 61 |
| Total | 93 | 93 | 186 |

- **The design knows 125 of 186 behaviours (67%).** A generated test that ran would notice a break in 21 (11%).
- **61 behaviours are in no contract**, mostly because no design document states them: bar layout, tab drag & names, find
  in previews, speed limits, caret & scroll restore, & several folder rules. Those are gaps in the design documents.
- **36 groups of regression tests have no generated counterpart. They must stay.** No existing test was removed or changed.
- **11 contracts ran something no existing test checks**, such as: a listing grants nothing, the home folder is never a
  site root, a pasted picture that is already there is reused, & binary content in a text file is refused. 3 of the 11
  passes are doubtful.
- Weak assertions: 37, duplicates: 17, on both sides. Details: [`review/part1.json`](review/part1.json),
  [`review/part2.json`](review/part2.json). The reviewers searched the documents for design gaps; they did not read them
  in full.

Open question from the window review: `docs/FEATURES.md:132` says a web link opens in a ViewRight tab, & the existing test
`qa/go/journeys/web_url_test.go:100` expects the system browser. Nobody traced the product code. The other 35 open questions are in
[`contracts/unresolved.json`](contracts/unresolved.json).

## What was run on

| | |
|---|---|
| Product & frozen revision | ViewRight `876f7a3b154ada65d442dc8ae7a9cce61cc9257c`. The run's commit `fee5f6a4` has the same product code: outside `qa/blind` only `.gate.toml` & `journeys.toml` differ. |
| Programs | Built & stored by Gate; their SHA-256 are in `evidence/run-windows/stored-*.json` |
| Machine | Adrian's Dell, Windows 10.0.26300. **Mac: not run.** |
| Test run | RightKit `qa-journeys`, 31 s. Its verdict is "failed", as it must be with 12 failures. |
| Models | Authors, toolsmith & reviewers: `claude-sonnet-5-6`. Lead: `claude-opus-5-6`. Effort of the agents: not set, so unknown. |
| Harness | Claude Code in the Claude desktop app; version not recorded |
| Graph | Blueprint (Pulse 0.2.43) built a real graph of the blind copy: 413 files, 10,239 nodes, 15,914 edges. It cannot write `PRODUCT.md` or contracts, `architecture` & `impact` gave no answer or timed out, & searches were mostly noise. The authors read the files themselves, & the scripts here do the rest. |

## How blind it was

- The copy left out 270 files (tests, fixtures, manifests, results, history) & cut sentences that name a test:
  `evidence/input.json` lists all of it.
- The lead had seen the existing tests, so fresh agents wrote every requirement, contract, case & binding. The lead wrote
  the format, the briefs & the copy script, & corrected one step name (`VR-MD-061` N3) & two checks in the tools.
- `viewright-dev --engine`, the app's windowless entry, was withheld until the contracts were frozen. Its calls were
  chosen for the existing tests, so it shapes what could run.
- Every tool call of the five agents was checked afterwards (`evidence/audit.json`): none named a folder outside the
  benchmark, except the Blueprint program. Each agent's session also showed the repository's branch & recent commit titles.

## What went wrong

1. **The first run started the real app.** The runner left out the `--engine` switch, so the development build started as
   the whole app & reached for Adrian's real data folder. It stopped with an error box. By the code it stopped before it
   read or wrote any data there. The switch is always passed now, & the run was repeated from the start.
2. A second binding pass, meant to raise the 95, was stopped: the command that wrote its brief was denied.
3. Gate refused the suite twice (undeclared tests, a log that is not JSON) & the runner once (a group name). Fixed in the
   declarations only.
4. No test was shown to go red on a deliberate break. Red is shown only by the 12 failures.

## Time & cost

| Stage | Wall time |
|---|---|
| Freeze & graph | about 6 min (graph 8 s) |
| Design into requirements, 4 authors at once; tools | 18 min (slowest author 17.6 min; tools 10 min, then 3 min) |
| Compile, twice, & generate, twice | seconds |
| Bindings, 4 at once | 6 min |
| Gate build of the three programs | 15 min the first time, 10 of them in the queue |
| Test run | 31 s |
| Comparison, 2 reviewers at once | 9 min |

| Tokens | New input | Cache write | Cache read | Output |
|---|---|---|---|---|
| 4 authors (requirements & bindings) | 226 | 1,739,390 | 19,400,718 | 365,126 |
| Toolsmith | 22 | 244,671 | 552,742 | 94,534 |
| 2 reviewers | 112 | 496,726 | 8,456,968 | 83,069 |
| Lead, until the report | 170 | 248,305 | 22,601,706 | 73,271 |

Money cost: unknown; the harness reports none. Two agent steps were repeated (tools extended, bindings tried again).

## SHA-256

| What | SHA-256 |
|---|---|
| Frozen input (the list `evidence/input.sha256`) | `64466f43566671e68c704eab8fac3d81ed81f1b4964468371face2ef856496d0` |
| `PRODUCT.md` | `8a78c6af01879e86b0e2cd4cf5d5e4b62d7e7b10fcc9450cc5d33d7610c586ae` |
| `contracts/current.json` | `ce23f38f7758d6f719d04571444b7e12b979bb35bdcbf4b2840d1a6436635395` |
| `contracts/pending.json` | `f0981734a76562ba47d6e92d47b3bb44657d0b9e33e33c91d0e1acb43e2f3f8e` |
| `contracts/unresolved.json` | `de312e2e61986df4498495a22dea6a529d0b4fb2422eac245b32c24f4c8755f8` |
| Tests as first frozen (list) | `d955b6270b06eb4fde8704ea985b4013bc46f3890528853e861e6bebcb0c22fb` |
| Tests as run, with the switch (list) | `b14716e7a3c52b241a5030ac3e7df1011964191c9de4dac425017b9d5227d02f` |
| `evidence/run-windows/evidence.jsonl` | `1213671780fda202635c578e3ef60a50c6d4817ea1c1dee7507b9d5cbfd3a36c` |

## Do it again

From the repository root, in Git Bash, with Gate, Go, Node & Python:

```sh
python qa/blind/scripts/freeze.py . 876f7a3b <new folder>/input <new folder>/interface
python qa/blind/tools/check.py qa/blind/product qa/blind/bindings <work folder>
python qa/blind/scripts/declare.py qa/blind/go journeys.toml
gate build . --workspace qa-blind --workspace viewright-dev --workspace viewright-cli
bash qa/blind/scripts/run.sh <empty folder>
python qa/blind/scripts/figures.py
```

`compile.py` looks for the frozen input at `D:/scratch/vr-blind/input`, where the first command must put it. The briefs the
agents got are in [`scripts`](scripts). The step from documents to requirements is an agent's judgement: another run would
word & split them differently. Everything after it repeats exactly.

## Worth fixing before the next app runs this

1. Add to the app's windowless entry the calls the held cases name, each a call into product code: opened text with its
   encoding, text saves, & the settings bridge (`rightkit_settings_*`). Look first at the 39 of its 64 calls no binding uses
   yet.
2. Keep every error message in the evidence, & have a second person read the bindings before the run: 2 failures & 13
   doubtful passes came from bindings & thin cases.
3. Write the 61 missing behaviours into the design documents. Until then no generator can find them.
