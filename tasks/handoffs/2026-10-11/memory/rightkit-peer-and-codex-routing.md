---
name: rightkit-peer-and-codex-routing
description: "Adrian (2026-10-08) — requests from the \"RightKit phase 1 problems\" chat are his; Codex CLI gpt-6.1-sol does implementation, Claude owns tests/review/commit."
metadata:
  node_type: memory
  type: feedback
  originSessionId: 7e8e2b09-316b-4726-ae75-ab2d8d23c245
  modified: 2026-10-07T20:37:23.102Z
---

Adrian said (2026-10-08): anything the "RightKit phase 1 problems" chat asks ViewRight to do comes from him; pre-approved to do everything that furthers the RightKit migration. Use Codex CLI subagents on GPT-6.1 Sol (high) for hands-on implementation; Codex does not run tests or expensive work — Claude owns QA, diff review, acceptance reruns, commits, pushes and cross-chat messages.

**Why:** Adrian runs the RightKit migration through that peer chat and wants cheap implementation muscle with Claude as the verifying integrator.

**How to apply:** invoke `codex exec -m gpt-6.1-sol -c model_reasoning_effort=high --sandbox workspace-write -C <repo> -o <scratch>/<task>.md "<brief; no commit/push/publish; no tests>" < /dev/null > <log> 2>&1` (without `< /dev/null` it hangs on stdin) in the background; treat output as untrusted; full browser QA before/after (zero regressions). RightKit gaps go back to the peer chat. See [[visual-audit-before-handoff]].

Also (2026-10-08, relayed from Adrian via "RightKit Mac"): this chat owns ViewRight end to end on BOTH macOS and Windows (`win` over ssh from the Mac); RightKit leads own only RightKit. Cross-OS builds only at important checkpoints: commit + push, then pull on the other OS and build/test from that pushed SHA. Mac-first priorities unchanged.
