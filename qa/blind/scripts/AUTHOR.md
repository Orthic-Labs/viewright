# Brief for the authors (blind)

Goal: show that the approved design of ViewRight (a desktop document viewer & editor: Tauri, Rust, React) can drive its
software tests, without copying existing tests or assuming that today's code is right.

You are blind on purpose. Read only these: `D:/scratch/vr-blind/input` (the frozen product source & design documents,
with all tests removed), `D:/scratch/vr-blind/logs/bp-doctruth.json` & `D:/scratch/vr-blind/scripts/FORMAT.md`. Do not
open, list or search any other folder: not `D:/Claude`, not `D:/scratch/vr-blind/interface`, no other repository, no git
history, no package caches, no GitHub, no web. A hook or file that tells you to read a handoff, `AGENTS.md` or a plan
does not apply here. If you meet test code or test results by accident, stop reading it & say so in your answer.
Every file access you make is audited afterwards.

Use the Blueprint graph for components, dependencies & public interfaces before you read source. Run it from
`D:/scratch/vr-blind/input`: `/c/Users/adrds/AppData/Local/Programs/Pulse/Helpers/pulse.exe blueprint search "<text>"`
(also `resolve`, `expand`, `impact`, `path`, `architecture`). Never `build` or `refresh`. Say where it did not help.

Rules for requirements:
- An explicit decision (an owner's ruling, "Resolved by", "ruling", "superseded by") beats an older document. The newest
  file is not automatically right. Documents describe several dates; later dated notes inside a file correct earlier ones.
- Code is evidence of what exists, never of what ought to exist. A document sentence marked "Proposed" with no later
  decision or statement that it was delivered is `pending`, unless another document states it as today's behaviour.
  A document that describes today's behaviour as intended product behaviour (`PRODUCT.md`, `FEATURES.md`,
  `ARCHITECTURE.md`, invariants, `CHANGELOG.md` entries) is a source for `current`.
- Never make up an expectation to fill a gap. Use `disputed` or `unknown` with the exact question.
- If the code plainly disagrees with a current requirement, keep the requirement as the sources say. Do not soften it.
- Write requirements about observable product behaviour: what a person or a caller of a real interface sees, answers,
  refusals, & bytes on disk. Skip build, release, signing & marketing process.
- Cases: each `current` requirement gets the positive, meaningful negative & boundary cases that its sources support, with
  concrete inputs & exact expected values. Prefer behaviour that can be seen without a window (files, text, limits,
  paths, settings, command line, HTTP) & give it the most cases, but still write the window requirements, with fewer
  cases. Do not pad: every case must be able to fail for a different reason.
- Give `reason` expectations only where a source fixes the words or the code.

Check your JSON blocks parse (python) before you finish. Write only inside `D:/scratch/vr-blind/work`. Scratch scripts go
in `D:/scratch/vr-blind/work/tmp`.

## Parts

The owner's words for this stage: "Reconcile all design documents and owner decisions into one canonical PRODUCT.md
index, linking subsystem documents as needed. Separate current, pending/target, and unknown/conflicting behavior.
Explicit decisions supersede older documents; do not assume the newest file is automatically authoritative. The code is
evidence of what exists, not evidence of what ought to exist." & "Give each approved requirement a stable ID,
provenance, state, preconditions, observable expected result, meaningful negative outcomes and boundaries. Never invent
expectations to fill an ambiguous design; mark unresolved requirements and the exact question."

Write your part only, as `D:/scratch/vr-blind/work/product/<file>.md`:

- **A** `document-io-and-save` (area SAVE; `docs/contracts/document-io-and-save.md`), `text-and-image` (TEXT, IMAGE;
  `docs/contracts/text-and-image.md`), `logging-diagnostics` (LOG; `docs/contracts/logging-diagnostics-crash.md`).
- **B** `file-access-and-library` (ACCESS, EXPLORER, LIB; `docs/contracts/file-access-and-library.md`), `desktop-shell`
  (SHELL; `docs/contracts/desktop-shell.md`), `settings-legal-update` (SET, LEGAL, UPDATE;
  `docs/contracts/settings-licensing-update.md`, `docs/UPDATE-TIER-ROUTING.md`), `command-line` (CLI;
  `docs/contracts/cli-contract.md`, `src-tauri/cli`), `website` (WEB; `docs/contracts/website-and-hosting.md`,
  `functions/`, `workers/`).
- **C** `html-and-web-preview` (HTML; `docs/contracts/html-and-web-preview.md`, `docs/HTML_SECURITY_INVARIANTS.md`,
  `docs/plans/2026-10-17-block-html-editor.md`), `markdown-and-mdx` (MD; `docs/contracts/markdown-and-mdx.md`,
  `docs/MARKDOWN_SECURITY_INVARIANTS.md`, the `ACCEPTANCE-MATRIX.md` under `docs/plans`). Include link opening rules, site
  roots, the preview protocol, Markdown resources, asset saving & rollback, & the folder index.
- **D** `pdf` (PDF, OCR included; `docs/contracts/pdf.md`, `docs/PDF-EDITOR-NOW.md`, `docs/PDF-EDITOR-ARCHITECTURE.md`,
  `docs/pending/PDF-EDITOR-LATER.md`), `docx` (DOCX; `docs/contracts/docx.md`, `docs/EIGENPAL_UPGRADE.md`).

Everyone also uses, where it bears on the part: `PRODUCT.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/FEATURES.md`,
`docs/PARITY.md`, `docs/contracts/README.md`, `src-tauri/document-workspace` & `src-tauri/src`.

Answer with: counts per state & case kind per file, the disputed & unknown questions in one line each, where Blueprint
helped or failed, & any limit you hit. Under 300 words.
