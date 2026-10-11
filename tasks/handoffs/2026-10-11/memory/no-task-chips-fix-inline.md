---
name: no-task-chips-fix-inline
description: "Adrian does not want suggested-task chips, new chats, sessions or worktrees for side issues; fix in line on the current branch or report in chat."
metadata:
  node_type: memory
  type: feedback
  originSessionId: 8c70d89d-8345-4977-8586-5e511893f726
  modified: 2026-10-11T07:49:12.118Z
---

Do not create suggested-task chips (`spawn_task`), and do not propose or spawn a new chat, session or worktree for a side issue. Do not park a finding as a follow-up for someone else to pick up. When an out-of-scope problem turns up, fix it in this chat on the current branch, or report it in this chat (and to the RightKit lead chat if it is RightKit's).

**Why:** Standing instruction from Adrian on 2026-10-11, relayed by the RightKit lead chat to every chat: "do not start suggested task shifts. If there's an issue, fix it in line. I'm not starting a new chat, a new work tree, or anything." I had created two chips that day (sidebar freeze on huge folders; flaky TXT tab-close journey) and Adrian twice asked "what's the task chip?".

**How to apply:** Never call `spawn_task` in this workspace. Treat side findings as part of the current work: fix them inline with their own commit, or state them plainly in chat. Related: [[rightkit-peer-and-codex-routing]].
