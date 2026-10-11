# Pre-written cutovers for the next RightKit snapshot

Patches written against RightKit's working tree on 2026-10-11 (APIs for ledger rows 161 to 163), before those APIs were compiled or snapshotted. None is applied. Each needs the new snapshot in `rk-snapshot/`, the matching `Cargo.toml` pins and override lines, then compile, tests and the real-app scenarios on both machines before it is committed.

| Patch | Moves | Notes |
|---|---|---|
| `next-crash-fs.patch` | Panic capture onto `rightkit-crash` (sink only, no backtrace); the save recheck onto `AtomicWriter::commit_checked` | Crash: the crate caps the message at 2000 characters and names a non-string payload differently; a panic while the log lock is held loses the record after 2 s (today it deadlocks). Save: `commit_checked` runs the check before any flush when `durable` is false, so the patch keeps a file sync inside the check. Needs `rightkit-crash` (which pulls `rightkit-logs` 0.2.2; unify the logs pin in the same step). |
| `next-shell.patch` | `traffic_lights` onto `TrafficLights` (no plugin needed), `binary_stream` onto `stream::serve` with an observer feeding the PDF bench counters (`stream_http.rs` deleted), `startup_cache.rs` deleted in favour of `ensure_http_cache_dir_with`, clipboard reading onto `take_item_with` with `DibFirst` and "none" mapped to "empty" | 110 lines added, 666 removed. Differences to review at adoption: a rejected range on a HEAD request counts as a range request in the bench counters (the upstream event carries no method); macOS clipboard reads file URLs and text through pasteboard types before falling back to osascript (was osascript and `pbpaste` always); Windows now yields a PNG-only clipboard image and retries a busy clipboard. Applies together with `next-crash-fs.patch`. |
| `next-license.patch` | License refresh and the stateful clock onto `AntiRollbackClock` over `ClosureClockStore` (ViewRight's keychain entry, lock file beside the database), `evaluate_lifecycle` behind a wrapper that keeps ViewRight's check order and messages, `judge_refresh_response`, `LifecycleMessages`; first anchor follows the RightKit ruling (`max(wall, iat)`) | Touches only `commands/license.rs`. Open risks to settle at adoption: if the data directory is unwritable the lock cannot be opened and every licence check errors (a paying user would lose Pro; needs a store that can proceed without the lock or a configurable lock path); a keychain prompt inside the store blocks other ViewRight processes while the lock is held; three fail-closed differences for tokens with inconsistent lifecycle claims rest on the signer never minting them (not verified). Applies together with the other two patches. |

## Rulings from RightKit after the patches were written (2026-10-11, late): change the patches at adoption

1. Save recheck: RightKit will flush and file-sync the temp file before the check in every mode. Drop the re-open-and-sync workaround in `next-crash-fs.patch`.
2. License clock store: use the new opt-in `LockFailure::Degrade` (an unopenable lock is reported once and the call proceeds; a held lock is never bypassed) and log it. Read the keychain value BEFORE the store call and pass it in: no keychain call that can prompt may run inside the `get`/`set` closures, which run under the lock.
3. License evaluation order: take RightKit's order (authenticate the token first, then the clock) and DROP the local wrapper in `next-license.patch`: an unauthenticated token must never reach clock logic. Use the new `LifecycleMessages` formatter hook for "not yet valid".
4. Signer behaviour (never minting inconsistent lifecycle claims) is NOT confirmed. Keep the three differences fail-closed; do not rely on the signer.
5. `StreamEvent::RangeRejected` gains `head: bool`: use it so a rejected HEAD range counts as a HEAD request again.
6. Crash message cap and payload wording: accepted as they are.
7. Versions WILL change in the next snapshot: `rightkit-shell` has breaking changes (IdleOptions no longer Copy; `Devtools` enum replaced by `DevToolsPolicy`; feature `devtools` renamed `content-devtools`), `rightkit-control` becomes 0.3.0 (feature `qa-control`). RightKit gives exact versions with the snapshot; expect the patches to need rework against it.

DevTools: a design for moving HTML previews into their own content webviews is at rightkit `docs/plans/2026-10-11-viewright-content-devtools-design.md` (branch `mac/devtools-policy`). Read it; build nothing from it until Adrian has seen it.

A compile trial of these patches against RightKit's working tree was started in a scratch copy and stopped: that tree is changing under the patches, so the result would not hold.

## QA helper adapter on `@rightkit/qa` 0.4.8 (pre-written 2026-10-12, not applied)

`qa-adapter/qa-browser-functional-helpers.mjs` replaces `scripts/qa-browser-functional-helpers.mjs`: 12 of 20 exports delegate to the package (written against RightKit main; 0.4.8 is not on npm). `qa-adapter/NOTES.md` has the mapping, the adoption changes (`@rightkit/qa` 0.4.8, `@rightkit/qa-chrome` 0.1.6, drop `ws`) and what is unconfirmed. Main risks to test at adoption: a second DevTools socket to the same page for the page-backed helpers, `key` no longer sending `nativeVirtualKeyCode` (48 importing scripts), mouse press events now carrying `buttons: 1`. Adoption needs the package on npm, then the full front-end suite.

## License refresh and clock, version 2 (pre-written 2026-10-12, not applied; supersedes `next-license.patch`)

`next-license-v2.patch` follows the RightKit rulings: `LockFailure::Degrade` with one log line; RightKit's order (authenticate, then the clock) with the local wrapper removed; `LifecycleMessages` plus the formatter; first anchor `max(wall, iat)`. `next-license-v2.NOTES.md` has the per-ruling evidence, every user-visible difference, and 19 unconfirmed points. Needs a snapshot that carries `LockFailure` and the formatter.

Open before adoption:
- Ruling 2 (no keychain prompt under the lock) cannot be met as worded: the store's `get`/`set` always run under the lock and cannot take a pre-read value without breaking compare-and-save. The patch uses a non-interactive keychain read inside the closures and an interactive pre-read outside the lock; `Interaction::NonInteractive` may not exist in `rightkit-secrets` 0.1.2. API wanted from RightKit: `ClosureClockStore::with_prepare`.
- User-visible change from ruling 3: a stored token that fails authentication is now always `invalid`, which the settings screen auto-refreshes; before, a missing ledger or unreadable payload was a storage error and a rolled-back clock was `clock_repair_required`, neither of which auto-refreshed.
