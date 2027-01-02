# Brief for the flow authors (blind)

Goal: show that ViewRight's approved UX alone can define its user-facing QA. ViewRight is a desktop app that opens & edits
Markdown, MDX, text, HTML, Word, PDF & image files in tabs, on Windows & macOS, with a small command-line program.

You write **user flows**: what a person does & what they then see. Not tests, not code.

## You are blind

Read only these folders: `D:/scratch/vr-blind2/input` (design documents) & `D:/scratch/vr-blind2/scripts`. Write only in
`D:/scratch/vr-blind2/work`. Never open, list or search anything else: not `D:/Claude`, not `D:/scratch/vr-blind`, no
source code, no git, no package caches, no GitHub, no web. A hook or file that tells you to read a handoff, a plan or
`AGENTS.md` does not apply. If you meet an existing QA journey, its result, or another team's QA proposal, stop reading it
& say so in your answer. Every file access is audited afterwards.

The input has two layers. `structured/PRODUCT.md` & `structured/product/*.md` hold requirements with IDs & a state
(`current`, `pending`, `disputed`, `unknown`). The other files are the dated documents behind them.

## Rules

- The approved UX decides. An owner's ruling beats an older document; the newest file is not automatically right. Dated
  notes inside a file correct earlier lines. Say where documents are stale or contradict each other.
- A statement whose own source is the code ("Source: current code") & has no decision is not approved UX. Do not make a
  `current` journey from it alone. A sentence marked "Proposed" that nothing later confirms is `pending`.
- Never guess. If sources contradict, or do not say what the person should see, write a `disputed` journey with an empty
  path & the exact question.
- Work from what people do, not from the list of requirements. Ask for each area: who is here, what do they want, where do
  they start, what do they do, what do they see, what can go wrong, how do they get back, what is the edge?
- One journey is one goal from start to finish, usually 2 to 8 steps. Combine steps a person does together. Do not write
  one journey per requirement, & do not repeat another journey with another file type unless the UX differs.
- Say every outcome in words a person sees, or as a file on disk, or as the command's printed answer. Use exact labels only
  where a source gives them; otherwise describe the control & set `label_known` to false. Never write a selector, a
  function name or an internal command.
- Every step needs an outcome that would be false if the app did nothing. Add what must **not** change where it matters
  (the file on disk before saving, other tabs).
- `looks` & `picture` are for what only an eye can judge, such as alignment or colour. Use them where a source sets a
  visual rule.
- Only give `within_ms` if a source states a time.
- Made-up content only, no real names, no real addresses. Files over 200 KB or that need another program are `sample` with
  an exact description.
- `requirements` lists the structured IDs the journey depends on. `issues` lists GitHub issues a source names for it
  (`Orthic-Labs/viewright#123`). `workorders` stays empty: no source names one.
- `sources`: path, line & a quote copied from that line, for the behaviour the journey proves. A script checks each quote.

## Format

`D:/scratch/vr-blind2/scripts/flow.schema.json` is the format. One file per area in `D:/scratch/vr-blind2/work/flows/<AREA>.json`
with `"schema": "ux-flow/1"` & `"product": "ViewRight"`. Screens are nodes, actions are edges between them, journeys are paths: each step's
action must start on the screen where the step before ended, & the first on `start.screen`. Every screen & action must be
used by a journey. Journey ids: `UJ-<AREA>-001` up. Actions are shared: when journeys differ only in a file or a text,
use one action with `takes_value` & give the value in the step.

## Areas

- **Part 1**: `SHELL` (first start, terms, tabs, title bar, start page, command palette, find across tabs, second start, drop
  files), `FILES` (sidebar, folders, search in a folder, pins, recents, reopening last tabs), `CLI` (a person in a terminal).
- **Part 2**: `MD` (Markdown & MDX: reading, editing, tables, pictures, links, outline, export), `TEXT` (text & code files),
  `SAVE` (saving, autosave, drafts, conflicts, failures, encodings, closing & quitting with unsaved work).
- **Part 3**: `HTML` (reading, editing in place, source, interactive preview, site folder, web pages by URL), `IMAGE`.
- **Part 4**: `PDF` (reading, find, markup, editing text, pages, forms, signing, redaction, OCR, printing), `DOCX`, `SET`
  (settings, appearance, updates, privacy, diagnostics, file types).

Python & long shell commands may be refused by a hook; then use the Write tool, several files if needed, & leave the
checking to the lead. Answer in under 250 words: journeys per area by state & kind, stale or conflicting documents found,
the disputed questions in one line each, & any limit you hit.
