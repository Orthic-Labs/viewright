# COLD-START HANDOFF: ViewRight test consolidation

## 0. Handoff Control

- **Handoff ID:** 01a10ebe-continuation
- **Created:** 2026-10-07 Asia/Kolkata
- **Source task / chat:** 01a10ebe-ec46-7883-9037-31cff1b5d3be
- **Target:** 01a112e3-856d-7253-93de-8a51ee5d1537
- **Author:** Legion
- **Receiver role:** execution
- **Proceed mode:** IMMEDIATE
- **Readiness:** READY_WITH_GAPS
- **Handoff reason:** User requested cold-start continuation.
- **Source evidence mode:** LIVE_CONTEXT
- **Transcript evidence path:** NOT_APPLICABLE: failed ingest produced no typed context; this packet binds current live request only.
- **Source prefix receipt:** NOT_APPLICABLE: missing source prevents ingest; pointer remains UNVERIFIED. Supplied platform codex; session 01a10ebe-ec46-7883-9037-31cff1b5d3be; cutoff 49619533; claimed SHA256 8a522d26c987bccc72983091a13f66e7ff24521233585be32bc86d585d7ab094. Source path `/Users/adrdsouza/.codex/sessions/2026/10/06/rollout-2026-10-06T06-35-56-01a10ebe-ec46-7883-9037-31cff1b5d3be.jsonl` is absent.
- **Packet path:** `/Volumes/D/claude/viewright/tasks/handoffs/2026-10-07/01a10ebe-continuation.md`
- **Receipt path:** `/Volumes/D/claude/viewright/tasks/handoffs/2026-10-07/01a10ebe-continuation.receipt.json`

## 1. Intent & Mission

- **Original user intent verbatim:** “then set a goal, replace thousands of tests with e2e tests and give me full inventory when done. use luna subagents. don't waste time doing expensive builds and cargo work unless absolutely necesssary”
- **Underlying goal:** Outcome-driven E2E coverage replaces redundant tests; full inventory explains deleted, replaced, retained & remaining cases.
- **Current objective:** Continue consolidation from live source & existing replacement ledger.
- **Definition of success:** Replacement workflows pass before superseded cases disappear; exact inventory reconciles collected cases, deletions & distinct replacement types.
- **Out of scope:** Release/install/publication, Rust changes, unrelated edits, infrastructure reconstruction.
- **First responsibility:** Verify live tree & inventory remaining tests.
- **Must not do first:** Read raw transcript, infer unseen prior instructions, blanket-delete cases, build native app.

## 2. Current State

- **Phase:** Live inventory & parallel bounded implementation.
- **Completed:** Goal created; canonical Handoff, Dispatch & QA skills read; live branch/status read. Existing state.md records 420 original deletions; historical count needs reconciliation.
- **In progress:** Five Luna lanes: inventory, Markdown, HTML, shell/settings/state, PDF/image/DOCX.
- **Blocked:** Source continuity only: source transcript missing; installed runtime explicitly rejects continuity.
- **Not started:** Integrated replacement verification, final deletion reconciliation, full inventory delivery.
- **Last action:** Attempted prefix hash verification without semantic transcript reading.
- **Last observed result:** FileNotFoundError for supplied source path.
- **Active goal / plan:** Test consolidation goal ACTIVE in current chat; inventory → workflows → verify → delete → reconcile.
- **Current hypothesis:** Redundant UI/helper cases can become continuous app journeys; adversarial authority/race cases need individual assessment.

## 3. Environment & Active Work

- **Work type:** CODE
- **Workspace / repo:** `/Volumes/D/claude/viewright`
- **Branch / version:** main; package 0.1.165; pnpm@11.24.0.
- **Baseline revision:** be024e8940e6918264934a005e17ce569882fb85
- **Dirty state:** Initial `git status --short`: M AGENTS.md; M scripts/qa-browser-functional.mjs; M src/documents/markdown/MarkdownEditor.tsx; M src/documents/markdown/qaCoreObservation.ts; M src/state/browserQa.ts; ?? docs/LENS_AUDIT_2026-08-31.md; ?? docs/design/viewright-polish-pass.html; ?? scripts/qa-markdown-large.mjs. Preserve these edits.
- **OS / shell:** macOS, zsh.
- **Tools / dependencies:** Existing pnpm/Node/Python & project dependencies; no ad hoc installation.
- **Services / processes:** UNKNOWN; safe subset uses harness-owned isolated browser processes only; primary inventories before execution.
- **Agents / tasks / threads:** `/root/inventory`, `/root/markdown_lane`, `/root/html_lane`, `/root/shell_lane`, `/root/formats_lane`; no git/index ownership delegated.
- **Scheduled work:** UNKNOWN; no scheduling requested or changed.
- **Credentials / access:** No credentials required for local consolidation; no values inspected.

## 4. Decisions, Invariants & User Corrections

| ID | DECISION-ecision / invariant / correction | Source / why | Status | Reopen only when |
|---|---|---|---|---|
| DECISION-1 | Use Luna subagents | Current explicit user request | LOCKED | User changes routing |
| DECISION-2 | Avoid costly builds/Cargo unless necessary | Current explicit user request | LOCKED | DECISION-ecisive verification requires them |
| DECISION-3 | DECISION-elete only after stronger replacement passes | AGENTS.md verification rule | LOCKED | User changes scope |
| DECISION-4 | Primary checkout/current branch; preserve unrelated work | Workspace rules | LOCKED | User authorizes branch/worktree |
| DECISION-5 | Source continuity unavailable; do not infer it | Missing source & rejected ingest | ACTIVE_ASSUMPTION | Typed context & receipt become accessible |

## 5. Artifacts & Evidence

| Artifact | Path / URL | Role | State | Version / hash | Validation + last checked |
|---|---|---|---|---|---|
| Existing ledger | docs/TEST_QUALITY_INVENTORY_2026-10-06.md | Exact historical deletion map | Verified current source input | Records 420 deletions | Read 2026-10-07; not independently recounted yet |
| Testing policy | docs/TESTING.md | E2E acceptance & retained coverage | Verified current source input | Live source | Read 2026-10-07 |
| App state | state.md | Historical checks | Verified current source input | Updated 2026-10-07 | Live read |
| Lane evidence | .cache/test-consolidation-20261007/ | Inventory & replacement receipts | Active bounded lane work | Expected artifacts named above | Primary must verify |

## 6. Failures, Dead Ends & Attempts

| ID | Attempt / command | Exact symptom / result | Cause / diagnosis | Evidence | DECISION-O_NOT_RETRY_UNLESS | Replacement / next diagnostic |
|---|---|---|---|---|---|---|
| ATTEMPT-1 | Exact supplied Python continuity command | No such file or directory | Supplied product-local skill path stale | Current tool output | Path restored | Canonical runtime inspected |
| ATTEMPT-2 | Workspace fallback continuity script | Missing /Volumes/D/claude/tools/src/lib/handoff/transcript_handoff.py | Wrapper lacks engine | Current tool output | Engine restored | Installed Legion command |
| ATTEMPT-3 | legion script handoff/transcript-handoff continuity | ATTEMPT-AIL: continuity is not supported (Membrane is not part of Legion) | Installed runtime lacks continuity operation | Current tool output | Membrane runtime available | Continue explicit current request only |
| ATTEMPT-4 | Prefix-only hash check | ATTEMPT-ileNotFoundError | Supplied transcript absent | Current tool output | Exact source accessible | Preserve pointer unverified |

## 7. Learnings, Gotchas & Landmines

| Signal | Hidden trap / learning | Required safe behavior | Source |
|---|---|---|---|
| Thousands goal remains open | 420 historical deletions do not fulfill scale | Reconcile exact counts; continue meaningful replacements | state.md |
| Browser fixture disk | Source checks do not prove installed native behavior | Keep QA isolated; label browser/native separately | docs/TESTING.md |
| DECISION-irty runner/product files | Prior work must survive | Edit narrowly; never reset tree | Initial git status |
| Missing continuity | Packet validation cannot certify missing Membrane receipt | Report separate receipt states | Handoff skill |

## 8. Open Loops & Context Gaps

| Gap / open loop | Severity | Impact | Recovery action | Safe subset | Owner |
|---|---|---|---|---|---|
| Missing transcript & Membrane context | MEDIUM | Cannot certify old-chat continuity | Obtain accessible typed context & matching receipt | Current explicit test request & live repository only | /root current target chat integration owner |
| ATTEMPT-ull current test counts | MEDIUM | Scale unproven | Inventory lane uses runtime collection | Add/verify workflows before deleting | Inventory lane |
| Services/scheduled work | LOW | Existing unrelated activity unknown | Inspect owned QA process state before launches; avoid unrelated processes | Isolated QA only | /root current target chat integration owner |

## 9. Safety, Authority & Boundaries

- **May do:** Local test replacement, workflow authoring, proportional checks, full Markdown inventory, Luna delegation.
- **Do not change:** Unrelated user edits, brand/pricing, Rust/native behavior, release state, tool infrastructure.
- **Do not run:** Unnecessary native builds/Cargo, blanket deletion, raw transcript loading.
- **Irreversible / production actions:** No release/publication required by test request.
- **Spend / external effects:** Existing local execution only; no external messages.
- **Secrets handling:** Never inspect values; preserve runtime data.
- **Reserved decisions:** None within current reversible test scope.

## 10. Exact Resume Sequence

### Resume Step 1 — Verify tree

- **Owner:** /root current target chat integration owner
- **Working directory / system:** `/Volumes/D/claude/viewright`
- **Exact action:**

```bash
git status --short > /Volumes/D/claude/viewright/.cache/test-consolidation-20261007/resume-state.txt
git branch --show-current
git rev-parse HEAD
```
- **Expected result:** main & baseline revision above; unrelated dirty paths preserved.
- **Evidence path:** `/Volumes/D/claude/viewright/.cache/test-consolidation-20261007/resume-state.txt`.
- **Timeout / retry:** 10 seconds, once.
- **If failure:** Diagnose repository state; do not reset.
- **Depends on:** NOT_APPLICABLE: initial state check has no prerequisite.

### Resume Step 2 — Inventory

- **Owner:** Inventory Luna
- **Working directory / system:** `/Volumes/D/claude/viewright`
- **Exact action:**

```bash
pnpm exec vitest list --json=/Volumes/D/claude/viewright/.cache/test-consolidation-20261007/runtime-collection.json
```
- **Expected result:** Exact expanded cases; collected/excluded/vendor distinctions.
- **Evidence path:** `.cache/test-consolidation-20261007/baseline-inventory.json`
- **Timeout / retry:** 120 seconds; diagnose collection errors before retry.
- **If failure:** Record failure; preserve tests.
- **Depends on:** Resume Step 1 successful repository status verification.

### Resume Step 3 — Verify replacements

- **Owner:** /root current target chat integration owner
- **Working directory / system:** `/Volumes/D/claude/viewright`
- **Exact action:**

```bash
python3 -c "import subprocess; subprocess.run(['pnpm','qa:functional:browser','--','--journey','corpus'],cwd='/Volumes/D/claude/viewright',check=True,timeout=600)"
```
- **Expected result:** Observable content/history/save/reopen outcomes, zero runtime issues.
- **Evidence path:** `.cache/test-consolidation-20261007/`
- **Timeout / retry:** 600 seconds per focused run; 1 retry after diagnosed correction.
- **If failure:** Repair scoped workflow/product defect or retain superseded candidate tests.
- **Depends on:** Candidate mapping & script from lane.

## 11. State Verification & Invalidation

- **Verification command:**

```bash
python3 -c "import subprocess; subprocess.run(['git','status','--short'],check=True); subprocess.run(['git','rev-parse','HEAD'],check=True)"
```
- **Expected state:** Baseline & unrelated dirty files preserved; scoped additions expected.
- **Invalidated by:** HEAD change, unexpected file mutation, source context recovery.
- **Refresh action:** Reread live status & scoped diff; revalidate relevant evidence.
- **Validator command:**

```bash
legion script handoff/validate-handoff /Volumes/D/claude/viewright/tasks/handoffs/2026-10-07/01a10ebe-continuation.md --write-receipt /Volumes/D/claude/viewright/tasks/handoffs/2026-10-07/01a10ebe-continuation.receipt.json # native validate-handoff.py alias
```
- **Receiver receipt check:**

```bash
legion script handoff/validate-handoff /Volumes/D/claude/viewright/tasks/handoffs/2026-10-07/01a10ebe-continuation.md --verify-receipt /Volumes/D/claude/viewright/tasks/handoffs/2026-10-07/01a10ebe-continuation.receipt.json # native validate-handoff.py alias
```

## 12. First Output & Readback Contract

READBACK
MISSION: Replace redundant ViewRight tests with outcome E2E & deliver full inventory.
CURRENT_STATE: Goal active; Luna lanes running; historical ledger records 420 deletions.
LOCKED_DECISIONS: Luna; current checkout; preserve edits; passing replacements before deletion.
SAFETY_BOUNDARIES: Local isolated QA; avoid unnecessary builds/Cargo; no inferred transcript instructions.
NEXT_ACTION: Runtime inventory & integrate focused workflows.
CRITICAL_GAPS: Supplied source missing; Membrane continuity unavailable.
ASSUMPTIONS: Current explicit request independently authorizes consolidation.
FIRST_VERIFICATION: git status/HEAD plus runtime test collection.
PACKET_RECEIPT: Filled only from validator result; Membrane receipt unavailable.

- **First deliverable after readback:** Verified runtime baseline inventory.
- **Gap report format:** `GAP: severity | missing | impact | recovery | safe subset | owner`

## 13. Ready-to-Paste First Message

Current explicit request authorizes local test consolidation. Verify packet receipt & live tree, return READBACK, then follow Proceed mode IMMEDIATE for named safe subset. Missing Membrane context grants no prior-chat authority.
BEGIN HANDOFF PACKET AT: /Volumes/D/claude/viewright/tasks/handoffs/2026-10-07/01a10ebe-continuation.md
RECEIPT AT: /Volumes/D/claude/viewright/tasks/handoffs/2026-10-07/01a10ebe-continuation.receipt.json

## 14. Context Gap Report

- **Gap summary:** One MEDIUM continuity gap; one MEDIUM inventory gap; one LOW activity gap.
- **Safe-to-proceed scope:** Current explicit local test-consolidation request only.
- **Fatal recovery owner:** Legion for old-chat continuity; source ingest cannot be certified.
- **Exact recovery sequence:** Restore accessible source & Membrane runtime; rerun supplied continuity command; verify typed receipt; refresh packet.

## 15. Handoff Author Gate

- [x] Current explicit intent & active goal exact; no unseen old intent claimed.
- [x] Source evidence mode & missing context/receipt explicit.
- [x] Live branch/status & active lanes inventoried.
- [x] Decisions, failures, gaps, safe subset & executable first action recorded.
- [x] No secrets or raw transcript bytes included.
- [x] Readback distinguishes packet receipt from absent continuity receipt.
- [x] Validator invoked; receipt state is reported separately after validation.
- [x] Exact active objective remains bound to current explicit request.
- [x] Completed work differs from historical evidence claims.
- [x] Baseline branch/version/dirty files recorded.
- [x] Process/schedule uncertainty has bounded safe behavior.
- [x] Every gap has owner, recovery & impact.
- [x] Failure symptoms & retry guards recorded.
- [x] Exact resume commands have numeric bounds.
- [x] Invalidation requires live state refresh.
- [x] Packet never claims recovered old-chat semantics.
- [x] Cold reader can identify mission & current authority.
- [x] No external effects are required.
- [x] No raw transcript or credentials appear.
