# Format of the structured architecture

One Markdown file per subsystem in `work/product/<subsystem>.md`. Prose says what the subsystem is for. Each
requirement is one fenced block that opens with ```` ```json requirement ```` & holds one JSON object. Each file has
one ```` ```json actions ```` block: the actions of this subsystem in product terms. UTF-8, LF.

## Requirement

| Field | Meaning |
|---|---|
| `id` | Stable: `VR-<AREA>-<NNN>`, area 2 to 8 capitals. Never reused. |
| `title` | A few words. |
| `state` | `current`: decided & said to be delivered. `pending`: decided or proposed for later, or a known defect whose fix is still to come. `disputed`: sources contradict & no decision settles it. `unknown`: the code does it, no source says whether it should. |
| `statement` | One observable rule: "The app ...". |
| `sources` | List of `{path, line, kind, says}`. `kind` is `decision` (an owner's ruling), `contract`, `doc` or `code`. `says` is a short paraphrase. `current` needs at least one source that is not `code`. |
| `platforms` | `["windows","macos"]` or one of them. |
| `question` | The exact open question. Required for `disputed` & `unknown`, absent otherwise. |
| `cases` | List of cases. Required for `current` & `pending`, empty otherwise. |

## Case

| Field | Meaning |
|---|---|
| `id` | `P1`.. positive, `N1`.. negative, `B1`.. boundary. |
| `title` | What it shows. |
| `given` | `files`: list of `{name, text}` or `{name, base64}` or `{name, fill, bytes}` (`fill` repeated to exactly `bytes` bytes); `folders`: list of names. Names are relative to the case's own empty folder, with `/`. Other facts go in `state` as plain `{key: value}`. |
| `when` | List of steps `{as, action, inputs}`. `action` is in the actions block. An input that is a path in the case's folder is written `{"path": "name"}`. An input may use an earlier answer: `{"from": "step.field"}`. |
| `expect` | List of `{step, observe, op, value}`. |

`observe` is `outcome` (`accepted` or `refused`), `reason` (the refusal's words or code), a field the action declares,
or `file:<name>` (the bytes on disk afterwards, as text), `exists:<name>` (`true`/`false`).
`op` is one of `is`, `is_not`, `contains`, `not_contains`, `matches` (RE2), `at_least`, `at_most`, `length`,
`unchanged` (a `file:` only, same bytes as given; no value).
Every value is known from the sources or from plain reasoning on the given files, never from what the code answers now.

## Actions

List of `{name, means, inputs: {name: meaning}, answers: {field: meaning}, interface}`. `interface` says how a person or
program reaches it today: `window`, `cli`, `service`, `http` or `internal`.
