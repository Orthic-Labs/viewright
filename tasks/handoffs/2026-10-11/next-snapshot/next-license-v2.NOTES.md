# next-license v2: notes

Patch: `next-license-v2.patch` (one file, `src-tauri/src/commands/license.rs`, 700 diff lines). `git apply --check` passes on the current checkout; the patched file is `rustfmt --edition 2021` clean. Nothing was compiled. Line numbers: "VR" = the patched `license.rs`, "VR0" = today's `license.rs`, upstream = `/Volumes/D/claude/rightkit/crates/rightkit-license/src/`.

Needs the next RightKit snapshot (the current `rk-snapshot` license crate has no `LockFailure` and no formatter; see `rk-snapshot/SNAPSHOT-NOTE.md:27`). No Cargo.toml edit in the patch. Dependency lines: `rightkit-license` must point at the snapshot that carries file_store.rs `LockFailure` and lifecycle.rs `with_formatter` (main still says version 0.2.0; use whatever exact pin RightKit gives and keep the `# RIGHTKIT OVERRIDE` line). `rightkit-logs` (already `=0.2.2`) supplies `scrub_text`, `redact_quoted`, `Level`. `rightkit-secrets` stays `=0.1.2`. `getrandom` stays (still used by `markdown_resources.rs:641`), although `license.rs` no longer calls it.

## 1. Per ruling

### Ruling 1: lock failure degrades, logged once
- VR:63-74 builds the store `.with_lock_failure(LockFailure::Degrade).with_degraded_report(report_clock_lock_degraded)`. Upstream: policy enum file_store.rs:249-269, builder 410 and 425, behaviour in `guard` 439-461 (open failure only; a held lock goes on to `lock_file(.., self.lock_wait)` at 460 and blocks, never bypassed), report once per store at 446-450.
- VR:525-535 logs through `crate::logs::record_detail("license_clock_lock_degraded", Warn, ..)`, with the same `scrub_text`/`redact_quoted` wrapping as the panic hook (`lib.rs:205-208`) because the io error text carries the path. The store calls the report once, so it is logged once per process.
- Lock path unchanged from v1: `db_path()` sibling `license-clock.lock` (VR:520).

### Ruling 2: no prompting keychain call inside `get`/`set`
The requested shape (pre-read, pass in, write after) is NOT possible without losing compare-and-save. Why, from upstream:
- `ClosureClockStore` calls `get` under the lock in every operation: `load` (file_store.rs:476-479, shared lock), `compare_and_save` (486-498: `get`, compare, `set` under one exclusive lock). `AntiRollbackClock` calls `load` in `reconcile` (clock.rs:582), `commit` (624, then `compare_and_save` at 643) and `reanchor` (696, then 700). So `get` runs several times per evaluation and always inside the lock.
- There is no parameter through which a pre-read value can be supplied: the closures are `Fn() -> Result<Option<ClockState>, E>` and `Fn(&ClockState) -> Result<(), E>`. A closure that returned a cached pre-read value would make `compare_and_save` compare against a stale value: process A pre-reads 900, B saves 1100, A (holding the lock now) compares against its cached 900 and writes 1000. That is exactly the lost update clock.rs:283-289 forbids. Writing after the lock is released has the same hole, because the keychain write is then outside the lock. I did not fake either.

Closest safe shape implemented (keeps the atomic compare-and-save, removes the prompt from the lock):
- Closures use a NON-INTERACTIVE entry (VR:854-855, `open_secure_store(.., Interaction::NonInteractive)`, VR:188-196): `clock_get` VR:559, `clock_set` VR:578. A read or write that would prompt fails with the secure-store error and the call errors (fail closed); it never waits behind a dialog while holding the lock.
- The interactive read happens BEFORE any store call, outside the lock: `read_license_clock()` (VR:538, interactive `license_clock_entry()`), called at the top of each entry point: `secure_update_license_set_inner` (VR:356), `lifecycle_snapshot_inner` (VR:430, value unused, it only answers the prompt), `refresh_license_and_reanchor_inner` (VR:659, value used for the missing-ledger check and as `prior` for `judge_refresh_response`; the write re-plans against the live ledger, so a stale pre-read cannot overwrite).
- The record decoding is shared (`decode_license_clock`, VR:600) so both reads parse identically.

Exact gap and the API wanted from RightKit:
1. `ClosureClockStore::with_prepare(impl Fn() -> Result<(), E>)`: run by the store at the start of every `load`/`save`/`compare_and_save`, BEFORE `guard()`, so the host's interactive (prompting) access happens outside the lock without each caller having to remember it; document that `get`/`set` must then be non-interactive.
2. Optional: a documented constructor flag that rejects (or reports) closures that block longer than N seconds while the lock is held. Today only `LockWait::DoNotWait` bounds the waiter, not the holder.
3. A true "pre-read and pass in" shape would need a two-phase store (`plan` under lock, write after) over a backend with native compare-and-swap; the OS keychain has none, so it is not a request.

### Ruling 3: RightKit's evaluation order, wrapper removed
- VR:439-448 calls `evaluate_lifecycle` straight; the v1 wrapper that called `CLOCK.reconcile` for unauthenticated tokens is gone. Upstream order: lifecycle.rs:548-561 `authenticate_token` first (failure returns `Invalid` with `entitlement: None`, `effective_now: None`, no clock access), 563 `reconcile` only after, 592 skew, 613 requirement, 625-627 classify and `commit`.
- The pre-peek (`signed_lifecycle_claims`) is no longer called before the evaluation, so a payload that cannot be read is also reported by the evaluator (as `invalid`), not as a command error. `SignedLifecycleClaims` shrank to `iat` (VR:114) and is only used by the activation first anchor (VR:362).
- VR0:412 to VR0:440 (peek, then clock, then verify) is what this replaces; VR0:442-469 (`verify_token`, re-verify at `exp - 1`) is replaced by lifecycle.rs:592-650.

What changes for the user when the STORED token does not authenticate (bad signature, other app, other device, unreadable payload) or its ledger is wrong:
- Settings screen: `UpdatesSection.tsx:50-62` runs `verifyUpdateLicensePurchase()` (the online refresh) automatically when the record is active, not a trial, `!isPro` and the kind is `free` or `invalid`. `loadUpdateLicenseLifecycle` (`updateLicense.ts:~222`) turns a command error into `storage_error`, which does NOT trigger that refresh.
- So a stored token that fails authentication now ALWAYS reports `invalid` and auto-refreshes (a fresh server token self-heals it). Before: with a missing ledger it was a command error (`storage_error`, no auto refresh, clock-missing text); with a rolled-back clock it was `clock_repair_required` (no auto refresh, user clicks Verify); with an unreadable payload it was a command error. The auto refresh then fails closed in the same places as before (refresh still refuses a missing ledger with "secure license clock is missing; reactivate before online repair", swallowed by the UI, which keeps the `invalid` verdict and shows its message). It never grants Pro without a verified server token with a strictly newer `iat`.
- The message the user sees in these cases is the `VerifyError` text of the authentication failure, not the clock text.
- `expiresAtUnix` / `confirmationDueAtUnix` are now null for a token that fails authentication (before: read from the unauthenticated payload). No UI reads `expiresAtUnix`; `confirmationDueAtUnix` is only used for the lifetime-provisional copy (`UpdatesSection.tsx:315`), so there is no visible change.

### Ruling 4: messages
`LifecycleMessages` static overrides (VR:488-493) plus the formatter (VR:499-506, attached at VR:436-438). Today's strings in `license.rs`, with the disposition:

| Today (VR0 line) | Reachable today | v2 |
|---|---|---|
| "A current signed update license is required." (VR0:408) | yes, record without token | unchanged early return, `SIGNED_LICENSE_REQUIRED` (VR:41, 424) |
| "device clock moved backwards or stopped advancing after restart (last trusted time N)" (VR0:436) | yes | upstream default, same wording (lifecycle.rs:577-579) |
| `VerifyError` text of an invalid token (VR0:466) | yes | upstream default `error.to_string()` (lifecycle.rs:554), same wording |
| "license token is not yet valid (NOW < IAT)" (the `NotYetValid` text, lib.rs:348-350, via VR0:466) | yes | formatter, see below |
| "license lifecycle claims are invalid" (`InvalidLifecycle` text, via VR0:466) | yes, live token | static `invalid_lifecycle` override (VR:44, 488-493) |
| "The signed update license has expired." (VR0:592) | yes | static `expired` override |
| "The signed update-license lifecycle is invalid." (VR0:593) | NO: `verify_token` rejects inconsistent claims before `classify_signed_lifecycle` runs | dropped |
| "The license issue time is later than the device clock." (VR0:486) | NO: the same skew test already passed in `verify_token` (also not for the expired re-verify, whose `now` is at least `exp`) | dropped; unused `issued_in_the_future` static is not set |
| "license lifecycle verification failed: ..." (VR0:458) command error | yes (expired token re-verify at `exp - 1`) | gone, see difference list |
| "secure license clock is missing; correct the clock and reactivate online" (VR0:337, 416) | yes | `CLOCK_MISSING` (VR:46-47), mapped from `ClockError::Missing` |
| "secure license clock is missing; reactivate before online repair" (VR0:642) | yes | `CLOCK_MISSING_BEFORE_REPAIR`, also mapped from the judgement's `LedgerMissing` and a write-time `Missing` |
| "stored license clock has an unsupported version" / "is malformed" (VR0:523-526) | yes | kept in `decode_license_clock` (VR:600) |
| refresh texts: not active, no signed token, replayed token, old or replayed timestamp, "fresh license token verification failed: ...", "does not grant active paid updates" (VR0:677-709, 712-716) | yes | all kept verbatim, produced in `refresh_license_and_reanchor_inner` (VR:701-760) and `refresh_rejection_message` (VR:781) |

"Not yet valid" caveat: the formatter context (lifecycle.rs:210-227) carries `issued_at` and `not_before` but NOT the trusted time the text prints (`now`), and `effective_now` differs from the wall clock whenever the ledger or monotonic offset leads it. So the formatter writes `license token is not yet valid ({now} < IAT)` with a literal marker and `lifecycle_snapshot_inner` fills it from `report.effective_now` (VR:461, which upstream returns on exactly that path, lifecycle.rs:607). Result is byte-identical to today. This is a workaround for a gap, see section 4.

### Ruling 5: first anchor
Followed upstream. Activation with no ledger: `CLOCK.reanchor(claims.iat, wall, false)` (VR:381-383) stores `max(wall, iat)` (clock.rs:805-809, `plan_reanchor`; rule 4 at 678-680). Today also stored `max(wall, iat)` there (VR0:361), so unchanged. The refresh path with no ledger and an uninitialised record (legacy bootstrap) now also stores `max(wall, iat)` via `reanchor(server_iat, wall_now, clock_initialized)` (VR:766-767); before it stored `iat` (VR0:744-748, `refresh_clock_from_server`).

### Ruling 6: three fail-closed differences kept
Unchanged policy: nothing relies on the signer. Each of the three below ends not-Pro, before and after. See section 2 (items D1 to D3).

## 2. Behaviour that differs from today's ViewRight for a user

Snapshot (`license_lifecycle_snapshot`):

| # | Case | Before | After | Fail-closed |
|---|---|---|---|---|
| A | Stored token fails authentication, ledger present, clock healthy | `invalid`, `VerifyError` text, exp/due from unauthenticated payload | `invalid`, same text, exp/due null | yes (not Pro both) |
| B | Stored token fails authentication, ledger missing on an initialised record | command error (`storage_error`) | `invalid` + automatic online refresh attempt (refresh refuses, swallowed) | yes |
| C | Stored token fails authentication, device clock rolled back | `clock_repair_required` | `invalid` + automatic online refresh attempt | yes (a fresh server token with newer `iat` is the intended repair) |
| D | Stored payload unreadable (no dot, bad base64url, bad JSON) | command error (`storage_error`) | `invalid` with the `VerifyError` text + automatic refresh | yes |
| D1 | Expired token with inconsistent lifecycle claims | command error "license lifecycle verification failed: license lifecycle claims are invalid" (non-Pro too) | Pro tier: `invalid`, "license lifecycle claims are invalid"; non-Pro tier: `free` (the requirement check precedes classification, lifecycle.rs:613 before 625) | yes |
| D2 | Live token with inconsistent claims and non-Pro tier | `invalid`, "license lifecycle claims are invalid" | `free`, no message | yes |
| D3 | Token whose `iat` is more than 299 s after its `exp`, and expired | command error (re-verify at `exp - 1` hits `NotYetValid`) | `invalid`, "license token is not yet valid (...)" if the trusted time + 300 is below `iat`, else the normal expired verdict | yes |
| E | Anti-rollback bookkeeping | one keychain read, throttled write | extra interactive pre-read, then 2 to 3 non-interactive reads under the lock (reconcile, commit load, compare); in-memory memory of throttled observations (stricter against rollback inside one run); forward-only writes (clock.rs:516-535) | yes |
| F | Data directory cannot hold the lock file | n/a (no lock) | clock still works, cross-process exclusion off for that call, logged once as `license_clock_lock_degraded` | weaker protection across processes by design (ruling 1) |
| G | A keychain access on the clock item that would prompt, hit inside the store | would prompt, with the lock-free dialog | errors out (`license clock ... secure storage` text); the prompt is only ever raised by the pre-read | yes |
| H | Second ViewRight process running at the same time | no exclusion | serialised on `license-clock.lock`; an OLD ViewRight build does not take the lock, so old and new builds running together are unprotected against each other | n/a |

D1 to D3 are the "three differences for inconsistent lifecycle claims". In none can a Pro verdict result.

Refresh (`license_refresh_and_reanchor`):
- R1: an unreadable fresh token (no dot, bad payload encoding, bad JSON) keeps its bare text ("license token is malformed" and so on); a bad SIGNATURE half that is not valid base64url now also gets the bare text, where today it carried the "fresh license token verification failed: " prefix (the evaluator cannot tell the halves apart). Wording only, for a token the server would not send.
- R2: the re-anchor is re-planned against the live ledger at write time (clock.rs:694-710): if another writer landed a newer anchor in between, the refresh now fails with "The server returned an old or replayed license timestamp." (before it overwrote). Stricter.
- R3: first anchor `max(wall, iat)` for an uninitialised record (ruling 5, above). If the wall clock is far ahead of server time the ledger starts ahead and the install shows `clock_repair_required` until one refresh; that refresh lowers it (clock.rs:768-781 doc).
- R4: a concurrent activation race: the set path's `reanchor(.., false)` can now return `ReplayedAnchor` if a ledger appeared since the pre-read (shown as the upstream text via `clock_error`); before it blindly wrote. Stricter.
- Same as before: order (status, missing token, replayed token, authentication, lifecycle at `iat`, paid tier, replay), constants (10 s timeout; write throttle 60 s `CLOCK_WRITE_INTERVAL_SECS` clock.rs:37; tolerance 300 s `CLOCK_ROLLBACK_TOLERANCE_SECS` clock.rs:33, now used by the crate), Tauri commands, payload fields, kinds (`migration_required`, `unlicensed` never produced: `Unlicensed` maps to `free`, and the no-token record keeps its early `invalid`).

## 3. Stored-data compatibility
- Keychain namespace `cc.viewright.license-clock`, account `highest-seen-unix`, Windows `KeyringCompat` target: untouched (VR:847-856, constants VR0:33-35).
- Read uses `ClockState::decode` (clock.rs:114-133): JSON `{v:1,highest_seen,trusted_process,last_server_iat}` (with `last_server_iat` defaulting to 0 when absent) and the legacy bare integer (becomes `trusted_process = "legacy"`, `last_server_iat = 0`, which fails closed on a backward clock until a refresh, same as the decoder ViewRight already used in 0.2.0). Unknown `v` and garbage are errors, never "no ledger".
- Write uses `ClockState::encode` (clock.rs:101-109), byte-compatible with what today's ViewRight writes, so a downgrade reads it.
- `trusted_process` ids differ in format from the old ones (pid-wall-nonce); the ledger treats any id different from the running process as "another process", exactly what a restart already did.
- New file only: `license-clock.lock` beside the database (empty, never read). No new ledger file; `FileClockStore` is not used.
- `StoredUpdateLicense` (including `license_clock_initialized`) is unchanged and the flag is still set after the first committed clock (VR:448-455).

## 4. Remaining gaps for RightKit, with the API wanted
1. Prompt-free lock section (ruling 2): `ClosureClockStore::with_prepare(...)` as described in section 1, so the interactive pre-read cannot be forgotten and is not duplicated at each call site.
2. `LifecycleMessageContext` should carry the trusted time (`effective_now: Option<i64>`, set for `IssuedInTheFuture`, `Expired`, `InvalidLifecycle` and `ClockRepairRequired`). Then `lifecycle_message` can print the value directly and `NOW_MARKER` plus the replace at VR:461 go away.
3. `ClockError::Missing` has one fixed text; ViewRight has two (activation/snapshot versus before online repair) and picks locally. A `Display` that is overridable, or two variants, would remove the local mapping at VR:508-517 and VR:772.
4. Ruling 6 evidence: the signer's behaviour for inconsistent claims is still unconfirmed; D1 to D3 stay as listed.

## 5. Unconfirmed (nothing here was compiled)
1. `rightkit-secrets 0.1.2` has `Interaction::NonInteractive` and `Config::interaction(..)` accepting it (checked only against main, 0.1.4: backend.rs:9-16, store.rs:74/101). If 0.1.2 lacks the variant, `open_secure_store(.., NonInteractive)` does not compile.
2. That a `NonInteractive` access raises `Error::InteractionRequired` on macOS and Windows instead of prompting, on 0.1.2 as on 0.1.4.
3. That an interactive read answered with "Allow" (not "Always Allow") lets the following non-interactive read in the same process succeed. If not, every clock read after an "Allow" once errors until the user chooses "Always Allow". Fail-closed, but a UX regression to test on both machines.
4. That the clock write (`SecItemUpdate`, Credential Manager write) of an existing item never needs a prompt for a correctly signed build. A dev build re-signed since the item was created may now fail the write where it used to prompt (the pre-read cannot warm a write; warming it with a rewrite of the same value would race other writers).
5. `ClosureClockStore::with_lock_failure` / `with_degraded_report` signatures (file_store.rs:410, 425) and `LockFailure::Degrade` exist exactly as read; main is not yet compiled in CI.
6. `ClosureClockStore::new(path, get as ClockGet, set as ClockSet)` with `fn` pointer types satisfies the `G: Fn() -> Result<Option<ClockState>, E>` / `S: Fn(&ClockState) -> Result<(), E>` bounds (file_store.rs:469-473) and that `AntiRollbackClock<ClosureClockStore<..>>` is `Sync + Send` for a `static LazyLock` (all fields read as Sync: PathBuf, fn pointers, enums, `Arc<dyn Fn + Send + Sync>`, `AtomicBool`).
7. `with_degraded_report(report_clock_lock_degraded)` accepting a plain `fn(&std::io::Error)` item (higher-ranked lifetime).
8. `Arc<LifecycleMessageFormatter> = Arc::new(lifecycle_message)` unsize coercion from a `fn` item (lifecycle.rs:251-252).
9. `LifecycleContext::with_formatter` takes `&'a Arc<..>` and the Arc outlives the call (VR:434 keeps it as a local).
10. `LifecycleMessageContext` is `#[non_exhaustive]`: reading its public fields (`kind`, `issued_at`) from outside the crate is allowed; `LifecycleMessageKind` is `Copy` so `context.kind` in the match compiles.
11. `LifecycleMessages` built from `Default` with field assignment (struct is `#[non_exhaustive]`); the `#[allow(clippy::field_reassign_with_default)]` is enough for the workspace's clippy configuration.
12. `evaluate_lifecycle(&context, &CLOCK, ..)` taking `&LazyLock<AntiRollbackClock<_>>` by deref coercion to `&AntiRollbackClock<_>`.
13. `RefreshResponse`'s struct literal (`status`, `signed_token`, `message`, `extra`; refresh.rs:69-77) and `RefreshParams` public fields (refresh.rs:115-131) from outside the crate; `RejectedToken` is `non_exhaustive` but only read.
14. `RefreshJudgement` and `ClockError` match arms: `RefreshJudgement` is `non_exhaustive` (wildcard arm present); `ClockError` is not, and the four variants are all handled or reach `other`.
15. `format!("... ({NOW_MARKER} < {iat})")` capturing a `const` through inline format arguments.
16. `rightkit_logs::scrub_text` and `redact_quoted` types as used at `lib.rs:205-208` (copied exactly) and that `record_detail` may be called from the degraded-report callback (it takes `LOG_WRITE_LOCK` and may open the database read-only; the store runs the callback before taking its own gate, outside the OS lock).
17. `std::fs::File::lock` / `try_lock` (used by upstream's `CrossProcessLock`) need a Rust toolchain that has them stabilised (1.89 or newer); ViewRight's pinned toolchain was not checked.
18. rustfmt: run standalone on the patched file with `--edition 2021` (no repo `rustfmt.toml` exists); clippy was not run, so `dead_code`/`unused` results are by reading (removed `Entitlement`, `LifecyclePolicy`, `ClockDecision`, `Instant`, `PROCESS_CLOCK`, `persist_license_clock`, `refresh_clock_from_server`, `classify_signed_lifecycle`, `monotonic_now_unix`; `grep` found no other users in `src-tauri/src` or `src-tauri/tests`).
19. Existing tests: the file contains no `#[test]`, none was added, removed or renamed; other crates' tests that go through `license_lifecycle_snapshot` (qa/real-app scenarios) were not run and may assert the old `clock_repair_required` / `storage_error` outcomes for unauthenticated tokens (cases B, C, D).
