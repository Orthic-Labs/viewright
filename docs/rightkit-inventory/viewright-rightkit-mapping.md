# ViewRight: RightKit mapping

Repo `viewright` at `dcb9bd6` (main). Generated 2026-11-01. Every tracked code file (Rust, TS/JS, Swift, Kotlin, Python, shell, CSS/HTML, TOML, SQL) is assigned to exactly one target. Full per-file list: [`viewright-rightkit-files.json`](viewright-rightkit-files.json).

Package names are final, after cross-app merging (see master plan in RightKit `docs/audits/2026-11-01-rightkit-package-master-plan.md`).

## Summary

| Action | Meaning | Files | Lines |
|---|---|---:|---:|
| NEW | new RightKit package (or new piece of one) | 480 | 112,549 |
| EXTEND | existing RightKit package gains this | 77 | 18,857 |
| ADOPT | RightKit already ships it; delete app copy & use owner | 34 | 29,910 |
| VENDOR-OWN | vendored 3rd-party: own/rewrite in RightKit | 1,037 | 171,356 |
| DROP | delete | 145 | 51,240 |
| SHELL | thin app composition that stays in app | 13 | 1,630 |
| CONFIG | app manifest/config that stays | 148 | 2,198 |
| NOTCODE | docs/data, not code | 9 | 6,654 |
| **Total** | | **1,943** | **394,394** |

Code leaving the app (NEW + EXTEND + ADOPT + LEGION + vendor + DROP): **383,912 lines**. Staying as app shell/config: **3,828 lines** (0% of code).

## Mapping table

| RightKit target | Kind | Action | What moves | Files | Lines | Where (sample) |
|---|---|---|---|---:|---:|---|
| `@rightkit/config` | npm | NEW | shared presets | 2 | 304 | `./` |
| `@rightkit/document-workspace` | npm | NEW | multi-format document workspace: tabs & panes, drafts, autosave, external-change watcher, find & cross-doc search, command palette, explorer/library sidebar, print pipeline, zoom, plain-text editor | 167 | 29,007 | `src/app/`, `src/app/shell/`, `src/app/sidebar/` +7 dirs |
| `@rightkit/document-workspace` | npm | NEW | workspace e2e journeys | 50 | 20,088 | `scripts/` |
| `@rightkit/document-workspace` | npm | NEW | workspace styles | 3 | 2,164 | `src/styles/` |
| `@rightkit/docx-editor` | npm | NEW | DOCX view/edit integration | 13 | 1,834 | `src/documents/docx/` |
| `@rightkit/docx-editor` | npm | NEW | e2e tests | 5 | 1,751 | `scripts/`, `scripts/lib/` |
| `@rightkit/html-editor` | npm | NEW | HTML document view/authoring: sandboxed session, blocks, site-root resources | 61 | 15,898 | `src/documents/html/`, `src/documents/html/blocks/` |
| `@rightkit/html-editor` | npm | NEW | e2e tests | 5 | 3,563 | `scripts/` |
| `@rightkit/markdown-editor` | npm | NEW | markdown/MDX hybrid editor: projection, block & inline editing (code, math, mermaid, tables), citations, references, properties, export, safe HTML | 143 | 27,905 | `src/documents/markdown/`, `src/documents/markdown/analysis/`, `src/documents/markdown/assets/` +25 dirs |
| `@rightkit/markdown-editor` | npm | NEW | e2e tests | 12 | 3,945 | `scripts/` |
| `@rightkit/waitlist-worker` | npm | NEW | Cloudflare waitlist worker | 2 | 218 | `workers/waitlist/`, `workers/waitlist/src/` |
| `rightkit-bench` | crate | NEW | association & PDF bench matrices | 6 | 2,469 | `scripts/` |
| `rightkit-bench` | crate | NEW | PDF perf bench | 1 | 256 | `src-tauri/src/` |
| `rightkit-document-workspace` | crate | NEW | Rust side of document workspace: recent files & pins DB, explorer listing, markdown index/resource inspection, document IO | 10 | 3,147 | `src-tauri/src/`, `src-tauri/src/commands/` |
| `@rightkit/pdf-ui` | npm | EXTEND | PDF editor UI: annotate, text edit, OCR overlay, page ops | 38 | 10,411 | `src/documents/pdf/` |
| `@rightkit/qa` | npm | EXTEND | QA browser helpers & tooling | 8 | 3,187 | `scripts/`, `scripts/lib/` |
| `@rightkit/settings-ui` | npm | EXTEND | document/editor settings sections | 20 | 2,684 | `src/settings/`, `src/settings/sections/` |
| `@rightkit/theme` | npm | EXTEND | brand contract check | 1 | 290 | `scripts/` |
| `rightkit-docs` | crate | EXTEND | document format classification table | 2 | 695 | `src-tauri/src/` |
| `rightkit-tauri-shell` | crate | EXTEND | path-grant broker, site-root & preview custom protocols, range-streamed binary reads, contained HTML assets | 8 | 1,590 | `src-tauri/src/`, `src-tauri/src/commands/`, `src-tauri/src/path_broker/` |
| `@rightkit/legal` | npm | ADOPT | generated third-party notices | 3 | 24,467 | `legal/`, `legal/third-party/` |
| `@rightkit/legal` | npm | ADOPT | legal contract check | 1 | 312 | `scripts/` |
| `@rightkit/platform-ui` | npm | ADOPT | platform shim & test setup | 3 | 160 | `src/`, `src/shims/`, `src/test/` |
| `rightkit-file-watch` | crate | ADOPT | debounced document watcher | 1 | 205 | `src-tauri/src/` |
| `rightkit-license` | crate | ADOPT | licence host | 1 | 320 | `src-tauri/src/` |
| `rightkit-logs` | crate | ADOPT | diagnostics | 1 | 166 | `src-tauri/src/` |
| `rightkit-ocr` | crate | ADOPT | OCR worker | 3 | 401 | `src-tauri/src/`, `src-tauri/src/commands/` |
| `rightkit-pdf` | crate | ADOPT | PDF editor adapter & font catalog | 3 | 503 | `src-tauri/src/`, `src-tauri/src/commands/` |
| `rightkit-qa` | crate | ADOPT | native e2e | 7 | 2,269 | `src-tauri/qa-e2e/`, `src-tauri/qa-e2e/fixtures/`, `src-tauri/qa-e2e/tests/` +1 dirs |
| `rightkit-tauri-shell` | crate | ADOPT | menu, context menu, window buttons, WebView2 env, single instance, associations, print preview | 11 | 1,107 | `src-tauri/src/`, `src-tauri/src/commands/` |
| `@rightkit/docx-editor` | npm | VENDOR-OWN | vendored DOCX editor (core + react): own & trim in RightKit | 1037 | 171,356 | `vendor/docx-editor/packages/core/dist/`, `vendor/docx-editor/packages/core/dist/agent/`, `vendor/docx-editor/packages/core/dist/docx/` +88 dirs |
| `none` | other | DROP | vendored docx-editor agent & i18n packages not needed (use @rightkit/i18n) | 145 | 51,240 | `vendor/docx-editor/packages/agents/dist/`, `vendor/docx-editor/packages/agents/dist/ai-sdk/`, `vendor/docx-editor/packages/agents/dist/vue/` +13 dirs |
| `app-shell` | other | SHELL | tauri entry & command registry | 11 | 1,570 | `src-tauri/`, `src-tauri/.cargo/`, `src-tauri/icons/` +3 dirs |
| `app-shell` | other | SHELL | app entry | 2 | 60 | `src/` |
| `app-shell` | other | CONFIG | tauri autogenerated permissions | 137 | 1,507 | `src-tauri/permissions/autogenerated/` |
| `app-shell` | other | CONFIG | app manifests | 11 | 691 | `./`, `functions/_lib/`, `functions/api/checkout/` +4 dirs |
| `none` | other | NOTCODE | documentation pages | 5 | 3,940 | `docs/design/`, `docs/dogfood/` |
| `none` | other | NOTCODE | handoff pages | 4 | 2,714 | `tasks/handoffs/2026-10-11/next-snapshot/qa-adapter/`, `tasks/handoffs/2026-10-12/pdf-neighbour-text/` |

## What stays in the app (SHELL)

Entry points, command tables & app-specific wiring over RightKit packages. Largest files:

| File | Lines |
|---|---:|
| `src-tauri/src/lib.rs` | 652 |
| `src-tauri/icons/make_filetype_icons.py` | 263 |
| `src-tauri/build.rs` | 221 |
| `src-tauri/Cargo.toml` | 160 |
| `src-tauri/icons/make_icon.py` | 136 |
| `src/main.tsx` | 52 |
| `src-tauri/deny.toml` | 48 |
| `src-tauri/src/commands.rs` | 36 |
| `src-tauri/migrations/0001_init.sql` | 26 |
| `src-tauri/src/commands/common.rs` | 10 |
| `src-tauri/src/main.rs` | 10 |
| `src-tauri/.cargo/audit.toml` | 8 |
| `src/vite-env.d.ts` | 8 |
