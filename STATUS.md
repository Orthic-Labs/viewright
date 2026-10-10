# RightKit adoption status

Source: `rightkit/docs/audits/fresh-2026-10-10/03-app-adoption.md` (ViewRight section). Baseline HEAD `27249b78`.

| # | Item | Status | Updated | Evidence / notes |
|---|---|---|---|---|
| 1 | Bump stale RightKit pins to published versions | done except 3 npm (awaiting republish) | 2026-10-11 | Bumped: legal-ui 0.2.0, tauri 0.2.0, qa-chrome 0.1.3, release 0.2.151; cargo db 0.3.2, shell 0.1.4, logs 0.2.0, tauri 0.1.2, secrets 0.1.2, http 0.2.4. Interim: media-ui 0.3.0, doc-render 0.1.4, pdf-ui 0.1.2 — 0.3.1/0.1.5/0.1.3 were published without `dist/`; move to 0.3.2/0.1.6/0.1.4 when Right confirms. Verified: `pnpm typecheck`, `pnpm test` (fail 0), `pnpm build`, `rightkit cargo check --workspace --all-targets`, `rightkit cargo test --workspace` all exit 0. No source changes needed. Installed-app acceptance not run. |
| 2 | `viewright-pdf` crate + `pdf_adapter.rs` → `rightkit-pdf` 0.2.0 | not started | 2026-10-11 | Prove parity on ViewRight PDF fixtures first; report gaps to Right, no fork. |
| 3 | `path_broker`, `binary_stream`, `stream_http`, `site_root`, `clipboard`, `setup_recovery`, `startup_cache`, `traffic_lights` → `rightkit-shell` 0.2.0 | blocked on publish | 2026-10-11 | Registry has shell 0.1.4; 0.2.0 is staged only. `engine` feature becomes opt-in. |
| 4 | `ocr_worker.rs` → `rightkit-ocr` worker; persistence migration/quarantine → `rightkit-db` | blocked on publish (ocr) | 2026-10-11 | Registry has ocr 0.1.2; 0.2.0 is staged only. db half unblocked after item 1. |
| 5 | Watcher debounce → `rightkit-watch`; license plumbing; front-end shell/theme/settings packages | not started | 2026-10-11 | watch 0.3.2 staged, 0.3.1 published. |

Stays in ViewRight (no RightKit owner): native PDFKit view, file associations, Rust updater.

Open RightKit asks:
- Resolved: use `right-release ownership --staged --app .` on a dirty checkout (advise-tier findings only on 2026-10-11).
- Open: republish of media-ui, doc-render, pdf-ui with `dist/`; CHANGELOG entries for legal-ui 0.2.0, rightkit-db 0.3.x, @rightkit/tauri 0.2.0.
