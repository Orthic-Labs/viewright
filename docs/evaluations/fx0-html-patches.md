# Evaluation: fx0-style AI patches for existing HTML documents (#377)

Status: desk research, 2026-11-03. No prototype or measurement exists. Prior study: bogusyogi/claude `docs/architecture/2026-10-20-viewright-fx0-ondine-study.md`.

## What it is (verified from upstream sources)

- [vercel-labs/fx0](https://github.com/vercel-labs/fx0): an AI design agent that writes one standalone HTML file; created 2026-10-19, last push seen 2026-11-02, Apache-2.0, app version 0.0.10, built on the `libfx` agent package (pinned 0.0.15; npm licence Apache-2.0).
- Edits are atomic exact-match replacements; each target must match exactly once (`lib/tools.ts`). Artifacts are capped at 512 KiB (`lib/design-artifact.ts`). The final sandbox allows inline scripts; the provisional streaming preview strips them. Each turn keeps a design version.
- The README describes live preview updates that patch compatible stylesheets, inline styles on uniquely identified elements and identified leaf text without restarting scripts, and a reload for anything structural.
- The rest is hosted infrastructure (Vercel AI Gateway, Redis, Neon, Workflow World and Queues, sign-in, per-IP trial funding). None of it applies to a local viewer.

## What ViewRight does today

- `src/documents/html/htmlMutationEngine.ts`: a source-range transaction engine. A plan carries `expectedRevision`, a mutation boundary, an impact boundary and patches that each carry `expectedText`; it rejects stale revisions, mismatching slices and out-of-boundary patches, and fails closed. Design in `docs/HTML-EDITING-ARCHITECTURE.md` (marked historical).
- Supporting code: `sourceMap.ts` (parse5 offsets), `htmlMutationResolver.ts`, `useHtmlBlockUndoRedo.ts`, `htmlVisualSanitize.ts`; tests in `htmlMutationEngine.test.ts`.
- Safe mode is scriptless block and source editing; Interactive mode is an opaque-origin `srcdoc` iframe with `sandbox="allow-scripts"` and no `allow-same-origin` (`docs/HTML_SECURITY_INVARIANTS.md`). Unlike fx0, source outside the edited range is preserved by design.

## Fit and risks against the issue's test list

- Stale edits: covered by the revision guard plus `expectedText`; an AI patch maps onto `HtmlSourcePatch`. Strong fit. The base-version fence must be taken when the suggestion is requested, not when it is applied.
- Ambiguous matches: fx0's exactly-once rule matches the engine's fail-closed rule. Zero or multiple matches must reject with no byte change.
- Hostile scripts: a model patch could insert script, handlers or `javascript:` URLs. Patches must pass the same locked-range and sanitize checks as manual edits, must never weaken Safe mode's scriptless guarantee, and fx0's inline-script allowance must not relax Interactive's sandbox.
- Relative assets: fx0 assumes one self-contained file. Imported HTML uses relative CSS, images and sub-pages; a model may rewrite or invent paths. Needs fixtures and a rule that patches cannot add network or file references without review.
- Cancellation: the splice is synchronous and atomic, so cancellation concerns the model request only. Nothing may be written before an explicit apply; apply must be all-or-nothing and undoable through the existing undo stack.
- Model access is the real gap: no model client or key flow was found in the paths read. Any AI call needs a separate privacy, consent and offline decision, outside this evaluation.

## Licence and supply chain

Apache-2.0 is compatible as a reference. Import ideas only: no dependency on `libfx` or fx0, no hosted infrastructure, no telemetry. If a package were ever added, pin the exact version and place it in a RightKit package per the AGENTS.md rule (`rustright owns <capability>` first). `docs/rules/rightkit.md`, cited by AGENTS.md, is absent from this checkout; the rule is taken from the AGENTS.md summary only.

## RECOMMENDATION: defer the AI feature; keep the pattern

The engine already has the valuable parts (exact-text fence, revision fence, fail-closed, undo). What fx0 adds is a model loop, which is a product and privacy decision rather than an engineering gap. Revisit when a model integration exists. Meanwhile the cheap model-free step is a test-only fixture suite that feeds hand-written exact-match patches (stale, ambiguous, zero-match, script-inserting, relative-asset) through `commitHtmlMutation` and the preview.

The one measurement that would change this: run that suite on 10 or more real imported HTML files. If every hostile and stale case is rejected with unchanged bytes and untouched regions round-trip, prototype a suggest-then-apply panel behind a flag.

## What we did not measure

Patch success rate with any real model; round-trip fidelity of AI-authored patches; behaviour on large or minified files; preview diff cost; cancellation timing; platform differences; user demand. fx0 was read from its README and source, not run.
