# Bindings

One `<subsystem>.json` per subsystem (the product file's name). A binding says how to reach the product and where its
answers are. It can never say what they should be: the schema is closed, `observe` takes only places and shape
transforms, and unknown keys such as `expected`, `value` or `default` are refused.

```
python compile.py  PRODUCT_DIR OUT_DIR
python generate.py [--pending] OUT_DIR BINDINGS_DIR GO_DIR
python check.py    PRODUCT_DIR BINDINGS_DIR [WORK_DIR]
```

## File

```json
{
  "env": {"NAME": {"$profile": "dir"}},
  "harness_codes": ["unknown_call", "bad_request"],
  "harness_exit": [2],
  "state": {"<given.state key>": {"calls": [], "env": {}, "values": []}},
  "actions": {"<action>": {"calls": [], "observe": {}}},
  "cases": {"VR-X-001/P1": {"constraint": "exact technical reason"}}
}
```

- An action, a state key or one observed field may be `{"constraint": "reason"}` instead.
- A case may instead be `{"actions": {"<action>": {a whole action binding}}}`: it replaces that action for this case
  only. The case must use the action.
- `calls` may be `[]`: a state that is already so (then `values` is required) or an action that only observes the
  disk. Without a call to the product (`engine`, `cli`, `http`) a step has no `outcome` or `reason`; a case that
  asks for one is unbound.
- `harness_codes` (required with `engine`) and `harness_exit` (required with `cli`) name the replies that mean *the
  binding's request* was wrong. They fail the case and never count as a refusal. `[]` is allowed.
- `state`: runs before the steps. Use `{"$state": true}`, or list in `values` the state values it sets up.
  `env` values are read when a process starts.

## Calls

Common keys: `as`, `via`, `may_refuse`, `keep`, `reason_from`.

| `via` | keys | reply seen by pointers | refused |
|---|---|---|---|
| `engine` (`BLIND_ENGINE`) | `call`, `args` | the `ok` value | `{"err"}` |
| `cli` (`BLIND_CLI`) | `argv`, `stdin`, `cwd` | `/exit /stdout /stderr /json` | exit not 0 |
| `http` (`BLIND_NODE`, `BLIND_INPUT`) | `module`, `export`, `style` (`pages` or `worker`), `method`, `url`, `headers`, `body`, `bindings` (the handler's env), `params`, `refusal_status` | `/status /headers/x /body /body_base64 /json` | 4xx, plus listed 5xx |
| `write` (state only) | `path` (`$profile`), `content` | none | never |
| `disk` (action or state) | `do`, `path`, `to`, `content`, `encoding` (`base64`) | none | never |

`disk` acts as another program would, only inside the case folder. `do`: `write`, `append` (take `content`), `delete`
(a file or a whole folder; it must exist), `mkdir`, `rename` (`path` becomes `to`), `symlink` (a link at `path` that
points to `to`). If the system refuses a symlink (Windows without the right), the case is `not-run` with the system's
reason in the evidence line.

cli `argv` is a list, or one reference that gives a list (`{"$input": "args"}`; `{"path": ...}` entries in it become
full paths).

- Only an action's last call, or one marked `may_refuse`, can be refused; a refusal stops the rest.
- Crashes, timeouts, non-protocol output and unlisted 5xx fail the case.
- Refusal words: engine `code` and `message`; cli stderr and stdout; http body. `reason_from: ["/json/error/code"]`
  replaces them. An engine refusal has no observable fields.
- `keep: {"handle": {"call": "c", "pointer": "/handle"}}` stores a value for later steps (`$kept`).

## References (in anything sent)

| form | gives |
|---|---|
| `{"$input": "x", "optional": true}` | the step's input; `optional` drops the key or argument when not given |
| `{"$flag": "x", "then": ["--x"]}` | list item: `then` if the input is given and not `false` |
| `{"$call": "c", "pointer": "/p"}` | an earlier call of this action |
| `{"$kept": "name"}` | a value kept earlier in the case |
| `{"$dir": true}`, `{"$path": "n"}`, `{"$profile": "n"}` | the case folder, a path in it, a path in the case's profile |
| `{"$concat": [...]}` | joined text |
| `{"$state": true}` | the state value |
| `{"$file": {"$path": "n"}, "transform": ["base64_encode"]}` | the bytes of a file in the case folder; encode what is not UTF-8 |

## Observe

`{"call": "c", "pointer": "/p", "transform": [...]}` or `{"file": {"$profile": "n"}, "transform": [...]}`.
Transforms: `base64_encode`, `base64_decode`, `hex_encode`, `hex_decode`, `json_parse`, `{"pointer": "/p"}`,
`{"each": "/p"}` (that value of every list item; absent if one lacks it), `sum` (a list of numbers), `join_case`,
`relative_case`, `count`, `exists`. `outcome`, `reason`, `file:` and `exists:` need no binding.

## When a case is unbound

No file, unbound action, state or field; an input the case gives that no call sends; a needed input it does not give;
a `$kept` nobody keeps; an outcome asked of a step that calls nothing; a constraint. It is listed in `unbound.json`,
and its subtest is **skipped** as `HOLD (unbound)` with evidence result `unbound`, so a red test always means the
product or the contract. `go test` can therefore be green with cases unrun: count them in the evidence.

## Judging rules

- A value that is not there fails every op, `is_not` and `not_contains` included.
- A step that is not last and has no `outcome`/`reason` expectation must be accepted.
- `length` counts characters of a text answer, bytes of a file, items of a list.

## Running

`BLIND_EVIDENCE` is required. Set it to an absolute path and start from an empty file (lines are appended).
Each process gets its own HOME, USERPROFILE, APPDATA, LOCALAPPDATA and XDG folders. A program that asks Windows for
known folders ignores these: point it elsewhere with the product's own setting in `env`, or do not run it on a real
profile.

## Review every binding

The tools cannot tell a wrong place from an absent value: a wrong path satisfies `exists` = `false`, and a call that
does nothing satisfies `unchanged`. Check that a positive case proves each call and path the negative ones rely on.
