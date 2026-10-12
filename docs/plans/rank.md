> Historical (2026-07-05). Current state: docs/FEATURES.md.

# Model Ranking — ViewRight six-model architecture review (2026-07-04)

Six models reviewed the same codebase (`D:\Downloads\view.md`). Every load-bearing claim was then
**independently verified against the code** (main session + two verification agents, 2026-07-04).
This ranking scores what each model actually demonstrated — not reputation. Scores are 1–10.

## Verdict table

| Rank | Model | Accuracy | Depth / novelty | Evidence discipline | Honesty / calibration | Actionability | Overall |
|---|---|---|---|---|---|---|---|
| 1 | **MiniMax** | 9 | 8 | 10 | 10 | 8 | **9.0** |
| 2 | **Kimi** | 7.5 | 9 | 9 | 6 | 8 | **8.0** |
| 3 | **Mimo** | 7 | 9 | 8 | 7 | 9 | **7.9** |
| 4 | **Qwen** | 8 | 7 | 8 | 8 | 7 | **7.6** |
| 5 | **DeepSeek** | 7 | 6 | 5 | 7 | 7 | **6.4** |
| 6 | **GLM** | 5 | 6 | 6 | 5 | 6 | **5.6** |

## Per-model evidence

### 1. MiniMax — the only one that ran the real audit process
- **Actually executed the audit skill's deterministic pipeline** (collect-facts.mjs, 12/12 scanners) instead of narrating impressions; adjudicated all 3 scanner false positives correctly (semgrep ×2, knip ×1) with root-cause reasons.
- Declared its own blind spots up front (runtime/visual pass didn't run, semgrep timeouts on the biggest files) and refused to issue clean-bill language for them — textbook honesty gates.
- Subtle true findings nobody else got: watcher code-vs-doc-comment mismatch (**confirmed** — code watches files, comment claims parent dirs), macOS case-insensitive `revoke_path` gap, sessionId `U+2028`/`</script>` escaping gap (**confirmed as latent, correctly rated LOW**), Tauri capability strict-mode question raised as *verify-this*, not asserted as a bug.
- Good minimize discipline: argued *against* decomposing `tauriBridge.ts` and *against* a DRY-ing HOC — correct false-positive restraint.
- Only soft miss: guessed the happy-dom/jsdom split backwards (hedged, said "quick check would confirm").

### 2. Kimi — found the single most important bug
- **`grant_existing_file_path` renderer-mintable grants** (P0.1) — confirmed real, registered command + JS wrapper + violates the documented file-authority invariant. The highest-value finding in all six reviews; no one else caught it.
- Watcher-emits-after-revoke: confirmed. Session-restore one-shot-token mechanic: right mechanism, **wrong consequence** ("unrestorable" — a relaunch re-mints from the stored path and recovers).
- Weakness is severity calibration: P0 list inflated with doc-derived process items (macOS dogfood, live-commerce smoke, updater-worker migration) that are real launch gates but not code discoveries, presented at the same tier as its genuine security find.

### 3. Mimo — highest live-bug density, moderate precision
- Confirmed real: checkout worker **seats:2 + dead founder pricing** on the deployed legacy endpoint (verify-before-propagate class catch), **device-ID activation race** (fully confirmed — the Activate button never awaits the keyring reconcile; genuine seat-burn), shell-wide permissive CSP, error-envelope migration stalled at 1 command, `toggle_pin`/`record_recent` discarding the format param, legacy `vrTelemetry`/`rrTelemetry` aliases, R2 publish skipping Windows Authenticode verification.
- Also implicitly corrected GLM: image undo *does* exist (Mimo critiqued its implementation; GLM claimed it was absent).
- **Two refuted claims**: "DOCX print is wired but disconnected" (Ctrl+P explicitly routes docx through the editor bridge, `useGlobalShortcuts.ts:259`) and "happy-dom unused" (three test files pin it via `@vitest-environment`). High recall, imperfect verification before asserting.

### 4. Qwen — best structural/design review, fewest wild claims
- Confirmed real: error-envelope stall, settings localStorage-only durability gap, watcher thread-churn observation, stale `bridge.ts` doc reference (since resolved — file renamed to `src/state/tauriBridge.ts` and all doc references updated), image base64-inline IPC cost, migration integrity-check gap.
- The `DocumentAdapter` interface proposal is the best *design* recommendation in the whole file — it addresses the real six-editors-six-contracts sprawl.
- Its HTML sub-page revocation claim had the **mechanism wrong** (sub-pages ARE revoked on tab close) but pointed at a real adjacent leak (MDX import grants never revoked) — half-credit.
- Fewer critical catches than Kimi/Mimo; more "maintainability debt" altitude.

### 5. DeepSeek — product strategist, thin code evidence
- Useful at the product layer: PDF annotation/form-fill as the paid wedge, DOCX fidelity corpus recommendation (adopted into the dispatch as V-J), per-subsystem test-coverage skew table, auto-save as the top UX gap.
- `document.location` sandbox navigation: real code gap (no guard exists) but the stated impact ("redirect to file://") is not reachable from an opaque-origin sandboxed frame — overstated severity.
- Very few file:line anchors; most claims argued from docs and feature matrices rather than read code.

### 6. GLM — breadth with the worst error rate
- **Refuted**: "image editing has no undo/redo" (undo stack exists, `ImageViewer.tsx:62`). **Inflated**: `pro_entitlement()` dead code rated 🔴 Critical/Security (it is documented, intentional scaffolding); "qwik/ missing" framed as a critical infra failure when the docs (stale, but readable) say the site lives on Hetzner.
- Real contributions: `public/` missing (led to the confirmed fonts-completely-absent finding), no-CI, EIGENPAL doc referencing deleted workflows, migration-backup and diagnostics-export suggestions, GitHub API rate-limit note.
- Pattern: reports raw observations without asking "is this intentional?" — the calibration step MiniMax did best.

## Routing implications (what to use each model for)

| Model | Best seat |
|---|---|
| MiniMax | Audit orchestration / scanner-adjudication / honesty-gated reports |
| Kimi | Adversarial security review (trust boundaries, IPC surfaces) — verify its severities |
| Mimo | High-recall bug sweep (business-constant drift, races, config truth) — verify before asserting |
| Qwen | Architecture/design-debt review, refactor proposals |
| DeepSeek | Product/roadmap gap analysis, test-strategy shape — not file-level claims |
| GLM | Broad first-pass inventory only, always behind a verification pass |
