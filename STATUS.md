# RightKit adoption status

Source: `rightkit/docs/audits/fresh-2026-10-10/03-app-adoption.md` (ViewRight section). Baseline HEAD `27249b78`.

| # | Item | Status | Updated | Evidence / notes |
|---|---|---|---|---|
| 1 | Bump stale RightKit pins to published versions | done (source-verified) | 2026-10-11 | npm: legal-ui 0.2.0, tauri 0.2.0, qa-chrome 0.1.3, release 0.2.151, media-ui 0.3.2, doc-render 0.1.6, pdf-ui 0.1.4 (0.3.1/0.1.5/0.1.3 were published without `dist/`; skipped). cargo: db 0.3.2, shell 0.1.4, logs 0.2.0, tauri 0.1.2, secrets 0.1.2, http 0.2.4. No source changes needed. Follow-up in crate release: secrets 0.1.3, logs 0.2.1. Installed-app acceptance not run. |
| 2 | `viewright-pdf` crate + `pdf_adapter.rs` → `rightkit-pdf` 0.2.0 | done (source-verified) | 2026-10-11 | Local crate deleted; adapter kept as the Tauri/PathBroker wiring (unchanged API). Parity: 29 PDFs / 174 pages identical page graphs; 3,464/3,464 replacements identical; add-text and OCR-correction differ on 14 pages where `rightkit-pdf` is correct and the local engine drew off-page. Details in `docs/TESTING.md`. Installed-app PDF edit acceptance on Mac and Windows still owed. |
| 3 | `path_broker`, `binary_stream`, `stream_http`, `site_root`, `clipboard`, `setup_recovery`, `startup_cache`, `traffic_lights` → `rightkit-shell` 0.2.0 | blocked on publish | 2026-10-11 | Registry has shell 0.1.4; 0.2.0 is staged only. `engine` feature becomes opt-in. |
| 4 | `ocr_worker.rs` → `rightkit-ocr` worker; persistence migration/quarantine → `rightkit-db` | blocked on publish (ocr) | 2026-10-11 | Registry has ocr 0.1.2; 0.2.0 is staged only. db half unblocked after item 1. |
| 5 | Watcher debounce → `rightkit-watch`; license plumbing; front-end shell/theme/settings packages | not started | 2026-10-11 | watch 0.3.2 staged, 0.3.1 published. |

Candidate rows from the audit table, API-fit verdicts (2026-10-11):
- `site_root.rs` / `htmlInline.ts` / HTML CSP vs `rightkit-playback`, `rightkit-media`: no fit, nothing to migrate. ViewRight only serves HTML audio/video bytes with MIME types for the webview's own player; no FFmpeg, probe, transcode or native playback code exists in `src/` or `src-tauri/src/`.
- `ImageDocument.tsx` / `useAutoSave.ts` / image CSS vs `@rightkit/media-ui`: already adopted. The image document is media-ui's `ImageViewer` plus host adapters; no local crop, canvas-edit or export code remains outside PDF rasterization. `react-image-crop` stays as media-ui's peer dependency.

Stays in ViewRight (no RightKit owner): native PDFKit view, file associations, Rust updater.

Open RightKit asks:
- Resolved: use `right-release ownership --staged --app .` on a dirty checkout (advise-tier findings only on 2026-10-11).
- Resolved: media-ui, doc-render, pdf-ui republished with `dist/`.
- Open: `rightkit-pdf` inspect reports added text at the wrong position after an add-text on a page with a residual transform (re-inspect of `fed-annual.pdf` p1 gives baseline 720,-7200 for text rendered at 72,72).
- Open: CHANGELOG entries for legal-ui 0.2.0, rightkit-db 0.3.x, @rightkit/tauri 0.2.0.
- Local: `cargo fmt --check` fails on `src-tauri/src/commands/license.rs` at baseline (pre-existing, unrelated).
