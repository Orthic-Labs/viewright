---
name: status-md-every-turn
description: "Adrian wants ViewRight's STATUS.md kept current at every turn during the RightKit port, and a plain yes/no on completeness."
metadata:
  node_type: memory
  type: feedback
  originSessionId: 8c70d89d-8345-4977-8586-5e511893f726
  modified: 2026-10-11T08:02:30.934Z
---

During the RightKit port, keep `/Volumes/D/claude/viewright/STATUS.md` up to date at every turn: update it before ending any turn in which state changed, then commit and push it.

**Why:** On 2026-10-11 Adrian asked "so vr is complete? the rightkit port? 100% cutover with all previous components swapped out and deleted? i want a status.md kept up to date at every turn." He needed a direct answer on completeness and a single file he can read instead of the chat.

**How to apply:** Lead any status answer with yes or no on "complete". Keep STATUS.md structured as: summary counts, done (with commits and what local code was deleted), in working tree, not started, blocked (on which RightKit version), stays local (by ruling), acceptance evidence, open defects. Never describe the port as complete while any item is blocked, uncommitted or lacks acceptance evidence. Related: [[no-task-chips-fix-inline]].
