> Historical (2026-08-19). Current state: docs/FEATURES.md.

# VR-P0-1b — Remove pdf.js from the cold-launch graph

**Size:** small–medium
**Files:** `src/app/documentPrinting.ts`, its callers in `src/app/`
**Risk:** medium — this code has a known, previously-debugged failure mode. Read the whole ticket.

---

## Problem

The app entry chunk statically imports the 426kB `format-pdf` island:

```js
// dist/assets/index-*.js
import{a as Te,r as Ee,t as De}from"./format-pdf-DWJGxREo.js"
```

The path is `src/app/documentPrinting.ts` → `import * as pdfjs from "pdfjs-dist"` (line 1), and
`documentPrinting.ts` is statically imported by `App.tsx` and `useDocuments.ts`. So every cold
launch pays for pdf.js, including sessions that never open a PDF. This violates R1 of the resource
contract.

## The trap — read before changing anything

The static import is **deliberate**. The comment at the top of `documentPrinting.ts` records a real
bug that a previous dynamic-import attempt caused:

> pdf.js's `getDocument()` spins up a Web Worker to parse the PDF off the main thread, and if that
> worker never starts (silently, e.g. resolving `?url` through a fresh dynamic import chunk rather
> than the already-loaded static module), `getDocument().promise` just hangs forever — no error, no
> rejection, nothing to catch.

So a naive "make it a dynamic import" reintroduces a silent hang in PDF printing. The fix must keep
**one** worker-URL resolution shared with `PdfViewer.tsx`, which does the identical top-level setup.

## What to do

Move the pdf.js-dependent part of `documentPrinting.ts` behind the same lazy boundary the PDF
viewer already uses, so the shell keeps only the non-PDF printing helpers.

Suggested shape (adapt as the code requires):

- split the pdf.js-touching function(s) into a separate module inside `src/documents/pdf/`, so
  `packageChunk()` naturally groups it with `format-pdf`;
- have `documentPrinting.ts` reach it through a dynamic import at call time;
- keep the worker-src assignment in exactly one place that both the viewer and the print path
  resolve to, so the worker URL is never resolved twice through different chunks.

If you cannot satisfy the worker constraint without the static import, **stop and escalate** with
what you found. A silent print hang is worse than 426kB of cold start.

## Acceptance

```bash
pnpm exec vite build && node scripts/check-format-module-graph.mjs
```

1. Delete the `/^node_modules\/pdfjs-dist\//` baseline group from the `shell-no-format-engines`
   rule in `scripts/check-format-module-graph.mjs`.
2. The guard must pass with that group gone.
3. The entry chunk must not statically import the PDF island:

```bash
grep -o 'import[^;]\{0,120\}format-pdf[^;]\{0,60\}' dist/assets/index-*.js
# expected: no output
```

4. `pnpm vitest run src/app/documentPrinting.test.ts src/documents/pdf/` passes.
5. **Manual check, required** — the automated tests do not cover the worker hang: open a PDF in the
   running app and print it (`pnpm qa:browser`, stop with `pnpm qa:browser:stop`). Confirm the print
   path completes rather than hanging. Record the result in the PR.
6. `pnpm typecheck` clean.

## Out of scope

The EigenPal cold-launch edge (VR-P0-1a), PDF range loading, PDF editing.
