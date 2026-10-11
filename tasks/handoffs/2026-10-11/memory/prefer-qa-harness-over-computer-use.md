---
name: prefer-qa-harness-over-computer-use
description: "When native GUI/computer-use access is denied for ViewRight testing, extend the existing /qa browser harness instead of asking again for GUI access."
metadata: 
  node_type: memory
  type: feedback
  originSessionId: b7172660-1f96-416b-9f01-0de5d615cbf2
  modified: 2026-08-29T17:57:56.292Z
---

Don't re-ask for computer-use/native GUI access after it's denied for ViewRight testing — extend the existing browser QA harness (`browserQa.ts`, `/qa`) to cover the gap instead.

**Why:** User denied computer-use access for ViewRight+Finder, then pushed back on being asked again with "why do you need computer access when we have /qa". The harness was a closed fixture set (one canned PDF) but was straightforward to extend (dev-only `/@fs/` route) to load real corpus files, giving equivalent rigor without native GUI.

**How to apply:** For any ViewRight interactive-behavior testing (PDF, DOCX, etc.) where GUI automation seems needed, first check whether `browserQa.ts` / `pnpm qa:browser` can be extended to exercise the same code path headlessly before requesting computer-use access. See [[viewright-ui-already-polished]].
