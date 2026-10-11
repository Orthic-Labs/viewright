---
name: check-sibling-apps-before-saying-rightkit-cant
description: "Before relaying \"RightKit has no way to do X\", grep sibling app repos (Pulse first) for a working use; READMEs and the RightKit lead can be wrong."
metadata:
  node_type: memory
  type: feedback
  originSessionId: 8c70d89d-8345-4977-8586-5e511893f726
  modified: 2026-10-10T20:55:24.353Z
---

Before telling Adrian that RightKit lacks a capability, check how sibling apps under `/Volumes/D/claude/` already do it (Pulse is the most advanced adopter), not just the RightKit README or the RightKit lead chat's answer.

**Why:** On 2026-10-11 I relayed Right's answer that no RightKit harness could drive a Tauri app on Windows. Adrian corrected it: Pulse's `hub/qa-e2e/tests/ui.rs` runs `rightkit-qa` + `rightkit-control` (embedded control server under a debug-only `qa-native` feature) on Windows via `scripts/gate.sh`. Right had answered from the README without checking. Only the installed-package lane was actually missing.

**How to apply:** For any "is there an owner / harness / pattern for X" question, grep `pulse/`, then other app repos, for the crate or package name before reporting a gap. State separately what I verified in code versus what a peer chat asserted. Related: [[verify-by-reading-not-grepping]], [[rightkit-peer-and-codex-routing]].
