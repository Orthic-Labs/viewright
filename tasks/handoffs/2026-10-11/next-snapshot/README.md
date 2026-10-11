# Pre-written cutovers for the next RightKit snapshot

Patches written against RightKit's working tree on 2026-10-11 (APIs for ledger rows 161 to 163), before those APIs were compiled or snapshotted. None is applied. Each needs the new snapshot in `rk-snapshot/`, the matching `Cargo.toml` pins and override lines, then compile, tests and the real-app scenarios on both machines before it is committed.

| Patch | Moves | Notes |
|---|---|---|
| `next-crash-fs.patch` | Panic capture onto `rightkit-crash` (sink only, no backtrace); the save recheck onto `AtomicWriter::commit_checked` | Crash: the crate caps the message at 2000 characters and names a non-string payload differently; a panic while the log lock is held loses the record after 2 s (today it deadlocks). Save: `commit_checked` runs the check before any flush when `durable` is false, so the patch keeps a file sync inside the check. Needs `rightkit-crash` (which pulls `rightkit-logs` 0.2.2; unify the logs pin in the same step). |
