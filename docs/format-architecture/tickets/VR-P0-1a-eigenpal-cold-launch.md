> Historical (2026-09-29). Current state: docs/FEATURES.md.

# VR-P0-1a — Remove the EigenPal DOCX core from the cold-launch graph

**Size:** medium (bundler configuration; no product behavior change)
**Files:** `vite.config.ts`, possibly one or two `src/` import sites
**Do not touch:** `vendor/docx-editor/`, any DOCX product behavior

---

## Problem

The app entry chunk contains a hard static import of the 956kB EigenPal DOCX core:

```js
// dist/assets/index-*.js, first line of the module
import{ci as W}from"./format-docx-eigenpal-core-CaMb5ons.js"
```

So every cold launch downloads and evaluates the DOCX engine before the window paints, even when
no document is open. This violates R1 of the resource contract ("cold launch pays for the shell,
not document engines").

It is **not** a DOCX code problem. 17 chunks statically import that island, including `TxtEditor`,
`ImageViewer`, `HtmlDocument` and `base64` — none of which have anything to do with DOCX. That is
the signature of a *shared module* being hosted inside a format island: whoever imports the shared
module drags the whole island in.

Reproduce:

```bash
pnpm exec vite build
node -e "const g=require('./.cache/viewright/format-module-graph.json').chunks;
const core=Object.entries(g).find(([,c])=>c.name==='format-docx-eigenpal-core')[0];
console.log(Object.values(g).filter(c=>c.imports.includes(core)).map(c=>c.name));"
```

## What to do

Find which module inside the `format-docx-eigenpal-core` chunk is shared, and give it a chunk of
its own so the format island stops being a dependency of everything that imports it.

Start by listing the chunk's non-`@eigenpal` modules — the shared one will not be an EigenPal
module. Then adjust `packageChunk()` in `vite.config.ts` to assign it a dedicated chunk name.

**A previously attempted fix that did NOT work:** pinning `vite/preload-helper` to its own chunk
via `packageChunk()`. The build output was byte-identical, which means the bundler never consulted
`packageChunk()` for that id. If the shared module turns out to be a virtual module again, the
chunking option itself is the thing to investigate (this project builds on Vite 8 / rolldown, where
`manualChunks` is not necessarily the effective knob) — do not re-try the same edit and assume it
worked without diffing the output.

## Acceptance

```bash
pnpm exec vite build && node scripts/check-format-module-graph.mjs
```

1. Delete the `/^node_modules\/@eigenpal\//` and `/^node_modules\/prosemirror-/` baseline groups
   from the `shell-no-format-engines` rule in `scripts/check-format-module-graph.mjs`.
2. The guard must pass with those groups gone.
3. The entry chunk must no longer statically import any `format-docx-eigenpal-*` chunk:

```bash
grep -o 'import[^;]\{0,120\}format-docx-eigenpal[^;]\{0,60\}' dist/assets/index-*.js
# expected: no output
```

4. Opening a `.docx` still works: `pnpm vitest run src/documents/docx/`
5. `pnpm typecheck` clean.

## Out of scope

pdf.js in the shell (VR-P0-1b), the DOCX chunk's own size, DOCX hibernation.
