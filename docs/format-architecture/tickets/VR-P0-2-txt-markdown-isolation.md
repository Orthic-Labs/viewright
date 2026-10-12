> Historical (2026-08-19). Current state: docs/FEATURES.md.

# VR-P0-2 — Isolate TXT from the Markdown engine

**Size:** medium
**Files:** `src/documents/txt/sourceExtensions.ts`, `src/documents/txt/useCodeMirrorSourceEditor.ts`,
`src/documents/txt/TxtEditor.tsx`
**Do not touch:** Markdown behavior, the Markdown source drawer, `src/documents/markdown/core/`

---

## Problem

Opening a plain `.txt` file loads the entire Markdown engine. `TxtEditor` builds to **564kB** — the
fourth-largest chunk in the app, larger than `format-pdf` — and its static import closure reaches:

| What | Modules |
|---|---|
| remark / micromark / mdast / unified | 160 |
| first-party `src/documents/markdown/**` | 32 |
| `@codemirror/lang-markdown`, `@codemirror/lang-html` | 2 |
| `@lezer/markdown` | 1 |

The static import sites are visible in three files:

```
src/documents/txt/sourceExtensions.ts:11   @codemirror/lang-html
src/documents/txt/sourceExtensions.ts:13   @codemirror/lang-markdown
src/documents/txt/sourceExtensions.ts:39   ../markdown/references/markdownCompletion
src/documents/txt/sourceExtensions.ts:40   ../markdown/analysis/analyzeMarkdown
src/documents/txt/sourceExtensions.ts:41   ../markdown/analysis/markdownIssueCodeMirror
src/documents/txt/useCodeMirrorSourceEditor.ts:19-21  markdownAsset, markdownAssetSettings, smartPaste
src/documents/txt/TxtEditor.tsx:6,22       MarkdownSourceToolbar, useMarkdownCoreOptional
```

These modules are shared because `TxtEditor` also serves as the Markdown and HTML *source* editor.
The sharing is fine; paying for it when the language is `"txt"` is not.

## What to do

Split the CodeMirror extension set into a plain core and language-specific enhancements, and load
the enhancements only when the editor's `language` actually requires them.

The existing compartment mechanism is the tool for this — `useCodeMirrorSourceEditor` already
reconfigures `languageCompartment`, `completionCompartment`, `diagnosticsCompartment` and
`gutterCompartment` at runtime, so a plain-text editor can mount with empty compartments and a
Markdown/HTML source editor can fill them after an async import.

Constraints:

- **No behavior change for `.md` or `.html` source editing.** Every feature available today must
  still be available; it may arrive a frame later.
- **No new editor framework, no new dependency.** (Resource contract §12.)
- Plain `.txt` must not lose: undo/redo, find/replace, word wrap, invisibles, print.

## Acceptance

```bash
pnpm exec vite build && node scripts/check-format-module-graph.mjs
```

1. Delete **all four** baseline groups from the `txt-no-markdown-engine` rule in
   `scripts/check-format-module-graph.mjs`.
2. The guard must pass with those groups gone — meaning TXT's static closure reaches no Markdown
   first-party module, no `@lezer/markdown`, no `lang-markdown`/`lang-html`, and none of the
   remark/micromark/mdast/unified stack.
3. The `TxtEditor` chunk must shrink substantially. Record before/after sizes in the PR:

```bash
ls -la dist/assets/TxtEditor-*.js   # 564kB before
```

4. `pnpm vitest run src/documents/txt/ src/documents/markdown/` passes.
5. `pnpm typecheck` clean.
6. Manual check: open a `.txt`, a `.md` (including its source drawer), and an `.html` file. Confirm
   Markdown source completion, diagnostics and smart paste still work in the Markdown drawer.

## Note

If a partial split is achievable but full isolation is not, land the partial split and report
exactly which baseline group could not be removed and why. **Do not** widen a baseline pattern or
delete a rule to force a pass — a partially-fixed leak with an honest note is a good outcome; a
green guard that stopped checking is not.
