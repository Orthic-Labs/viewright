> Historical (2026-07-04). Current state: docs/FEATURES.md.

# DISPATCH — the ONE live work order (2026-07-04)

> **STATUS: COMPLETE (2026-07-04).** All 11 lanes implemented by sonnet worktree agents, merged `--no-ff` into `integration/dispatch`, then merged into `main` at `ca171df0`. Full `pnpm verify` is green on the integrated tree (tsc · biome · 532 vitest cases · regression guards · fonts · docx-fidelity · vite build · cargo fmt/check/clippy · 74 Rust tests · `pnpm audit --prod` clean). Lane commits: V-A `63787a31`, V-B `6b17e31f`, V-C `4ee61f56`, V-D `ad0faf96`, V-E `e6fade95`, V-F `f0e1036c`, V-G `da59dbd6`, V-H (in V-F wave), V-I `5c720ab5`, V-J `a1e39212`, V-K `83289aaa`; guard reconciliation `b7b797f4`. A follow-up commit (`b7b797f4`) locked the regression guards to the extended `verify:js` gate (V-B's `verify:fonts` + V-J's `verify:docx-fidelity`) and the new `scripts/*.test.mjs` collection — both were legitimate gate extensions the lane agents left un-pinned. Merge is LOCAL (main is ahead of `origin/main`; not pushed). Everything below is the historical work order.

**This is the only document to dispatch agents from.** It was distilled from a six-model external review (GLM, DeepSeek, MiniMax, Mimo, Kimi, Qwen — `D:\Downloads\view.md`) whose claims were **independently verified against the code on 2026-07-04**; refuted claims (GLM's "no image undo", Mimo's "DOCX print disconnected", Mimo's "happy-dom unused", Qwen's "HTML sub-page grants not revoked") were dropped. Every CONTEXT anchor below was read in this repo at `main` (`a0dc09e9`-era tip). When a lane merges, the validator marks it DONE here in the same turn.

**How to use:** copy ONE fenced block below — it is the agent's ENTIRE job (worktree, spec, tests, constraints, gates, report format). Paste it verbatim to one agent. The agent pushes its branch and reports; Adrian brings the report back; the main Claude session reviews, re-gates in a clean worktree, merges `--no-ff`, deletes the branch, updates this doc.

## Dispatch map

```mermaid
graph LR
  subgraph parallel now
    VA[V-A license client hardening]
    VB[V-B offline fonts]
    VC[V-C IPC grant surface]
    VF[V-F CI restore]
    VG[V-G watcher + unwrap hygiene]
    VH[V-H legacy checkout worker]
    VJ[V-J DOCX fidelity corpus]
    VK[V-K Sidebar decomposition]
  end
  VC --> VD[V-D MDX grant leak]
  VC --> VE[V-E error envelope migration]
  VI[V-I settings durability] --> done
  VA --> done((all merged))
```

## Dispatch table — what runs when

| # | Lane | Mode | Blocked on | Files it owns |
|---|---|---|---|---|
| 1 | V-A license/updater client hardening | **PARALLEL — dispatch now** | nothing | `src/state/updateLicense.ts`, `src/settings/sections/UpdatesSection.tsx` |
| 2 | V-B offline brand + reader fonts | **PARALLEL — dispatch now** | nothing | `public/fonts/`, `src/styles/index.css`, `index.html`, `scripts/` guard |
| 3 | V-C IPC grant-surface hardening | **PARALLEL — dispatch now** | nothing | `src-tauri/src/commands/dialogs.rs`, `lib.rs`, `capabilities/default.json`, `src/state/tauriBridge.ts`, callers |
| 4 | V-D MDX grant-leak revocation | SEQUENTIAL | V-C merged | `src/documents/mdx/*`, `src/app/useDocuments.ts` |
| 5 | V-E error envelope migration | SEQUENTIAL | V-C merged | `src-tauri/src/error.rs`, `src-tauri/src/commands/*`, `src/state/tauriBridge.ts` |
| 6 | V-F minimal CI restore + doc sync | **PARALLEL — dispatch now** | nothing | `.github/workflows/`, `docs/EIGENPAL_UPGRADE.md` |
| 7 | V-G watcher + production-unwrap hygiene | **PARALLEL — dispatch now** | nothing | `src-tauri/src/watcher.rs`, `traffic_lights.rs`, `binary_stream.rs` |
| 8 | V-H legacy checkout worker truth-fix | **RETIRED — superseded** (issue #67: the worker is now a 303 redirect to `store.viewright.cc/checkout`; the stale pricing values no longer apply) | nothing | `functions/api/checkout/intent.ts` |
| 9 | V-I settings durability mirror | **PARALLEL — dispatch now** | nothing | `src-tauri/src/persistence.rs`, `commands/`, `src/settings/settings.tsx` |
| 10 | V-J DOCX fidelity corpus + round-trip gate | **PARALLEL — dispatch now** | nothing | `dogfood-fixtures/docx/`, `scripts/`, tests only |
| 11 | V-K Sidebar decomposition (execute existing plan) | **PARALLEL — dispatch now** | nothing | `src/app/Sidebar.tsx` + new `src/app/sidebar/*` |

Lanes never share files across parallel slots. V-D and V-E both re-touch the command/bridge surface V-C reshapes — never dispatch them before V-C is ON MAIN.

**OPEN — deliberately NOT dispatched (Adrian or investigation gates):**
- **DOCX blank-render root cause** (real-wechat P0, `state.md` 2026-06-12) — needs an investigation session against the vendored EigenPal paint path, not a spec lane. V-J builds the corpus+gate that proves any fix.
- **CSP tightening** (app shell ships `script-src 'unsafe-eval' http: https:`) — needs a design pass (which surfaces actually need eval/remote script) before it is dispatchable; breaking the DOCX editor or interactive HTML is worse than the current posture. Route through `/architect`.
- **macOS installed-app dogfood + live-commerce smoke** — Adrian's hands + production, per GO-TO-MARKET launch gates.
- **Legacy `functions/` decommission decision** (V-H fixes the wrong VALUES now; removing the worker entirely is a product/traffic decision).
- **qwik/ site source location** — `CLAUDE.md`/docs say the production site lives under `qwik/`; the directory does not exist in this repo (source of truth is `~/sites/viewright/qwik` on Hetzner). One-line doc fix, folded into V-F's doc-sync step.

---

## 1. Lane V-A — license/updater client hardening  `[frontend · PARALLEL, dispatch now]`

```
WORKTREE: cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-license-hardening -b fix/license-client-hardening origin/main && cd ../vr-license-hardening

TASK: (1) close the confirmed device-id race that can burn a license seat on first launch; (2) give update checks a cached last-known-good state + backoff so offline users don't see a bare "failed".

CONTEXT (verified anchors):
- src/state/updateLicense.ts:64-80 — deviceId() is SYNC: empty cache + empty localStorage → mints a fresh crypto.randomUUID() immediately, no keyring.
- src/state/updateLicense.ts:85-107 — ensureDeviceId() is the ONLY keyring reconcile (async, real IPC round-trip via secure_device_id_get in src-tauri/src/commands/license.rs:144).
- src/state/updateLicense.ts:143 — createLicenseClient is wired with the SYNC deviceId. src/settings/sections/UpdatesSection.tsx:27-59 — ensureDeviceId runs fire-and-forget on mount; the Activate button never waits on it. A user who pastes a key fast activates against a throwaway UUID → seat burned.
- src/state/updateLicense.ts:254-294 — checkForUpdate() re-fetches every call, no result cache, no backoff; both the Tauri updater and the GitHub fallback failing → state "failed" with no "you are on X, last checked Y".

SPEC (do exactly this):
  1. Make activation await the keyring reconcile: add an internal `deviceIdReady: Promise<string>` (kick off ensureDeviceId() once at module init or first use); the activate path (the licenseClient call site or a thin wrapper the Settings UI uses) awaits deviceIdReady before invoking the client. Do NOT make deviceId() itself async (too many sync call sites) — gate the ACTIVATION flow only.
  2. UpdatesSection.tsx: disable the Activate button (spinner/`licenseBusy`-style) until deviceIdReady resolves OR 3s timeout (keyring unavailable in browser/QA builds must not brick the button — on timeout proceed with the local id, current behavior).
  3. Cache the last successful update-check result ({version, checkedAt, state}) in localStorage key `vr.updateCheck.v1`. On check failure, if a cached result exists, surface state "current" with a "last checked <relative time>" message instead of "failed" (keep "failed" only when there has never been a successful check).
  4. Debounce/backoff: a manual re-check within 30s of the last completed check returns the cached result without a network call.
  5. GitHub fallback: no token wiring (client ships to users — never embed GH_TOKEN); instead treat a 403 rate-limit response as "unknown", not "failed", and fall back to the cached result.

TESTS: activation waits for keyring reconcile (mock getSecureValue with a delayed promise; assert the activate call sees the keyring id, not a fresh UUID); timeout path proceeds with local id; update-check failure with cache → "current"+timestamp; within-30s re-check does not re-fetch; existing updateLicense tests stay green.

CONSTRAINTS:
- pnpm@11.9.0 ONLY. UTF-8. Modules <400 lines. ADD, never remove behavior. Do not touch src-tauri/ beyond reading. No sub-agents.
- Never log or persist the license key beyond the existing sdkStorage paths.

DoD GATE (run and paste REAL output): pnpm verify

COMMIT MESSAGE: fix(license): await keyring device-id before activation + cached last-known-good update checks (V-A)

WHEN DONE: commit, `git push -u origin fix/license-client-hardening`, VERIFY with `git ls-remote origin fix/license-client-hardening`, report: branch, hash, ls-remote line, gate tail, files touched, deviations. Do NOT merge to main.
```

---

## 2. Lane V-B — offline fonts: the repo ships ZERO font files  `[frontend/assets · PARALLEL, dispatch now]`

```
WORKTREE: cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-fonts -b fix/offline-fonts origin/main && cd ../vr-fonts

TASK: the app references self-hosted fonts that do not exist anywhere in the repo — public/ was deleted in a cleanup and no .woff2 is tracked (verified: `git ls-files | grep -i woff` is empty, `ls public` is ENOENT). Every @font-face 404s and the whole app silently runs on system-font fallbacks, including the brand fonts. Restore a complete offline font kit and add a guard so this can never silently regress again.

CONTEXT (verified anchors):
- index.html:8 — `<link rel="preload" href="/fonts/SplineSansMono-Variable.woff2" ...>` (404 today).
- src/styles/index.css:26+ — @font-face for Inter, Source Serif 4 (+italic), Newsreader (+italic), Geist, and the brand set, all `url("/fonts/<name>.woff2")`.
- Brand lock (CLAUDE.md): Sentient (display) / Switzer (body) / Spline Sans Mono (mono). User-selectable reader fonts per src/settings/fonts.ts (read it for the full required list).
- Vite build already warns: "…woff2 didn't resolve at build time" ×10 — that warning list IS the needed-file inventory.

SPEC (do exactly this):
  1. Enumerate every url("/fonts/…") in src/styles/index.css + index.html — that exact filename set is the deliverable.
  2. Recreate public/fonts/ with each file. Sources: Fontshare official download kits for Sentient/Switzer (ITF Free Font License permits self-hosting — record the license file alongside as public/fonts/LICENSE-fontshare.txt); Google Fonts / official repos for Inter, Newsreader, Source Serif 4, Spline Sans Mono; Vercel's repo for Geist. Variable-weight woff2 only, exact filenames the CSS expects.
  3. If any download is blocked in your environment, STOP that file and report it as a deviation with the URL — never substitute a different cut or rename in CSS to dodge the miss.
  4. Add scripts/check-fonts.mjs: parses the url("/fonts/…") references from src/styles/index.css + index.html and fails if any referenced file is missing from public/fonts/ (or vice versa lists orphans). Wire it into the pnpm verify chain the same way existing guard scripts are wired (see package.json verify:* pattern) as verify:fonts.
  5. Confirm the Vite build resolves them: pnpm build output must NOT contain "didn't resolve at build time" for fonts — paste that absence proof.

TESTS: scripts/check-fonts.mjs failing case (temporarily remove a file locally to prove it fails, restore, show pass); pnpm verify green including the new gate.

CONSTRAINTS:
- pnpm@11.9.0 ONLY. UTF-8. Fonts are BINARY assets — commit them as-is, never "optimize" or subset without instruction. Do not change font-family names or the CSS structure. No sub-agents.

DoD GATE (run and paste REAL output): pnpm verify AND the pnpm build tail proving zero unresolved /fonts/ warnings.

COMMIT MESSAGE: fix(assets): restore self-hosted offline font kit + verify:fonts guard (V-B)

WHEN DONE: commit, `git push -u origin fix/offline-fonts`, VERIFY with `git ls-remote origin fix/offline-fonts`, report: branch, hash, ls-remote line, gate tails, per-font source URL + license table, deviations. Do NOT merge to main.
```

---

## 3. Lane V-C — IPC grant-surface hardening  `[rust + frontend · PARALLEL, dispatch now]`

```
WORKTREE: cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-grant-surface -b fix/ipc-grant-surface origin/main && cd ../vr-grant-surface

TASK: the renderer can mint arbitrary file grants — `grant_existing_file_path` is a registered #[tauri::command] the JS side calls with any string path. That contradicts the documented invariant ("the renderer receives opaque broker grants, not arbitrary authority" — docs/ARCHITECTURE.md file-authority section) and makes an XSS in the privileged shell a full local-file-read. Replace the generic command with purpose-scoped commands, and make the Tauri capability boundary explicit.

CONTEXT (verified anchors):
- src-tauri/src/commands/dialogs.rs:106-111 — the generic command; registered at src-tauri/src/lib.rs:175.
- src/state/tauriBridge.ts:398-402 — grantExistingFilePath() wrapper.
- Legit callers (the complete set — verified by grep): src/app/App.tsx:389 (open a local file referenced by a markdown/html link), App.tsx:796 (reveal/open path), src/app/useDocuments.ts:518 + 594 (re-grant the target after save-as / duplicate so the new path is readable).
- src-tauri/capabilities/default.json — lists core/window/updater/http permissions; custom app commands are not enumerated (Tauri 2 default allows an app's own commands unless a capability restricts them).

SPEC (do exactly this):
  1. New purpose-scoped Rust commands in dialogs.rs (or a new commands/grants.rs if dialogs.rs would exceed 400 lines):
     - open_linked_document(app, broker, from: String, target: String) -> Result<Option<String>, String> — requires `from` to ALREADY be granted (broker.is_granted_normalized), resolves `target` (absolute, or relative to from's parent), rejects directory traversal outside… no wall needed beyond existing broker normalization, grants the resolved file, returns the granted display path. This covers the App.tsx:389/796 "open a link from an open doc" flow: the grant is now anchored to an existing user grant, not renderer say-so.
     - regrant_saved_target(broker, path: String) -> Result<Option<String>, String> — grants ONLY when the exact path was just written by write_document (track the last N=8 write targets in a small ring inside the broker or a new state; write_document/write_document_base64 push into it). Covers useDocuments.ts:518/594 post-save re-grant without generic authority.
  2. Delete the generic grant_existing_file_path command + its lib.rs registration + the tauriBridge.ts wrapper; migrate the four call sites to the two scoped commands. Update App.test.tsx mocks accordingly (never delete assertions — retarget them).
  3. Docs: update the file-authority paragraph in docs/ARCHITECTURE.md to name the two scoped commands and state the restored invariant.
  4. Capabilities: add an explicit permission entry set for the app's custom commands in src-tauri/capabilities/default.json IF Tauri 2.x supports enumerating app commands there (check the tauri docs for `app:allow-*` / permissions for app commands at the pinned tauri version in Cargo.toml). If the pinned Tauri version has no mechanism for app-command capabilities, write that finding into docs/ARCHITECTURE.md ("boundary is generate_handler! registration; capability enumeration unsupported at v2.x.y") instead of cargo-culting config that does nothing. Report which branch you took.

TESTS: Rust — open_linked_document rejects when `from` is not granted; grants when it is; regrant_saved_target refuses a path never written; accepts the just-written path exactly once-per-write is NOT required (idempotent re-grant of a tracked target is fine — assert the ring evicts). TS — the four migrated call sites keep their existing behavioral tests green.

CONSTRAINTS:
- Do NOT touch vendor/docx-editor. Modules <400 lines. UTF-8. ADD/replace exactly as SPEC'd — no other command surface changes. Functionality preservation: every flow that worked (open link, save-as, duplicate, reveal) must still work. No sub-agents.

DoD GATE (run and paste REAL output): pnpm verify

COMMIT MESSAGE: fix(security): replace renderer-mintable file grants with purpose-scoped commands + explicit capability doc (V-C)

WHEN DONE: commit, `git push -u origin fix/ipc-grant-surface`, VERIFY with `git ls-remote origin fix/ipc-grant-surface`, report: branch, hash, ls-remote line, gate tail, which step-4 branch applied, files touched, deviations. Do NOT merge to main.
```

---

## 4. Lane V-D — MDX import grants leak until app exit  `[frontend + rust · SEQUENTIAL — only after V-C is ON MAIN]`

```
WORKTREE (only after V-C merged): cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-mdx-grants -b fix/mdx-grant-revocation origin/main && cd ../vr-mdx-grants

TASK: HTML sub-page grants are correctly revoked on tab close (useDocuments.ts:333-343), but MDX component-import grants are NOT — grantRelativeFile() calls from the MDX resolver are untracked and persist in the broker's allowed set until app exit. Track and revoke them with the owning tab.

CONTEXT (verified anchors):
- src/documents/mdx/mdxResolver.ts:98 and src/documents/mdx/MdxPreviewFrame.tsx:334 — grantRelativeFile() call sites that nothing revokes.
- src/app/useDocuments.ts:333-343 — the existing revocation pattern: htmlPagesRef.current[path] iterated, revokePath(sub) for every sub-entry except the entry path. Mirror this shape.
- src-tauri/src/commands/html_assets.rs:128-146 — grant_relative_file → broker.grant_normalized into the shared allowed set.
- src-tauri/src/path_broker.rs:184-203 — revoke_path removes allowed entries + stream tokens.

SPEC (do exactly this):
  1. Track every granted MDX import path per owning document: extend the existing per-tab sub-resource bookkeeping (either reuse htmlPagesRef by generalizing its name/type, or add an mdxGrantsRef with the same Map<entryPath, Set<subPath>> shape — pick whichever keeps useDocuments.ts under its current LOC + lint clean; state which you chose).
  2. mdxResolver/MdxPreviewFrame: report each successful grantRelativeFile() target up to the owner so it lands in that tracking map (follow how HTML sub-pages report theirs — trace the htmlPagesRef write path first and mirror it).
  3. On tab close (the useDocuments.ts:333-343 block), revoke tracked MDX grants exactly like HTML sub-pages. On MDX re-render/HMR-style re-resolve within a session, do not double-add (Set semantics).
  4. Rust: no changes expected; if V-C renamed the relative-grant surface, adapt to it.

TESTS: open-MDX-with-import → close tab → assert revokePath called for the imported component path (extend the existing useDocuments close-tab test pattern); HTML sub-page revocation tests stay green.

CONSTRAINTS:
- pnpm@11.9.0 ONLY. Modules <400 lines. UTF-8. ADD, never remove behavior. Do not touch vendor/. No sub-agents.

DoD GATE (run and paste REAL output): pnpm verify

COMMIT MESSAGE: fix(security): revoke MDX import grants on tab close — no grants outlive their document (V-D)

WHEN DONE: commit, `git push -u origin fix/mdx-grant-revocation`, VERIFY with `git ls-remote origin fix/mdx-grant-revocation`, report: branch, hash, ls-remote line, gate tail, tracking-structure choice, files touched, deviations. Do NOT merge to main.
```

---

## 5. Lane V-E — error envelope migration: 1 of ~39 commands done  `[rust + frontend · SEQUENTIAL — only after V-C is ON MAIN]`

```
WORKTREE (only after V-C merged): cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-error-envelope -b feat/error-envelope-migration origin/main && cd ../vr-error-envelope

TASK: ViewRightError (typed codes: BrokerDenied, FileNotFound, DocumentTooLarge, …) exists in src-tauri/src/error.rs but only read_document returns it — every other command returns Result<_, String>, so the frontend cannot distinguish "file not found" from "permission denied" from "disk full" on writes, watch, library, clipboard, or license paths. Finish the migration.

CONTEXT (verified anchors):
- src-tauri/src/error.rs — the envelope (7 uses); src-tauri/src/commands/document_io.rs — the only adopter (5 uses).
- src-tauri/src/lib.rs:170-209 — the full generate_handler! command roster (~39 commands; V-C may have added two — migrate those too).
- src/state/tauriBridge.ts — the string-error assumptions live here; invoke() rejections currently surface raw strings to callers/toasts.

SPEC (do exactly this):
  1. Migrate every #[tauri::command] to Result<T, ViewRightError>. Mechanical order: write paths (write_document, write_document_base64) → watcher (watch_file, watch_files) → library/persistence commands → dialogs/grants → clipboard → license → the rest. Preserve every existing error MESSAGE as the envelope's message field — the user-visible strings must not regress.
  2. Extend ViewRightError with the variants the migration actually needs (e.g. Io, Keyring, Watch, Persistence) — add ONLY variants a real call site produces; no speculative taxonomy.
  3. tauriBridge.ts: add one classifier — parseViewRightError(e: unknown): {code: string, message: string} (fall back to {code:"unknown", message:String(e)}) — and use it at the bridge boundary so callers get {code,message}. Do NOT rewrite caller UX in this lane; existing toasts keep showing message. (Contextual recovery UI is a later lane.)
  4. Serialization: ViewRightError already serializes for read_document — keep the same serde shape for all commands so the frontend classifier is uniform. Add a serde round-trip test.

TESTS: Rust — each migrated command's error path returns the typed variant (extend existing command tests; at minimum cover write_document broker-denial, watch_file on missing path, one library command, one clipboard command, one license command). TS — parseViewRightError handles the envelope, a raw string, and undefined. Entire existing suite stays green.

CONSTRAINTS:
- Behavior-preserving: no error MESSAGE text changes, no success-path changes. Modules <400 lines (error.rs may grow — split into error/mod.rs if needed). UTF-8. Do not touch vendor/. No sub-agents.

DoD GATE (run and paste REAL output): pnpm verify

COMMIT MESSAGE: feat(errors): migrate all IPC commands to the ViewRightError envelope + frontend classifier (V-E)

WHEN DONE: commit, `git push -u origin feat/error-envelope-migration`, VERIFY with `git ls-remote origin feat/error-envelope-migration`, report: branch, hash, ls-remote line, gate tail, command-count migrated (before/after), new variants added, deviations. Do NOT merge to main.
```

---

## 6. Lane V-F — minimal CI + doc truth sync  `[infra · PARALLEL, dispatch now]`

```
WORKTREE: cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-ci -b feat/minimal-ci origin/main && cd ../vr-ci

TASK: there is no .github/ at all (verified: git ls-files has zero .github entries) — every verification gate lives on one local machine, and docs/EIGENPAL_UPGRADE.md still tells readers a deleted CI workflow runs the currency check. Restore a MINIMAL PR gate and make the docs stop lying.

CONTEXT (verified anchors):
- AGENTS.md notes the GitHub Actions workflows were deliberately removed (commit 8a5213e) — this lane restores a SMALL gate, not the old installer builds.
- docs/EIGENPAL_UPGRADE.md — references .github/workflows/ci.yml and eigenpal-currency.yml (neither exists).
- package.json — verify:* script family; pnpm verify is the canonical full gate (includes Rust). Full pnpm verify needs the Rust toolchain — acceptable on ubuntu-latest with dtolnay/rust-toolchain.
- Docs drift (fold in): CLAUDE.md + docs claim production site lives under qwik/ in this repo; the directory doesn't exist (source lives at ~/sites/viewright/qwik on Hetzner). Also docs/REPO-OVERVIEW-2026-06-28.md:174 still says ROADMAP.md is untracked (it is tracked now).

SPEC (do exactly this):
  1. .github/workflows/ci.yml: on pull_request + push to main; ubuntu-latest; pnpm@11.9.0 via corepack (match packageManager exactly); Node LTS matching the repo's engines if set; rust toolchain stable + Tauri Linux system deps (libwebkit2gtk-4.1-dev etc. — take the canonical apt list from Tauri v2 docs); steps: install → pnpm verify. Cache pnpm store + cargo. NO installer/signing/release steps — verification only.
  2. .github/workflows/eigenpal-currency.yml: weekly cron + manual dispatch; runs node scripts/check-eigenpal-currency.mjs; fails loud on drift.
  3. docs/EIGENPAL_UPGRADE.md: update the automation section to match what now exists.
  4. Doc truth fixes (same turn, same commit): CLAUDE.md + AGENTS.md + docs/ARCHITECTURE.md lines claiming qwik/ lives in this repo → state the site source lives on Hetzner (~/sites/viewright/qwik) and is NOT in this repo; docs/REPO-OVERVIEW-2026-06-28.md:174 ROADMAP line → tracked.
  5. If pnpm verify cannot pass on Linux for a platform-specific reason you can prove (paste the failing step), split the workflow into verify:js (full) + cargo fmt/clippy/test (no bundling) and report the deviation — do NOT silently drop the Rust half.

TESTS: none beyond the workflow itself; validate YAML with actionlint if available locally (paste output or note absence).

CONSTRAINTS:
- No release/signing secrets in workflows. No third-party actions beyond checkout, setup-node, dtolnay/rust-toolchain, cache. UTF-8. No sub-agents.

DoD GATE (run and paste REAL output): pnpm verify locally (the workflow itself is proven on the PR run after push — say so in the report).

COMMIT MESSAGE: feat(ci): restore minimal PR verify gate + eigenpal currency cron; sync stale CI/site-source docs (V-F)

WHEN DONE: commit, `git push -u origin feat/minimal-ci`, VERIFY with `git ls-remote origin feat/minimal-ci`, report: branch, hash, ls-remote line, local gate tail, actionlint result, deviations. Do NOT merge to main.
```

---

## 7. Lane V-G — watcher + production-unwrap hygiene  `[rust · PARALLEL, dispatch now]`

```
WORKTREE: cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-watcher -b fix/watcher-unwrap-hygiene origin/main && cd ../vr-watcher

TASK: three small verified reliability holes in the Rust layer: (1) watcher.rs's doc comment describes parent-directory watching but the code watches files directly (notify is less reliable for rapidly-rewritten files that way); (2) the watcher emits file-changed for paths whose grants were already revoked; (3) production mutex/builder .unwrap()s are live crash paths (release panics = abort).

CONTEXT (verified anchors):
- src-tauri/src/watcher.rs:19-22 — comment: "notify watches each file's parent directory, so cost is bounded by distinct dirs"; watcher.rs:51 — code: watcher.watch(Path::new(path), RecursiveMode::NonRecursive) watches the FILE.
- src-tauri/src/watcher.rs:79-84 — debounce loop emits for any canonicalized change with no broker consultation; watcher.rs:89 — *state.0.lock().unwrap().
- src-tauri/src/traffic_lights.rs:88,97,109,114,115 — mutex unwraps. src-tauri/src/binary_stream.rs:37,131,147,159 — Response::builder().body().unwrap() (lines ≥162 are cfg(test) — leave those).
- src-tauri/src/persistence.rs conn() (~line 102) — the existing poisoned-lock recovery pattern to copy.

SPEC (do exactly this):
  1. Implement what the comment promises: watch each file's PARENT directory (NonRecursive), keep the canon_to_display map, and filter events to exactly the watched file set before debouncing. Dirs deduped — cost bounded by distinct dirs. Keep the skip-on-missing behavior per path.
  2. Grant check at emit: watch_many already runs alongside the broker state — pass a handle (Arc) into the debounce thread and drop any event whose canonical path is no longer granted (broker exposes the check; add a narrow is_path_granted(&self, canon: &Path) -> bool if none fits). Document WHY in one comment: revoked tab must not keep pinging the renderer.
  3. Unwrap sweep: watcher.rs:89 + traffic_lights.rs mutex unwraps → the persistence.rs conn() poisoned-recovery pattern (or lock().unwrap_or_else(PoisonError::into_inner) where state is plain data — justify per site in the commit body). binary_stream.rs response-builder unwraps → map to an internal-error response (builder failure is programmer error but must not abort a release).
  4. Keep the WatcherState wholesale-swap semantics and its channel-drop shutdown exactly as-is; add the safety comment the current code lacks (single-frontend serialization via Mutex).

TESTS: parent-dir watching still fires for a modified watched file and NOT for a sibling file in the same dir (extend existing watcher tests); revoked path emits nothing after revoke (new test: grant → watch → revoke → touch → assert no event); poisoned-lock paths recover (where the pattern permits a test).

CONSTRAINTS:
- Do not change the debounce window or event payload shape (renderer contract). Modules <400 lines. UTF-8. No sub-agents.

DoD GATE (run and paste REAL output): pnpm verify

COMMIT MESSAGE: fix(watcher): parent-dir watching (as documented) + revoked-grant filter + production unwrap hygiene (V-G)

WHEN DONE: commit, `git push -u origin fix/watcher-unwrap-hygiene`, VERIFY with `git ls-remote origin fix/watcher-unwrap-hygiene`, report: branch, hash, ls-remote line, gate tail, per-site unwrap disposition table, deviations. Do NOT merge to main.
```

---

## 8. Lane V-H — legacy checkout worker  `[RETIRED — do not dispatch]`

Retired by issue #67: `functions/api/checkout/intent.ts` now only returns a 303 redirect to `https://store.viewright.cc/checkout`. The original pricing-value fix below is moot; kept for history.

```
WORKTREE: cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-checkout-truth -b fix/legacy-checkout-values origin/main && cd ../vr-checkout-truth

TASK: functions/api/checkout/intent.ts (the superseded-but-still-deployed Cloudflare Worker) declares personal: { seats: 2, founder: 15, price: 29 } — the LOCKED pricing (2026-06-28) is Personal $39 one-time / founders $29 / 3 devices, Household $59 / founders $39 / 5 devices. Anyone who still hits this endpoint gets shorted a seat and quoted a dead price. Fix the values to the locked truth; the decommission decision stays with Adrian.

CONTEXT (verified anchors):
- functions/api/checkout/intent.ts:24-26 — PLANS map (personal seats:2 founder:15 price:29; household seats:5 founder:39 price:59).
- functions/api/checkout/intent.test.ts:88,107 — tests assert the wrong values (2 and the old prices) — update them to the locked truth, never delete them.
- Locked pricing source of truth: docs/GO-TO-MARKET.md (verify the exact numbers THERE in the same turn and cite the line in your commit body — if GO-TO-MARKET disagrees with this task text, GO-TO-MARKET wins and you report the discrepancy instead of guessing).
- The endpoint is documented "superseded by RightApps, keep until zero traffic" — this lane is a truth-fix, NOT a removal.

SPEC (do exactly this):
  1. Read docs/GO-TO-MARKET.md pricing section; extract the locked Personal/Household {price, founder, seats}.
  2. Update the PLANS map to those values; update intent.test.ts expectations to match.
  3. Add a deprecation response header (e.g. X-VR-Endpoint: superseded-by-rightapps) and one code comment pointing at store.viewright.cc so a future debugger isn't misled.
  4. Do NOT deploy — report that deploy of the worker is a separate Adrian-gated step (wrangler + production).

TESTS: intent.test.ts green with the corrected values.

CONSTRAINTS:
- Values come ONLY from GO-TO-MARKET.md read in the same session (verify-before-propagate). No deploy. No other functions/ changes. UTF-8. No sub-agents.

DoD GATE (run and paste REAL output): pnpm verify (or the scoped test command if functions tests run separately — identify and paste it).

COMMIT MESSAGE: fix(checkout): align legacy intent worker to locked pricing/seats + deprecation marker (V-H)

WHEN DONE: commit, `git push -u origin fix/legacy-checkout-values`, VERIFY with `git ls-remote origin fix/legacy-checkout-values`, report: branch, hash, ls-remote line, gate tail, the GO-TO-MARKET line you cited, deviations. Do NOT merge to main.
```

---

## 9. Lane V-I — settings durability: localStorage-only today  `[rust + frontend · PARALLEL, dispatch now]`

```
WORKTREE: cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-settings-durability -b feat/settings-sqlite-mirror origin/main && cd ../vr-settings-durability

TASK: user settings persist ONLY to localStorage key vr.settings.v1 — a WebView2 profile reset/corruption silently wipes them, while session tabs (SQLite) and the license (keyring) survive. Mirror settings into the existing SQLite persistence layer and restore from it when localStorage is empty.

CONTEXT (verified anchors):
- src/settings/settings.tsx:55-92 — STORE_KEY "vr.settings.v1", load() reads only localStorage; save path writes only localStorage.
- src-tauri/src/persistence.rs — SQLite layer with a forward-only migration system (_migrations table); migrations 1-3 applied; follow the existing migration pattern exactly.
- src/state/tauriBridge.ts — the invoke-wrapper pattern (QA-mode guard + inTauri() guard + invoke) every new bridge function must copy.

SPEC (do exactly this):
  1. Migration 4: CREATE TABLE settings_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL). One row is enough today (key = 'vr.settings.v1', value = the JSON blob) — kv shape leaves room without schema churn.
  2. Rust commands settings_get(key) -> Option<String> / settings_set(key, value) following the existing persistence command patterns (same Db mutex usage as list_recent etc.); register in lib.rs.
  3. Frontend: on save, write localStorage (unchanged, sync fast-path) AND fire-and-forget settings_set. On load, if localStorage is EMPTY/missing → await settings_get and hydrate (write back to localStorage). localStorage present wins (it is never older than the mirror by more than one in-flight write).
  4. Browser/QA builds (no Tauri): behavior identical to today — the bridge wrapper's inTauri() guard handles it.
  5. PRAGMA integrity_check on DB open, logging + falling back to in-memory on failure — persistence.rs already falls back on open failure; add the integrity check to that same path (one place).

TESTS: Rust — settings round-trip + migration 4 applies cleanly on a v3 DB fixture. TS — load() hydrates from the mirror when localStorage empty (mock bridge); save() double-writes; QA mode untouched.

CONSTRAINTS:
- Forward-only migration per house style; NO destructive schema change. Modules <400 lines. UTF-8. No sub-agents.

DoD GATE (run and paste REAL output): pnpm verify

COMMIT MESSAGE: feat(settings): SQLite mirror + restore-on-empty for durable settings (V-I)

WHEN DONE: commit, `git push -u origin feat/settings-sqlite-mirror`, VERIFY with `git ls-remote origin feat/settings-sqlite-mirror`, report: branch, hash, ls-remote line, gate tail, files touched, deviations. Do NOT merge to main.
```

---

## 10. Lane V-J — DOCX fidelity corpus + round-trip gate  `[tests only · PARALLEL, dispatch now]`

```
WORKTREE: cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-docx-corpus -b test/docx-fidelity-corpus origin/main && cd ../vr-docx-corpus

TASK: the DOCX blank-render bug (state.md 2026-06-12: real-wechat-docx-copy.docx renders blank despite 70 extractable text runs) proved there is no fidelity safety net. Build the corpus + automated round-trip gate that any future paint-path fix will be judged against. This lane does NOT fix the renderer — it builds the measuring stick.

CONTEXT (verified anchors):
- state.md 2026-06-12 block — the proven failure + the extracted-text fallback mitigation in src/documents/docx/DocxPane.tsx.
- dogfood-fixtures/ — existing fixture home; put the corpus at dogfood-fixtures/docx/corpus/.
- vendor/docx-editor/ — the EigenPal packages (READ ONLY for this lane).

SPEC (do exactly this):
  1. Corpus: 20+ genuinely diverse .docx files GENERATED by script (docx is a zip of XML — build them with a tiny generator script, scripts/gen-docx-corpus.mjs, using JSZip or the platform zip: plain paragraphs, CJK text (the proven failure class), mixed CJK/latin, tables, nested lists, headers/footers, images (embedded PNG), styles/themes, tracked-changes markup, comments, hyperlinks, page breaks, unicode edge cases (RTL, emoji, combining marks)). Generated-not-downloaded keeps licensing clean and the corpus reproducible. Include real-wechat-docx-copy.docx if it exists in the repo/fixtures (search first); if absent, note it.
  2. Gate script scripts/check-docx-fidelity.mjs: for each corpus file, (a) extract expected text runs directly from the zip's word/document.xml (the truth), (b) load the file through the same parse path DocxPane uses (import the vendored parser in Node; if the paint path can't run headless, gate on the PARSE+SERIALIZE layer and say so — parse → editor model → serialize back → re-extract text), (c) assert ≥99% of expected text survives and the output is non-empty. A file that parses to EMPTY while the zip has text runs = the blank-render class = FAIL.
  3. Wire as verify:docx-fidelity in package.json following the existing verify:* pattern, and into the pnpm verify chain.
  4. Expected-failure ledger: corpus entries the current vendored editor is KNOWN to fail get listed in a checked-in known-failures.json (gate fails only on NEW failures or fixed-entries-not-removed). This makes the gate land green today while pinning today's exact failure set — the DOCX fix lane then shrinks that file to zero.

TESTS: the gate itself IS the test; also a unit test that the extractor finds the planted text in a generated fixture (proves the truth side isn't vacuous).

CONSTRAINTS:
- Do NOT modify vendor/ or DocxPane.tsx. Corpus files small (<200KB each). Modules <400 lines. UTF-8. No sub-agents.

DoD GATE (run and paste REAL output): pnpm verify (including the new gate) + the gate's per-file pass/fail table.

COMMIT MESSAGE: test(docx): generated fidelity corpus + round-trip gate with known-failure ledger (V-J)

WHEN DONE: commit, `git push -u origin test/docx-fidelity-corpus`, VERIFY with `git ls-remote origin test/docx-fidelity-corpus`, report: branch, hash, ls-remote line, gate tail, the per-file table, known-failures count, deviations. Do NOT merge to main.
```

---

## 11. Lane V-K — Sidebar decomposition (execute the existing plan)  `[frontend, big · PARALLEL, dispatch now]`

```
WORKTREE: cd D:/Claude/viewright && git fetch origin && git worktree add ../vr-sidebar-decomp -b refactor/sidebar-decomposition origin/main && cd ../vr-sidebar-decomp

TASK: src/app/Sidebar.tsx is 1262 LOC — the largest runtime file in the repo — and a complete TDD decomposition plan already exists. Execute that plan. Design work is DONE; this lane is execution only.

CONTEXT (verified anchors):
- THE CONTRACT: docs/plans/2026-07-02-sidebar-decomposition.md — READ IT FIRST and follow its slice order (SidebarRecents / SidebarFilter / SidebarNavSection / SidebarTabsList / Sidebar.hooks per the plan). The plan document overrides anything in this block if they conflict.
- src/app/Sidebar.tsx (1262 LOC) + src/app/Sidebar.test.tsx (885 LOC) — the test file's existing assertions are the behavior contract; retarget imports, never delete assertions.

SPEC (do exactly this):
  1. Execute the plan slice-by-slice in its stated order. After EACH slice: pnpm typecheck && pnpm test (scoped) must be green before the next slice.
  2. Every extracted module <400 lines. Behavior byte-identical — this is a pure decomposition; zero UX changes, zero prop-contract changes visible to App.
  3. If the plan prescribes something the current code has drifted from (the plan is dated 2026-07-02), adapt minimally and record every adaptation as a deviation in your report.

TESTS: full existing Sidebar.test.tsx suite green with retargeted imports; final Sidebar.tsx LOC + each new module LOC listed in the report.

CONSTRAINTS:
- pnpm@11.9.0 ONLY. NO new features, NO styling changes, NO renamed exports beyond what the plan names. UTF-8. No sub-agents.

DoD GATE (run and paste REAL output): pnpm verify

COMMIT MESSAGE: refactor(sidebar): execute 2026-07-02 decomposition plan — Sidebar.tsx 1262→<400 LOC modules (V-K)

WHEN DONE: commit, `git push -u origin refactor/sidebar-decomposition`, VERIFY with `git ls-remote origin refactor/sidebar-decomposition`, report: branch, hash, ls-remote line, gate tail, per-module LOC table, deviations from the plan doc. Do NOT merge to main.
```

---

## Validator contract (main session, every returned branch)
1. Diff review vs the lane spec (scope creep, fence violations — vendor/, other lanes' files, behavior changes in refactor lanes).
2. Re-gate the merge result in a clean worktree: `pnpm verify`. Judge by exit codes, never a wrapper's echo.
3. Merge `--no-ff`, push, delete branch + worktree, mark the lane DONE in THIS doc, and sync state.md / docs rows the same turn (V-B additionally requires the build-warning absence proof re-run; V-H additionally reminds Adrian the worker deploy is a separate gated step).
4. Never dispatch V-D or V-E before V-C is ON MAIN. Never re-dispatch a DONE lane.
