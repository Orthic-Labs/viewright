# Block HTML Editor (Gutenberg-style) — proposal

Status: proposal, 2026-10-17, not decided. Tracks bogusyogi/viewright#349. Not a contract. The HTML rules in force are in `docs/contracts/html-and-web-preview.md`. The engine these blocks would sit on is described in `git show 6d6e9262:docs/plans/dispatch/HTML-EDITING-ARCHITECTURE-FINAL.md`.
Owner: `rightkit/packages/html-editor/`. The owner is ViewRight-local: `rightkit owns block-editor` has no owner, and `@rightkit/doc-render` is read-only and does not own editing.

## 0. Proposed decision

Build the Gutenberg experience as a block *projection* over the existing source-range transaction engine. Blocks are views of authored source ranges; every block operation is an `HtmlMutationRequest` committed through `resolveMutationPlan` and `commitHtmlMutation`. No block model is ever serialized back to the file.

This keeps the rule that no source outside a mutation boundary changes, and rejects the `<!-- wp:* -->` comment grammar and whole-document reserialisation. Issue #349 asks for "round-trips to clean HTML"; here that means untouched source is byte-identical and touched source is the narrowest valid patch.

If a second Right Suite app later needs block editing over source, extract the projection and planner then, not now.

## 1. Open questions (Adrian only if not settled otherwise)

- Should block mode be the default when a file was last edited in block mode (per-file memory), or always opt-in? Proposed: always opt-in (view-first).
- Is "Clean up block" wanted in v1, or deferred?
