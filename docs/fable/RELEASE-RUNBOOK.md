# ViewRight — Release Runbook (beta → signed prod)

*Created 2026-06-10. The distribution/trust layer the audit's "not covered" section flagged. Facts verified by WebSearch 2026-06-10 where noted — re-verify prices/terms at execution time. Companion: [STRATEGY-MOAT-POSITIONING.md](STRATEGY-MOAT-POSITIONING.md) §7 gates, [LICENSING.md](LICENSING.md).*

---

## Phase 0 — GitHub beta (unsigned; can ship now)

1. Pre-flight: `pnpm exec vitest run` + `pnpm exec tsc --noEmit` + `pnpm exec vite build` + `cargo test` + `cargo fmt --all --check` + `cargo clippy -- -D warnings` all clean (re-run from the current tip; counts move with audit regressions).
2. Land the audit's trust-hygiene batch first (temp-file purge, recent_files prune, `.bak` rename, binary-extension reject — execute-ready snippets in APP-AUDIT §6). An unsigned beta that litters %TEMP% confirms the warning dialog's suspicion.
3. Build: `pnpm build:exe` → `ViewRight_<ver>_x64-setup.exe` at repo root ([package.json](../../package.json) `build:exe` = `tauri build --bundles nsis` + `scripts/copy-installer.mjs`).
4. Publish: public GitHub repo (decide: source-open vs binary-only releases repo — **decision item**; LICENSING implies proprietary, so binary-only releases repo is the safe default), release tag `v0.1.0-beta.1`, SHA-256 of the installer in the release notes, explicit "beta, unsigned — SmartScreen will warn; More info → Run anyway" honesty note.
5. README: what it is (one paragraph from STRATEGY §1), formats table, screenshots **only after the retheme** (locked-brand rule), known-gaps list (no PDF annotations, no paid-update endpoint yet, installed image external-edit/save-as dogfood still owed), link to Issues as the feedback channel.
6. Versioning: bump in [tauri.conf.json](../../src-tauri/tauri.conf.json) + package.json together; tag = `v<same>`.

## Phase 1 — Windows signing (kills SmartScreen over time)

**Recommended: Azure Trusted Signing (renamed "Artifact Signing", GA since ~April 2026) — $9.99/mo Basic tier, up to 5,000 signatures/mo, open to individual developers** ([azure.microsoft.com pricing](https://azure.microsoft.com/en-us/pricing/details/artifact-signing/), [techcommunity announcement](https://techcommunity.microsoft.com/blog/microsoft-security-blog/trusted-signing-is-now-open-for-individual-developers-to-sign-up-in-public-previ/4273554), [melatonin.dev guide](https://melatonin.dev/blog/code-signing-on-windows-with-azure-trusted-signing/)). Cheaper and less paperwork than OV certs from DigiCert/Sectigo (~$200–400/yr via resellers). Re-verify identity-validation requirements for individuals at signup.

Notes:
- **EV no longer buys instant reputation** — since Aug 2024 Microsoft treats OV and EV the same for SmartScreen ([learn.microsoft.com Q&A](https://learn.microsoft.com/en-us/answers/questions/417016/reputation-with-ov-certificates-and-are-ev-certifi), [codesigningstore](https://codesigningstore.com/what-does-this-smartscreen-message-means)). Reputation builds from download volume on a stable identity; nobody publishes the threshold. Plan for weeks of warnings even signed — another reason GitHub-beta first.
- Wiring: Tauri supports custom sign commands — set `bundle.windows.signCommand` in tauri.conf.json to invoke `signtool`/`trusted-signing-cli` against the Azure profile; sign both the exe and the NSIS installer. Keep Azure creds out of the repo (env/CI secrets).
- Once signing exists, **never change the signing identity** — reputation attaches to it.

## Phase 2 — macOS signing + notarization

- Apple Developer Program **$99/yr**; notarization included, no per-submission fee ([developer.apple.com/programs](https://developer.apple.com/programs/), [notarization docs](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)).
- Replace `signingIdentity: "-"` in [tauri.macos.conf.json:24-28](../../src-tauri/tauri.macos.conf.json) with the Developer ID Application identity; Tauri handles notarization via `APPLE_API_ISSUER`/`APPLE_API_KEY` env vars (App Store Connect API key) during `tauri build` — staple the ticket to the DMG.
- Prereqs from audit §8 before any Mac release: menu bar (`tauri::menu`), Core Text font enumeration (M), the S items. Gatekeeper hard-blocks unsigned DMGs on 10.15+ — there is no "unsigned Mac beta" path equivalent to SmartScreen's Run-anyway.
- **Native build verified 2026-06-12 (first real Mac compile).** `cargo build`/`tauri build` now compile natively after fixing a menu-bar API bug (`SubmenuBuilder::with_items` → `.new(...).items(...)` — it had never compiled on Mac, the block is `cfg(target_os = "macos")` so Windows CI never built it). `ViewRight.app` (arm64, ad-hoc signed, valid on disk, 11 MB) builds clean. Full gate green on Mac: 271 vitest, 49 cargo test, clippy `-D warnings` clean.
- **DMG packaging needs an interactive session.** `tauri build` builds + signs the `.app` headless, but `bundle_dmg.sh` fails in a headless/agent shell — its Finder/AppleScript window-layout step (icon positions, background) requires a real GUI login session (leaves a leftover `rw.*.dmg` temp). Run the DMG bundle from a logged-in desktop session, or in CI use a runner with a GUI session / a no-Finder-layout DMG path. The `.app` is unaffected.

## Phase 3 — Update channel

- v0.1.0 now has app-side full updater plumbing: `tauri-plugin-updater` + `tauri-plugin-process`,
  signed update public key in `tauri.conf.json`, updater endpoint
  `https://viewright.cc/releases/latest.json`, and About check/install/relaunch UI with GitHub
  latest-release fallback. The updater private key is outside the repo at
  `%APPDATA%\ViewRight\updater.key`; release builds need it via `TAURI_SIGNING_PRIVATE_KEY_PATH` (or the
  equivalent CI secret).
- Next step: implement/publish the updater manifest endpoint. For paid updates, the endpoint must validate
  an update-access key and return signed manifests/artifact URLs only for eligible users. Without that
  server side, the app updater is technically wired but not monetized.

## Phase 4 — Prod release checklist (the 1.0 gate)

In order; each gates the next:
1. Retheme to locked brand (IMPLEMENTATION-SPECS §1) — gates all screenshots/site visuals.
2. Trust-hygiene batch + quick wins (APP-AUDIT §4/§6).
3. Session restore (IMPLEMENTATION-SPECS §2) + PDF polish (§3).
4. Signed Windows installer (Phase 1) + updater (Phase 3).
5. Benchmark doc (cold start, RAM, installer size vs Acrobat/Foxit/Sumatra/Typora) — gates every speed claim (STRATEGY §4).
6. Website + pricing page — only after Adrian locks LICENSING §1 numbers; licensing implementation per LICENSING §7.
7. Dogfooding pass state.md still flags: scanned/100+ page/password PDF fidelity on real files.
8. macOS: Phase 2 + audit §8 S/M items.

## Standing rules

- No release without the full test/clippy gate green.
- No screenshot/video/site pixel until the retheme lands.
- No perf/privacy claim without its artifact (suite rule).
- Versions, SHA-256, and changelog entry on every release tag; changelog page becomes a trust signal (STRATEGY §5).
- Re-verify at execution time: Azure Artifact Signing tier terms, Apple fee, Fontshare license terms for Sentient/Switzer bundling.
