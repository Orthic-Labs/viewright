# RightKit adoption status

Source: `rightkit/docs/audits/fresh-2026-10-10/03-app-adoption.md` (ViewRight section). Baseline HEAD `27249b78`.

| # | Item | Status | Updated | Evidence / notes |
|---|---|---|---|---|
| 1 | Bump stale RightKit pins to published versions | done (source-verified) | 2026-10-11 | npm: legal-ui 0.2.0, tauri 0.2.0, qa-chrome 0.1.3, release 0.2.151, media-ui 0.3.2, doc-render 0.1.6, pdf-ui 0.1.4 (0.3.1/0.1.5/0.1.3 were published without `dist/`; skipped). cargo: db 0.3.2, shell 0.1.4, logs 0.2.0, tauri 0.1.2, secrets 0.1.2, http 0.2.4. No source changes needed. Follow-up in crate release: secrets 0.1.3, logs 0.2.1. Installed-app acceptance not run. |
| 2 | `viewright-pdf` crate + `pdf_adapter.rs` → `rightkit-pdf` 0.2.0 | done; Mac real-app evidence; Windows real-app blocked on harness | 2026-10-11 | Local crate deleted. Parity: 29 PDFs / 174 pages identical page graphs; 3,464/3,464 replacements identical; add-text and OCR-correction differ on 14 pages where `rightkit-pdf` is correct. Mac: `src-tauri/qa-e2e` scenario passes on a `qa-native` build (replace, add text, save, saved file re-inspected). Windows: dev build of `ebcf0feb` compiled and installed; the scenario reaches the legal gate, then `rightkit-control` devtools calls time out whenever a document is open (also with Markdown and with the old watcher, so not the port). Installed-package evidence is not available on either platform (RightKit ledger #56). |
| 3 | `path_broker`, `binary_stream`, `stream_http`, `site_root`, `clipboard`, `setup_recovery`, `startup_cache`, `traffic_lights` → `rightkit-shell` | waiting on `rightkit-shell` 0.3.0 | 2026-10-11 | 0.2.0 lacks site-root serving, per-type stream caps, `.ico`, a modular install, an exact recovery path and ViewRight's clipboard contract. Right is building all of these plus the nine authority tests upstream (ledger #44-#48). Local tests are deleted only after the version carrying them is published. |
| 4 | `ocr_worker.rs` → `rightkit-ocr` worker; persistence migration/quarantine → `rightkit-db` | waiting on `rightkit-ocr` 0.2.1 and `rightkit-db` 0.4.0 | 2026-10-11 | OCR: worker transport exists since 0.1.2, but parent pid/stage events, typed error kinds and a separate canary deadline arrive in 0.2.1; canary/busy/healthy logic stays local. DB: 0.4.0 adds import from ViewRight's `_migrations` table, quick-check on open feeding recovery, and configurable quarantine suffix/sidecar handling; without them existing installs would re-run migrations. |
| 5a | Watcher debounce → `rightkit-watch` `FileSetWatcher` | done (source-verified, pushed `2ccd71c9`) | 2026-10-11 | On pinned 0.3.1. Mac fmt/clippy/test and Windows clippy/test pass. Quiet 100 ms, deletions stay silent, grant gate via `PathBroker`. `watcher.rs` 293 → 194 lines. |
| 5b | License plumbing → `rightkit-license` / `@rightkit/license` 0.2.0 | waiting on 0.2.0 (publishes after Adrian's review) | 2026-10-11 | Lifecycle classification, anti-rollback clock and refresh-and-reanchor have no owner before 0.2.0. No partial removal: the apparent duplicate skew and shape checks are load-bearing on the expired path. |
| 5c | Front-end `app-shell`, `theme`, `settings-ui`, `platform-ui` | in progress | 2026-10-11 | Done (`ff11bf30`): `floatingPanelStyle` and the toast bus come from `@rightkit/platform-ui/headless` 0.2.1; full `pnpm test` green. Waiting on `platform-ui` 0.2.2 for `useFocusTrap`/`useModalDismiss` options (ledger #89). Next: `app-shell` 0.5.0 dialogs, context menu, palette and toast viewport through `className`/slots, each behind a visual comparison. Sidebar, tab strip and fused chrome stay in ViewRight by ruling. |

Candidate rows from the audit table, API-fit verdicts (2026-10-11):
- `site_root.rs` / `htmlInline.ts` / HTML CSP vs `rightkit-playback`, `rightkit-media`: no fit, nothing to migrate. ViewRight only serves HTML audio/video bytes with MIME types for the webview's own player; no FFmpeg, probe, transcode or native playback code exists in `src/` or `src-tauri/src/`.
- `ImageDocument.tsx` / `useAutoSave.ts` / image CSS vs `@rightkit/media-ui`: already adopted. The image document is media-ui's `ImageViewer` plus host adapters; no local crop, canvas-edit or export code remains outside PDF rasterization. `react-image-crop` stays as media-ui's peer dependency.

Stays in ViewRight (no RightKit owner): native PDFKit view, file associations, Rust updater.

Open RightKit asks:
- Open: Windows real-app QA: `rightkit-control` devtools calls time out once a document is open in the hidden WebView2; SSH-launched runs cannot host the window (a one-shot interactive scheduled task can); `rightkit-qa` does not create the known folders in the isolated home; the first click is lost. Reported 2026-10-11.
- Open: installed-package acceptance on both platforms waits on RightKit ledger #56.
- Open: `rightkit-pdf` marks text runs editable that it then refuses (`unsupported_encoding` for most real fonts; `text_overflow` for same-length edits on unmeasurable fonts). Present in the old engine too; per-file counts sent to Right.
- Resolved: use `right-release ownership --staged --app .` on a dirty checkout (advise-tier findings only on 2026-10-11).
- Resolved: media-ui, doc-render, pdf-ui republished with `dist/`.
- Open: `rightkit-pdf` inspect reports added text at the wrong position after an add-text on a page with a residual transform (re-inspect of `fed-annual.pdf` p1 gives baseline 720,-7200 for text rendered at 72,72).
- Open: CHANGELOG entries for legal-ui 0.2.0, rightkit-db 0.3.x, @rightkit/tauri 0.2.0.
- Local: `cargo fmt --check` fails on `src-tauri/src/commands/license.rs` at baseline (pre-existing, unrelated).
