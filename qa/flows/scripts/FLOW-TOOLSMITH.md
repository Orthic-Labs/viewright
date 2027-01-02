# Brief for the flow toolsmith (blind)

The isolation rules of `FLOW-AUTHOR.md` bind you: read only `D:/scratch/vr-blind2/scripts` & your own work folder, & do not
open the other authors' `work/flows`. You need no product knowledge.

Build one Go program, `flowkit`, in `D:/scratch/vr-blind2/work/flowkit` (module `flowkit`, Go 1.27, package `main` in its
root, standard library plus `github.com/santhosh-tekuri/jsonschema/v6` only; do not write `go.sum`). You cannot run Go: write with
care, keep it small & clear, & leave compiling to the lead, who sends you the errors. `gofmt -l` may work.

Owner's words: "Use schema-validated JSON as the canonical user-flow format. Optional HTML is generated for human review, not
another source of truth. These user-flow definitions generate executable Go QA journeys using the existing RightKit QA
mechanism and its existing manifest format. Do not introduce a separate runner ... Journeys are product-owned and have
stable IDs. Generate and persist their definitions/dependency links when Workorders are created. A journey can depend on
multiple issues and Workorders, and each Workorder can affect multiple journeys. ... QA runs afterward against the exact
qualified merged product artifact, once all prerequisite Workorders have landed. ... Re-run affected journeys only, with
evidence-backed reuse where inputs are unchanged." & "Record genuine unsupported actions/observations as HOLD rather than
replace them with an undocumented hidden command."

Commands (`flowkit <command> [flags]`; errors all at once on stderr, exit 1; output sorted, LF, no time, no machine path):

1. `check -schema S -input INPUT -flows DIR`: validates each file against the JSON Schema, then: unique ids across files,
   area matches file & id; every `from`, `to`, `start.screen` & action exists; each path is connected; no unused screen or
   action; `takes_value` has a value in the step, others have none; files named by steps, outcomes & `open` are in `start.files`
   or are made by an earlier step; every source path, line & quote exists in INPUT (white space folded); `current` & `pending` have at least one outcome
   per step; requirement ids exist in INPUT's `structured/product/*.md` (`"id": "VR-..."`), & a `current` journey needs at
   least one requirement whose state there is `current`, or a `decision` source.
2. `index -flows DIR -out FILE`: `links.json`, the persisted definitions & dependency links: per journey its title, state, kind,
   platforms, requirements, issues, workorders, the SHA-256 of its definition (journey + its actions & screens, canonical JSON);
   & the reverse maps requirement -> journeys, issue -> journeys, workorder -> journeys.
3. `link -links FILE -workorders FILE -out FILE`: merges a Workorder list `{"workorders":[{"id","issues":[],"requirements":[],"landed":bool}]}` into
   the links: a Workorder affects each journey that shares an issue or requirement, or names it. Adds per journey `ready` (all its
   Workorders landed) & per issue `closes_when` (its journeys).
4. `affected -links FILE -evidence FILE -pins FILE -out FILE`: which journeys must run again & why, & which may reuse evidence: reuse
   only when the definition, binding, product artifact & runner hashes in the evidence equal the current pins. `pins` = `{"artifact":..,
   "runner":.., "bindings":{"<journey>":..}}`; evidence = `{"runs":[{"journey","definition","binding","artifact","runner","result"}]}`; only `pass` is reused.
5. `html -flows DIR -out FILE`: one self-contained page, no script needed: for each area an SVG graph of screens & actions (simple
   layered layout you compute) & per journey a readable card: actor, goal, state, kind, start, numbered steps with what the person should see,
   sources, question. Plain, calm, readable on a phone, light & dark by `prefers-color-scheme`.
6. `generate -flows DIR -bindings DIR -out DIR -manifest FILE`: writes the Go journeys. Two packages, as the two surfaces must not
   share code: `OUT/window` (package `window`) & `OUT/terminal` (package `terminal`). A journey is a terminal one if every
   action is `run command`, `another program ...` or `look`, else a window one. One file per area, one `func TestUJ_<AREA>_<NNN>(t *testing.T)` per `current`
   journey: it calls `play(t, journey{...})` with the whole journey as Go literals, readable, with the sentence of each step. `pending` ones are
   listed in `OUT/pending.json` & get no test; `disputed` in `OUT/disputed.json`. Writes `OUT/hold.json`: per journey & step the exact reason it
   cannot run. Writes FILE, a `journeys.toml` part, one `[[journey]]` per area & package, form below. It copies the runtime files embedded in `flowkit` (`embed`):
   `runtime/window.go.txt`, `runtime/terminal.go.txt`, `runtime/shared.go.txt` -> both packages (`package` line replaced).
7. `repeat -flows DIR -bindings DIR -work DIR`: runs 2, 5 & 6 twice into new folders & compares SHA-256 of every file.

**Bindings**, one JSON per area, written later by someone who sees the interface. They may never hold an expected value
(refuse unknown keys). Form: `{"targets": {"<role>|<name>|<in>": {"selector": "css", "text": "exact|contains|none", "nth": 1} or {"hold": "reason"}}, "actions":
{"<action id>": {"hold": "reason"}}, "outcomes": {"<action id or journey id>/<index>": {"hold": "reason"}}, "journeys": {"<id>": {"hold": "reason"}}, "window_hold": "reason"}`. A
target without an entry is a hold: "no binding". Document it in `BINDINGS.md`.

**Terminal runtime** (standard library only): runs the program named by `UX_CLI` with the step's arguments; files live in `t.TempDir()`;
`HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA` & `XDG_*` point into it; 20 s limit; refuses to start unless `UX_CLI` is absolute & its SHA-256 equals
`UX_CLI_SHA256`. Checks each outcome; a missing value fails every check, "does not" ones too. Any outcome that is held: the whole journey is HOLD, `t.Skip("HOLD: ...")`, never a pass.

**Window runtime**: drives an interface `door` that you define with exactly what the steps need (open a file, click, type, press, read texts, read
state, picture ...). The lead connects it to RightKit's `rightctl` session in a file `connect.go` you do not write: declare `func openDoor(t *testing.T, j journey) door` as missing & say so.
While `window_hold` is set the journey is skipped as HOLD **before** `openDoor` is called, so nothing starts.

Both write one JSON line per journey to the file `UX_EVIDENCE` names (required, absolute): `{journey, definition, result: pass|fail|hold, step, expected, observed, reason, error}`. A
long text becomes its length & SHA-256. Error text is always kept.

**Manifest form**:

```toml
[[journey]]
id = "flow-terminal-cli"
title = "User flows, terminal: CLI"
platforms = ["macos", "windows"]
surface = "engine"
tier = "fast"
class = "core"
batch = "flows-terminal"
reset = "read-only"
go = { output = "qa-go/viewright-flows-terminal", dir = "qa/go/flows/terminal", test = [
  "TestUJ_CLI_001",
] }
```

For window ones: `surface = "dev"`, `batch = "flows-window"`, `reset = "verified"`, output `qa-go/viewright-flows-window`, dir `qa/go/flows/window`, one `[[journey]]` per test
(`id` = the test name, `test = "TestUJ_..."`). Platforms come from the journeys; group terminal ones by equal platforms.

Also write `testdata/`: a small made-up flow file with its bindings that passes, & bad ones (broken path, unknown key, false quote,
binding with an expected value), & `main_test.go` that checks each with the functions directly. Answer in under 200 words: what exists, how to
run it, what is uncertain.
