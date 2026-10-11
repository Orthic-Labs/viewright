# rightkit-pdf 0.2.1 corpus probe (2026-10-12 00:14)

Compared published `rightkit-pdf` 0.2.0 with the 0.2.1 in snapshot 626d27e3 on ViewRight's local corpus (`.qa-corpus`, 25 PDFs, 170 pages), through the same entry points ViewRight uses. `probe2.rs` and `Cargo.toml` are the probe (it needs a copy of the 0.2.1 crate whose manifest does not use workspace inheritance; see below). `report-summary.json` holds the totals and every failure. Run time 552 s.

Result: the pin stays on 0.2.0.

| Check on 0.2.1 | Result |
|---|---|
| Same-font replacements | 2,862 of 2,864 succeeded; every one read back; no neighbouring text changed |
| Add text | 22 of 25 succeeded (0.2.0: 24 of 25). On `irs-1040.pdf`, `irs-p17.pdf` and `irs-w9.pdf` 0.2.1 fails with `compose:malformed_content` where 0.2.0 succeeds: a regression |
| Changed-font replacements | 398 of 449 succeeded (same as 0.2.0). 9 fail on the three IRS files with `compose:malformed_content` where 0.2.0 succeeds. Neighbouring text changed in 3 runs (0.2.0: 6); a neighbour moved more than 0.5 pt in 87 runs (0.2.0: 90): the open finding is real and not new |
| File permissions | The crate's own commit turns a 0600 file into 0644 in both versions (3,282 saves on 0.2.1). ViewRight does not use that commit: it writes through its own atomic writer, which keeps the mode |
| Manifest | The snapshot's `rightkit-pdf/Cargo.toml` has `serde.workspace = true` and `serde_json.workspace = true`, so it cannot be used through `[patch.crates-io]` from `rk-snapshot/` |

The 0.2.0 column for same-font replacements in the raw report (628 of 2,858) is not trusted: the probe pairs spans across versions by a heuristic and the 0.2.0 side was written from source that may differ from the published crate. The 0.2.1 figures are read back with 0.2.1 itself.
