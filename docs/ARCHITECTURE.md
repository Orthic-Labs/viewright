# ViewRight Architecture

Updated: 2026-07-16
Current tip: Run `git log -1 --oneline` to verify the working tip (pinned hashes go stale).
Stack: Tauri 2, Rust, React 19, TypeScript, Vite 8, SQLite, Qwik 2 SSR, RightApps, Hetzner, R2.

> ## ⚠️ RECONCILE — 8 DECISIONS NEEDED + 1 RESOLVED (blocker)
> The code and the docs still disagree on 8 things. Item 1 was resolved by propagating Adrian's locked color pair and adding a regression guard.
>
> | # | The doc says | The code actually does | Verdict | Proposed fix | Your call |
> |---|---|---|---|---|---|
> | 1 | **Brands.md LOCKED 2026-07-16:** ViewRight accent `#3FA3DE dark / #0C6AA5 light` — supersedes `#3B82F6/#0066F1` | App themes, embedded viewer fallbacks, DMG sources, instructions, and RightSites storefront sources now use the locked pair; `scripts/check-brand-contract.mjs` checks text and packaged icon pixels; signed Windows 0.1.13 built and inspected locally | **RESOLVED 2026-07-16** | Keep the brand contract in `pnpm verify`; rebuild the signed/notarized DMG from the aligned source on the Mac release lane | ✅ |
> | 2 | `docs/EIGENPAL_UPGRADE.md:33,41-43` promises `.github/workflows/eigenpal-currency.yml` (Mon 09:00 UTC weekly) | File does not exist; only `dependabot.yml` is in `.github/`. CLI `scripts/check-eigenpal-currency.mjs` does exist | **CODE-FELL-SHORT** | Either restore GH Actions schedule OR trim doc to manual `pnpm / node` scripts; drop "automated — never rely on memory" framing | ☐ |
> | 3 | 3 plans (app-decomp, sidebar-decomp, useDocuments-decomp, all 2026-07-02) promise named files: `AppProvider.tsx`, `AppShortcuts.tsx`, `AppChrome.tsx`, `useEditStore.ts`, `SidebarRecents/Filter/NavSection/TabsList` | None exist. Actual decomposition chose different boundaries: `sidebar/*` siblings; `useDocumentLoader/Saver/Watcher` instead of `useEditStore`; pub/sub merged into `useDocumentTabs` | **CODE-FELL-SHORT** (plan-implementation drift) | Add STATUS/Superseded header to each drifted plan OR move to `docs/archive/` as historical context | ☐ |
> | 4 | ProseMirror three-phase plan (36KB) names Phase 1B `MarkdownHybridEditor.tsx`, `pmMarkdownCommands.ts`, `pmMarkdownFind.ts`, `pmMarkdownPerf.test.tsx`, `pmMarkdownIme.test.tsx`; Phase 2/3 (DOCX bridge / HTML Visual Editor) | Only Phase 1A shipped: `markdownHybridSchema.ts` (camelCase ≠ `pmMarkdownSchema.ts`), `pmMarkdownSerialize.ts`, `pmMarkdownCorpus.test.ts`. `markdownHybridDefault` setting flag (line 330) does not exist | **CODE-FELL-SHORT** (1 of 3 phases) | Mark Phase 1A-only via STATUS header; move to `docs/archive/` if no further Hybrid Markdown work planned | ☐ |
> | 5 | Cold-mount plan (`docs/plans/2026-07-10-viewright-cold-mount-architecture.md:66`) names `markdownSchema.ts`, `markdownParseWorker.ts`, `markdownParseClient.ts` | None exist. 2026-07-16 perf release (commit 40cde11e) did different work (Rust async + `spawn_blocking`, per-keystroke debouncing, PDF search chunked + scan-once, DOCX find caching, lazy `fabric/react-image-crop`) | **SUPERSEDED-BY** (perf release commit 40cde11e did different work; plan should reflect actual deliverable) | Append STATUS header naming what shipped in 40cde11e vs deferred; archive if no instrumentation work planned | ☐ |
> | 6 | Polish plan `docs/plans/2026-06-24-app-website-design-polish-layer.md:88` promises root `DESIGN.md` + `pnpm preflight:site` script | Neither exists. Plan itself self-flags the gap (line 13) | **CODE-FELL-SHORT** | Append STATUS header; ship or archive | ☐ |
> | 7 | Edits render-isolation plan (`docs/plans/2026-06-19-edits-render-isolation.md:41`) promises `LIVE_EDITS`, `writeEditsLive`, `subscribeEdits`, `getEditSnapshot` API | 0 grep hits across `src/`. Actual edits system uses `writeEdits` handler inside `useDocuments` with no live-pub/sub API | **CODE-FELL-SHORT** | Append STATUS header; ship the API or archive | ☐ |
> | 8 | `docs/HTML_SECURITY_INVARIANTS.md` invariant: "release has no dev backdoor — F12 inspector not reachable in shipped binaries" | `src-tauri/Cargo.toml` ships `devtools` feature unconditionally (not behind `#[cfg(debug_assertions)]`); frontend F12 binding wired to `open_devtools`; release exposes WebView inspector (Sources/Console/Network/Application) | **CODE-FELL-SHORT** (security invariant violation; release-reachable) | Gate `devtools` behind `#[cfg(debug_assertions)]`; remove F12 binding in release builds | ☐ |
> | 9 | CSP rule: main renderer should run tight CSP; only the interactive-HTML iframe's view origin gets the relaxed policy | `src-tauri/tauri.conf.json:18` prod csp = `'unsafe-inline' + 'unsafe-eval' + 'wasm-unsafe-eval' + http: + https:` in `script-src` app-wide; `dangerousDisableAssetCspModification: [script-src, style-src]` | **CODE-FELL-SHORT** (CSP not split per-surface; main renderer inherits viewer permissive policy) | Split CSP per-surface: main renderer keeps `'self'` only; viewer frame keeps relaxed policy with explicit origin | ☐ |

ViewRight is a local-first desktop document app. The product principle is simple:
the user opens a file, the Rust backend grants exactly that file, and the React
renderer presents the right editing or viewing surface without gaining blanket
disk access.

## System Shape

```text
OS entry points / dialogs / drag-drop / recents
  -> Rust path broker and document commands
  -> brokered document token or stream token
  -> React app shell
  -> format-specific pane
  -> active-pane save/find/print handlers
```

Major layers:

| Layer | Owner | Responsibility |
|---|---|---|
| Desktop shell | Tauri and Rust | windows, menus, file associations, dialogs, commands |
| File authority | `src-tauri/src/path_broker.rs` | canonicalize and grant file access, stream binary files, reject arbitrary renderer paths |
| Document IO | `src-tauri/src/commands/document_io.rs`, `src-tauri/src/documents.rs` | classify, decode, read, write, backup-safe saves |
| Persistence | `src-tauri/src/persistence.rs` | recents, pinned files, session tabs, view state |
| Renderer bridge | `src/state/tauriBridge.ts` | typed frontend boundary for Tauri commands |
| App shell | `src/app/*` | tabs, sidebar, command palette, settings, session restore |
| Format panes | `src/documents/*` | Markdown, TXT/source, HTML, PDF, DOCX, image, web preview |
| Site/server | RightApps, R2, Hetzner (site source NOT in this repo) | Qwik SSR marketing site on Hetzner (PM2, `~/sites/viewright/qwik` — lives on the box, not this repo); checkout redirects; license/update authority via RightApps API; installer/update artifacts on R2; Cloudflare = DNS/proxy/CDN in front of Hetzner |

## File Authority

The renderer should not manufacture file access.

Allowed entry points:

- native open/save dialogs
- drag and drop
- OS file association and cold launch
- second-instance file handoff
- recents and pinned files
- same-folder image paging after the active image is granted
- HTML relative links/assets after folder containment checks
- explicit user-provided local paths (Open URL dialog input, open-from-clipboard paste) via `open_linked_document`
- re-granting a path ViewRight itself just wrote (save-as, duplicate, DOCX save-as) via `regrant_saved_target`

Security invariants:

- The renderer receives opaque broker grants, not arbitrary authority. There is no generic "grant any existing path" command; grants are minted only through purpose-scoped Rust commands (`src-tauri/src/commands/dialogs.rs`) that each state their own precondition:
  - `open_linked_document(from, target)` — when `from` is present it must already be a granted path (anchors the new grant to an existing one, e.g. a link resolved from an open document); when `from` is absent, `target` is a path the user explicitly typed or pasted into a ViewRight-owned surface, the same trust level as a native open-dialog result.
  - `regrant_saved_target(path)` — refuses any path outside the last few paths written by `write_document`/`write_document_base64` (tracked in a small ring on `PathBroker`), so it cannot be used to grant an arbitrary file.
- Binary documents are served through revocable `viewright-stream` tokens.
- Unsupported binaries are rejected cleanly.
- Local HTML relative access is folder-confined.
- Explicit web navigation is allowlisted to `http` and `https` and opens in ViewRight web tabs by default; `mailto` and the right-click "open in browser" escape hatch route through the OS opener.
- Interactive HTML may run scripts, but it runs in an opaque-origin sandbox and never has same-origin access to the app.
- The Tauri capability boundary (`src-tauri/capabilities/default.json`) enumerates core/window/updater/http plugin permissions only — Tauri 2.11.x has no mechanism to scope the app's own `#[tauri::command]`s per-capability (that boundary is entirely the `generate_handler!` registration list in `lib.rs` plus each command's own broker checks above); nothing was added there that would not actually restrict anything.

## App Shell

The shell is tab-first:

- open tabs remain mounted for fast switching
- inactive panes are hidden with `visibility:hidden` so WebView2 iframes do not reload
- on Windows, a minimized/hidden window schedules WebView2 `TrySuspend()` after an idle delay; restore/focus cancels the timer and calls `Resume()`. Rust-side file watching, session state, single-instance handoff, and other native services continue independently.
- save, print, find, and global key handlers are active-pane scoped
- session restore brings back file-backed tabs across relaunches
- unsaved drafts and close prompts protect local edits
- collapsed-sidebar close controls are hover-scoped, not sticky: closing an inactive tab leaves the
  active document visible, closing the active tab clears `activePath` and shows the empty state, and the
  overhanging close X hides after every close instead of re-anchoring to another tab

The command palette, menus, sidebar, and settings are shell features. Format panes register their current capabilities upward instead of letting the shell guess what can be saved, printed, searched, or switched.

## Format Surfaces

| Format | Surface | Engine |
|---|---|---|
| TXT and code-like text | source editor | CodeMirror 6 |
| Markdown/MDX | preview plus source | unified/remark, custom semantic detectors, CodeMirror |
| HTML | interactive preview, safe preview, source drawer | sandboxed iframe, DOMPurify, CodeMirror |
| loopback URL | dev preview | sandboxed iframe plus device-width chrome |
| PDF | read-only viewer | pdf.js plus decoder WASM served at `/pdfjs/` |
| DOCX | editable document surface | vendored Eigenpal DOCX editor and ProseMirror |
| images | viewer/editor | browser decoding plus Fabric-based editing |

## Search Architecture

Search is provider-based. The shared Find bar talks to whichever provider the active surface registers.

| Surface | Find | Replace |
|---|---:|---:|
| TXT, Markdown source, HTML source | yes | yes |
| Markdown preview | yes | no |
| HTML interactive/safe preview | yes | no |
| PDF | yes | no |
| DOCX | yes | yes |

Cross-document search runs across mounted open tabs. Regex and filesystem-wide search are not built.

## Licensing And Updates

The app is free with all features. A license unlocks lifetime access to the paid update stream.

Production server authority lives in the Qwik SSR site and RightApps backend on Hetzner:

| Endpoint | Purpose |
|---|---|
| `POST /v1/licenses/activate` | exchange a `VR-...` key for an activation token |
| `POST /api/licenses/deactivate` | release a device activation through the RightApps backend |
| `GET /releases/latest.json` | token-gated Tauri updater manifest |
| `https://store.viewright.cc/checkout?sku=...` | RightApps checkout and Stripe payment flow |
| RightApps admin API | license issuance and release registration |

Live route authority:

- The production marketing site (content, pricing, downloads, legal pages, documentation, changelog
  and comparison pages) is Qwik SSR source living on Hetzner at `~/sites/viewright/qwik` — **not** in
  this repo; there is no `qwik/` directory here. It is served by PM2. Cloudflare provides DNS/proxy/CDN
  in front of Hetzner — not Cloudflare Pages hosting.
- `/checkout/` on `viewright.cc` redirects to `store.viewright.cc/checkout`, preserving the selected SKU when possible.
- `site/` is a legacy static snapshot only. Do not treat it as production evidence.
- `functions/` — these are standalone Cloudflare Worker functions (NOT Cloudflare Pages site hosting,
  which has been removed). The per-app license Workers (`functions/api/licenses/`) have been deleted
  from this repo — they were superseded by the unified RightApps API on Hetzner. Remaining:
  `functions/releases/latest.json.ts` is the Tauri updater thin-proxy still called at
  `viewright.cc/releases/latest.json` (legacy compatibility; decommission after old installed app
  versions age out). `functions/api/checkout/intent.ts` is the pre-RightApps checkout-intent proxy
  (legacy; superseded). `functions/_lib/` provides shared CORS/rate-limit helpers. Do not add new
  license or checkout authority to `functions/`.

Activation tokens are stored in the OS keyring. The installed app keeps working forever without a token; the token only gates the paid updater manifest.

Remaining release/revenue gates:

- smoke-test the live RightApps checkout, webhook, key email and activation path
- publish the first signed paid-release manifest through RightApps
- keep Windows installer signing evidence current before public release claims

## Release Architecture

Packaging targets:

- Windows: NSIS installer, Start menu shortcut, file associations, and per-association document icons registered through the post-install hook
- macOS: `.app` and `.dmg` with matching document icons declared through merged `CFBundleDocumentTypes`; signed/notarized local builds work, but broader native release dogfood is still required before broad public rollout
- Linux: AppImage and deb builds

The canonical local release/audit gate is `pnpm verify`: TypeScript, Vitest, named regression guards, Vite build, site preflight, Rust fmt/check/test/clippy, and production dependency audit. Counts move; re-run it before release claims.

## Platform Strategy

ViewRight should remain one app on `main`, not separate Windows and Mac products.

Shared code:

- React shell, panes, settings, themes
- Markdown/TXT/HTML/PDF/DOCX/image logic where browser APIs are portable
- Rust broker, document IO, persistence, and update/license commands

Platform adapters:

- Windows: WebView2 DevTools/context menus, NSIS, Registry/file association behavior, Windows clipboard formats
- macOS: WKWebView behavior, Finder associations, NSPasteboard, app menu conventions, Developer ID signing/notarization

## Known Gaps

- PDF is read-only; annotation and form editing are not built.
- DOCX editing is functional but still needs broad real-Word fidelity testing.
- macOS signed/notarized local builds are working, but broader native release validation is still pending.
- Regex find and filesystem-wide search are not built.
- Public benchmark numbers are Windows-only until the same methodology is run elsewhere.

---

## Phase 2 — Verified Facts (audit pass 2026-07-15 @ 23369db4)

Blueprint Phase 1 + Phase 2 ran against commit `23369db4`. 21/22 deterministic checks ran (lint/types/build/secrets/CVE/cargo-audit/sast all clean — Quality Gate ✅ CLEAN). 7 reasoning lenses produced **52 findings** (18 high, 20 medium, 6 low, 0 critical). Detail: `.audit/2026-07-15T23-48-46-104Z/audit-report.md`. Decomposition review: 8 runtime candidates assessed — 7 `not-needed`, 1 `confirmed` (`vr-arch-decomp-updateLicense`, complete architect target design on disk).

### Verified-stable claims (no drift)

- **Tanker wordmark** — `SidebarExpandedPanel.tsx:196` renders `[font-family:var(--font-wordmark)]` where `--font-wordmark` = Tanker (`src/styles/index.css:22`); `.woff2` (19236 bytes) + `@font-face` declared; `.vr-chrome` rule at `index.css:174+` keeps chrome color theme-safe (no per-half accent). DMG installer background carries branded ViewRight wordmark in Tanker with "Right" in accent on cream.
- **Pricing LOCKED 2026-06-28** — Personal $39 ($29 founders, 3 devices) + Household $59 ($39 founders, 5 devices); checkout = RightApps on Hetzner; lifetime updates. Pricing structure lives in Qwik on Hetzner, not this repo.
- **Version 0.1.12** — `package.json:3` + `src-tauri/tauri.conf.json:4` consistent; state.md 2026-07-16 records Windows patch publish (commit 40cde11e + verifier-shipped Windows MSI). No stale version drift.
- **Updater endpoint** — `api.spoares.com/v1/apps/viewright/releases/latest.json?platform={{target}}` is canonical (RightApps-hosted, ACTIVE). `viewright.cc/releases/latest.json` is the legacy thin proxy being decommissioned.
- **Right Suite update tier routing** — patch|update tier routing matches `D:/Claude/docs/RIGHT-SUITE-RELEASE-PIPELINE.md` canonical; no drift.
- **Suite minisign updater key** — id `29395F9FF466261D` shared across all Right Suite apps; pinned in `src-tauri/tauri.conf.json:40`. Rotation gated on Adrian's explicit approval.

### Top-15 triage (severity-ordered, from this audit pass)

| # | ID | Tier | Headline | File |
|---|---|---|---|---|
| 1 | vr-sec-001 | GUIDED | Tauri devtools enabled in release (F12 → inspector reachable) | src-tauri/Cargo.toml + src-tauri/commands/external.rs:14 |
| 2 | vr-sec-002 | GUIDED | Prod CSP `unsafe-inline`/`unsafe-eval`/`http(s)` app-wide | src-tauri/tauri.conf.json:18 |
| 3 | FIND-1 | GUIDED | Same CSP wildcards flagged from release-readiness lens | src-tauri/tauri.conf.json:18 |
| 4 | vr-correctness-001 | GUIDED | Blocking file dialog stalls tokio worker | src-tauri/src/commands/dialogs.rs:63 |
| 5 | vr-correctness-002 | GUIDED | TOCTOU race in macOS traffic-light default-origin | src-tauri/src/traffic_lights.rs:76 |
| 6 | PERF-001 | GUIDED | findBarEl rebuilt every App render → defeats active-pane memo | src/app/useSearchController.tsx:78 |
| 7 | PERF-002 | AUTO | openFind/openFindAll unstable callbacks break memo(Sidebar) | src/app/useSearchController.tsx:55 |
| 8 | vr-arch-decomp-updateLicense | MANUAL | Decompose updateLicense.ts into 4 files | src/state/updateLicense.ts |
| 9 | vr-min-001 | AUTO | Delete `functions/releases/latest.json.ts` (dead thin-proxy) | functions/releases/latest.json.ts |
| 10 | vr-min-002 | AUTO | Delete `scripts/publish-r2-release.mjs` (forbidden release contract) | scripts/publish-r2-release.mjs |
| 11 | DD-001 | RESOLVED | VR active tokens now use locked `#0C6AA5/#3FA3DE`; the brand contract rejects retired values and validates app/file-type icon pixels | scripts/check-brand-contract.mjs, src/styles/index.css, src/settings/themes.ts |
| 12 | DD-002 | GUIDED | EIGENPAL_UPGRADE.md promises GH Actions workflow that doesn't exist | docs/EIGENPAL_UPGRADE.md:33 |
| 13 | DD-003 | GUIDED | Three 2026-07-02 decomp plans drifted (named files never shipped) | docs/plans/2026-07-02-{app,sidebar,useDocuments}-decomposition.md |
| 14 | DD-004 | GUIDED | ProseMirror three-phase plan: only Phase 1A shipped | docs/plans/2026-06-26-prosemirror-three-phase-editor.md |
| 15 | FIND-2 | GUIDED | Patch-tier RightApps registration is unimplemented (no-op on `tier='patch'`) | scripts/publish-r2-release.mjs:144 |

### Coverage Gaps (material; hand off to /architect)

| Flow | Status | Impact | Existing primitives |
|---|---|---|---|
| PDF annotations + form filling | missing | high | read-only PdfViewer; ViewMeta rotation persistence |
| Rust test skew (34 src-tauri files vs 1 test file, zero fns) | missing | high | mockall for OS boundaries; cargo test infrastructure |
| Schema migrations / PII purge for session_tabs + recent_files + diagnostics | missing | high | SQLite via rusqlite; vrClearDiagnostics manual path |
| Tauri devtools shipped in release builds | covered-wrongly | high | #[cfg(debug_assertions)] gate pattern in Tauri 2 docs |
| Production CSP not split per-surface | partial | high | Tauri CSP plugin supports per-surface CSP |
| DB corruption falls back to in-memory silently (vr-sec-004) | partial | high | integrity_check + Db::open_in_memory; rename-to-corrupt + banner not present |
| Regex find + filesystem-wide search | missing | med | open-tab FindBar; literal matcher |
| Markdown hybrid (ProseMirror) editor UI + default flip | missing | med | Phase 1A0 serializer shipped |
| Config / .env.example + schema validator | missing | med | tauri.conf.json sole env surface |
| Large-file streaming / worker offload for DOCX/PDF/text | missing | med | App-level keep-alive + rAF×2 deferred mount |
| Updater endpoint divergence (api.spoares.com active vs viewright.cc legacy thin proxy) | partial | med | two manifest URLs both wired; legacy marked for decommission |
| First-run wizard / sample docs | missing | low | EmptyState text + ? help shortcut |
| EigenPal currency scheduled CI gate | missing | low | scripts/check-eigenpal-currency.mjs CLI exists |
| Hosted CI build/test/scan gates | missing | med | (CLAUDE.md:84 — hosted CI forbidden; local pnpm verify is authoritative) |
| DOCX fidelity corpus coverage (advanced formatting) | partial | med | vendor/docx-editor/; scripts/check-docx-fidelity.mjs |

### Decomposition verdicts (Phase 2 lens, all 8 runtime candidates)

| File | LOC | Verdict | Rationale |
|---|---|---|---|
| src/app/App.tsx | 924 | not-needed | Cohesive shell composing 8 focused hooks; ref-based memoization intentionally clustered; JSX ~27% + stable-callback wiring ~60% |
| src/documents/html/HtmlDocument.tsx | 629 | not-needed | Already-orchestrator; useHtmlNavigation/useHtmlPreviewFind/useHtmlDocumentBridge + HtmlDocumentView/Source/Edit already extracted |
| src/app/useDocuments.ts | 620 | not-needed | Docstring L52-59 self-describes "wires the pieces together"; 3 stable-ref-forwarding cycles are explicit cycle-breakers |
| src/state/tauriBridge.ts | 510 | not-needed | Deliberate typed wrapper registry; 38 invoke() wrappers mirror src-tauri commands.rs |
| **src/state/updateLicense.ts** | **574** | **CONFIRMED** | 4 orthogonal concerns + module-scoped pendingUpdateClient/pendingExternalUpdateUrl; full decompose plan at `.audit/2026-07-15T23-48-46-104Z/architect/vr-arch-decomp-updateLicense.md` |
| src/app/DocActionBar.tsx | 407 | not-needed | Cohesive chrome layer; 8 UI primitives 30-100 LOC each; no shared state |
| src/documents/pdf/PdfViewer.tsx | 401 | not-needed | Orchestrator glue; 3 valuable patterns intentionally clustered (committedQuery dep exclusion, rAF ResizeObserver, mixed-orientation page-sizes reset) |
| src-tauri/src/commands/clipboard.rs | 408 | not-needed | Single Tauri command + per-platform source pair; 3 unsafe blocks untested (vr-sec-003) — testability gap not decomposition gap |

### Security posture (synthesis: tier=C)

- **Positives:** Ed25519 license pubkey pinned + keyring storage; tier-locked contract (patch|update); token-gated path-broker streaming; opaque-origin interactive HTML sandbox asserted by test (HtmlDocument.test.tsx:84-89); Shiki + KaTeX + Mermaid + HtmlViewer all DOMPurify.sanitize-wrapped; HTML postMessage bridge uses origin check; license-gate Worker enforces appKey prefix + Ed25519 signature; one shared Right Suite minisign updater key id 29395F9FF466261D; atomic rollback + watcher + keyring + conflict dialog cover crash + external edit + license loss.
- **Negatives:** vr-sec-001 HIGH (devtools-in-release), vr-sec-002 MEDIUM (CSP not split), vr-sec-003 MEDIUM (3 unsafe clipboard blocks untested), vr-sec-004 MEDIUM (silent DB corruption fallback), vr-sec-005 LOW (CORS * on viewright-stream://). 34 src-tauri files vs 1 test file with 0 fns — entire Rust surface effectively untested at integration level.
- **Open inventory (NOT-SCANNED):** NSIS installer hooks; DOCX zip-bomb handling; macOS hardened-runtime entitlements.

### OKF bundle (mandatory Phase-2 close)

`.agent/okf/` — Open Knowledge Format bundle emitted by `py -3.11 D:/Claude/tools/lib/skill_emit.py blueprint .` (5 concepts / 66 files / dimensions: architecture, interfaces, health, security, solid). Ingested into the memory engine for recall. The JSON at `.agent/understanding.json` stays the structured source; this Markdown stays the human-facing uncompressed doc.

### Blueprint graph (Phase 1)

`.blueprint/manifest.json` (canonical machine entry point) + `.agent/graph/manifest.json` (provider `blueprint-static`, generation `sha256:41cede3a95f82dc35b7f233df10795f876a4b1f4848ad4f54f980ec694c082f8`). Doctor reports `degraded` (honest about 6 unsupported extensions: mdx/tiff/icns/editorconfig/gitattributes); graph fresh; provider coverage: lexical deterministic (JS/TS/TSX/RS/Python/SQL/GraphQL/NSIS/Bash/PowerShell/VBS).
