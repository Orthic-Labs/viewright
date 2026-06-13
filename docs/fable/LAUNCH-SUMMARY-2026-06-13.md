# ViewRight — Launch Summary (2026-06-13)

The single status snapshot. What shipped, the performance assessment (build / pending / N-A), signing
status, locked decisions, and the human gates left. Companions: [LAUNCH-CHECKLIST.md](../LAUNCH-CHECKLIST.md)
(ops sequence), [GO-TO-MARKET.md](GO-TO-MARKET.md) (marketing playbook), [BENCHMARK.md](../BENCHMARK.md),
[LICENSE-SERVER.md](../LICENSE-SERVER.md), [SIGNING.md](../SIGNING.md).

---

## 1. Shipped this session (live + committed)

| Area | State |
|---|---|
| **Site** | Live on viewright.cc — mobile overflow fixed, privacy page truthful (Cloudflare Worker/KV), blog de-Googled + reskinned to `#0066F1`, SEO leak removed, favicon + OG + theme-color. |
| **License/update server** | **LIVE** — Pages Functions: `/api/licenses/activate` (seat enforcement), `/deactivate`, `/issue` (SellRight→server, secret-gated), `/releases/latest.json` (token-gated Tauri manifest). KV `LICENSES`. Proven end-to-end. |
| **App licensing/update** | Best-practice pass done: two-step check→install (no auto-install on check), keyring-backed durable device id, device-limit copy, no sticky-failed license, raw key never on the wire. |
| **Installer** | Fresh on-brand build: `ViewRight_0.1.0_x64-setup.exe`, **7.2 MB**, SHA-256 `CE7111F43BE8E54CC6D1E7AEA760347AB85BF09338C63F2202C71E92DB46E8C7`. |
| **Benchmark** | Measured ([BENCHMARK.md](../BENCHMARK.md)) — honest result: win is download size + breadth + local-first, RAM is Chromium-class (comparable). |
| **Content pack** | README, Show HN, Product Hunt, 5 social posts, blog draft, footprint graphic, hero — brand-locked, no fabrication. |
| **Pricing** | LOCKED (see §4). |
| **Signing** | Docs complete (§3). |
| **Gate** | tsc clean · 326 vitest · 56 cargo · clippy `-D warnings` clean · vite build clean. |

---

## 2. Performance assessment — the 4 candidates

Verified against the actual code 2026-06-13. Verdicts are honest: most do not apply to a document app
whose bottleneck is the WebView2/Chromium engine, not the (thin) Rust core.

| Candidate | Finding in ViewRight | Verdict |
|---|---|---|
| **SIMD (NEON/AVX) for embedding scoring** | No embedding / vector / cosine / SIMD code exists. ViewRight has no ML/vector workload — that is the separate TurboQuant/memory project, not this app. | **N/A — not built.** Nothing to vectorize. Revisit only if a vector/fuzzy ranking workload is ever added. |
| **Release-profile tuning (LTO, codegen-units=1, target-cpu, PGO)** | `src-tauri/Cargo.toml [profile.release]` already: `lto=true`, `codegen-units=1`, `opt-level="s"`, `panic="abort"`. | **Already done.** Remaining knobs rejected: `target-cpu=native` breaks distribution (crashes on older CPUs); PGO is low-payoff because the Rust core is thin and the runtime cost is WebView2/Chromium (PGO can't reach it); `opt-level=3` trades the 7.2 MB story for speed the app isn't bottlenecked on. |
| **Parallelism (Rayon) for search/scan** | No `rayon` dependency. No filesystem-wide search/scan exists. The only `read_dir` loops are tiny (one folder of sibling images, temp-file sweeps). "Already used for tool batching" refers to another project, not ViewRight. | **N/A now — not built.** Becomes worth it only if/when indexed filesystem-wide search is built (a roadmap feature). At that point, parallel scan + ranking is the right place for Rayon. |
| **Frontend render perf (App.tsx monolith → Zustand)** | App.tsx has **9 `useState`** (not ~40) across 693 lines; state is already decomposed into focused hooks (`useDocumentTabs` / `useViewState` / `useDocuments` / `useSearchController`) — the audit rated that split a *strength*. `zustand` not installed. | **PENDING (post-launch).** A full Zustand rewrite is high regression risk for modest gain and the "~40 useState monolith" premise is overstated. The real, *contained* wins (below) beat a rewrite. |

**The real frontend perf work (recommended post-launch, contained — not a rewrite):**
- Fix cross-document search rebuilding its provider on every keystroke (`useSearchController` keys its effect on `openDocs`, a new array ref per edit — narrow to a stable path-set key). Audit-flagged, contained, the single highest-value re-render fix.
- Targeted `React.memo` / `useMemo` on the hottest prop-drilled children, guided by a React-profiler pass — surgical, low-risk, measurable.
- Only after those, evaluate whether a store (Zustand or context split) is still warranted.

**Bottom line:** ViewRight's Rust build is already well-tuned; SIMD/Rayon have no workload to accelerate;
the only genuine perf lever is the frontend re-render tax, and the right treatment is targeted fixes
post-launch, not a pre-launch state-management rewrite. Nothing here blocks launch.

---

## 3. Signing — docs complete, pipeline pending accounts

- **Docs:** [SIGNING.md](../SIGNING.md) — full step-by-step for Windows (Azure Trusted Signing) and macOS (Apple Developer ID + notarization): exact `tauri.conf` diffs, env vars, CI wiring, the DMG-needs-a-GUI gotcha.
- **Pipeline:** NOT wired, by design. A `bundle.windows.signCommand` cannot be added to `tauri.conf.json` until the Azure account/creds exist — if added with empty creds it would break every unsigned `pnpm build:exe`. The config is paste-ready in SIGNING.md. macOS needs the Developer ID cert + App Store Connect API key created first.
- **Status:** ✅ docs · ⬜ pipeline (gated on your Azure + Apple account setup — both of which you have/are getting).

---

## 4. Decisions locked (2026-06-13)

- **Free app, all features, forever.** Paid = **lifetime update access** (pay once; "lifetime" is the deliberate, accurate word for a zero-marginal-cost local app).
- **Pricing:** Personal **$29** (founders **$15**) / 2 devices · Household **$59** (founders **$39**) / 5 devices.
- **Launch model:** founders presale.
- **Checkout / MoR:** SellRight (own backend) → `/api/licenses/issue`.
- **Brand:** Right Suite locked — Sentient/Switzer/Spline Sans Mono, `#0066F1` light / `#3B82F6` dark. Confirmed the app default themes use these (`themes.ts`: `viewright-paper` / `viewright-night`).

---

## 5. Remaining gates (Adrian — accounts / irreversible / decisions)

1. Set `LICENSE_ISSUE_SECRET` on the Pages project **and** in SellRight; wire SellRight's post-purchase webhook → `/api/licenses/issue`.
2. Execute signing setup (Azure + Apple) per [SIGNING.md](../SIGNING.md).
3. Make the GitHub repo public + cut the `v0.1.0-beta` release (installer + SHA-256 above).
4. Post Show HN / Product Hunt / social (drafts ready).
5. Add **Workers KV Storage:Read** to the CI Cloudflare token (so CI deploys keep the KV binding).
6. Build the site pricing / founders-presale section (agent-assistable on your say-so).
7. Re-verify competitor prices before publishing comparisons.

Nothing in §2 (performance) is a launch blocker. The launch path is: founders presale + free app, per
[GO-TO-MARKET.md](GO-TO-MARKET.md) and [LAUNCH-CHECKLIST.md](../LAUNCH-CHECKLIST.md).
