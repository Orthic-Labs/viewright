---
name: audit-code-before-writing-architecture
description: Read every file an architecture doc makes claims about before writing it; never build conclusions on a subagent survey alone
metadata: 
  node_type: memory
  type: feedback
  originSessionId: c1dc8a5c-8f1e-450a-a711-74f9386ca5de
  modified: 2026-08-17T21:05:05.217Z
---

Before writing an architecture or design document about existing code, audit that
code directly — open every file the document makes claims about and trace every
symbol it names to its call sites. A subagent's survey is a starting point, never
the basis for a confident conclusion.

**Why:** Adrian asked why Sol kept finding errors in ViewRight's HTML editing
architecture doc. The answer was that I never audited the code — I delegated a
survey to a subagent, grepped a few names, and wrote authoritative-looking prose
(tables, file:line references, invariants) on top of it. Three revisions
followed, each triggered by Sol reading code I had not: a schema node I declared
missing was already built, the module I called "the current commit path" has no
production caller at all, and a validation guarantee I described was not what
parse5 actually does. Each error cost Adrian a review cycle. Confident prose over
thin verification is worse than admitting uncertainty, because it looks finished.

**How to apply:** For a design doc about existing code, budget the reading first:
open each relevant module end to end, run `grep -rn "<symbol>" src | grep -v test`
for every function the doc names to confirm it is actually reachable, and check
external library behaviour against its docs rather than assuming. Only then write.
If something remains unverified, say so in the document rather than phrasing it as
fact. See [[verify-by-reading-not-grepping]].
