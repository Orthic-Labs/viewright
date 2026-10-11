---
name: visual-audit-before-handoff
description: "Run /legion:audit-visual (frozen state matrix, real captures) before handing Adrian any UI build; one screenshot is not verification."
metadata:
  node_type: memory
  type: feedback
  originSessionId: 56767d96-d6bd-49c4-9ed9-16f450cd421b
  modified: 2026-10-04T17:46:15.033Z
---

Before giving Adrian an installed build with UI changes, run `/legion:audit-visual`: a frozen matrix of platforms × themes × viewports × states (including stress states like 12+ tabs/overflow, collapsed sidebar, popovers), real PNG captures with deterministic checks, then look at the pixels.

**Why:** On 2026-10-04 I shipped ViewRight 0.1.147 after one window capture; that capture already showed a sliced left tab and the + covering the active tab. Adrian asked "why was this passed to me without /legion:audit-visual". The audit then also caught a divider peeking past the + that the numeric checks passed.

**How to apply:** Drive states with awaited scripts (a non-awaited drive made every case falsely PASS); count unreached states as UNPROVEN; read captures, not just check results. In ViewRight browser QA, the "+" button creates Untitled tabs to reach overflow (fixture has only ~4 files). Legion's visual provider ignores `--visual-spec` (reports visual-spec-missing) as of Legion 0.3.21 — report it UNPROVEN rather than debugging it mid-delivery. Related: [[verify-by-reading-not-grepping]].
