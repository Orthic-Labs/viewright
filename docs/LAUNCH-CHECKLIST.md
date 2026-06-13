# ViewRight — Launch Checklist (single source of truth)

*Created 2026-06-13. The one doc to run the launch from. Consolidates RELEASE-RUNBOOK.md (signing/release), STRATEGY-MOAT-POSITIONING.md §6–7 (marketing motion + gates), LICENSE-SERVER.md, and everything shipped this session.*

**Owner key:** 🧑 = Adrian (account / irreversible / taste / decision) · 🤖 = agent can do on request (autonomous-safe).
**Status:** ✅ done · ⬜ to do · 🔲 optional / decision.

---

## A. Done (verified this session)

- ✅ **Site live** at viewright.cc — mobile overflow fixed, privacy page now describes the real Cloudflare Worker/KV waitlist flow, blog de-Googled + reskinned to `#0066F1`, "Search intent" leak removed, favicon + OG image + theme-color on every page. Deployed + verified on production.
- ✅ **License/update server live** — Pages Functions at `viewright.cc/api/licenses/activate`, `/deactivate`, `/releases/latest.json`, backed by the `LICENSES` KV namespace. Proven end-to-end against production (mint → activate → seat-limit → manifest-gate → deactivate). See [LICENSE-SERVER.md](LICENSE-SERVER.md).
- ✅ **App hardening** — drag-drop PII log gated to debug; activation success gate; updater auth hygiene (no raw key on the wire); no sticky failed license; `license-required` state wired. Full gate green (326 vitest, 51 cargo, clippy clean).
- ✅ **Docs reconciled** — the 5 fable docs + CLAUDE/AGENTS now match shipped reality (licensing built / server-gated, lifetime-updates pricing, image editing, retheme done).
- ✅ **Benchmark measured** (real, same machine) — see [BENCHMARK.md](BENCHMARK.md). Honest result: the win is **download size + breadth + local-first**, *not* RAM.
- ✅ **Launch content pack** (drafts, brand-locked, honest) — [README.md](../README.md), [BENCHMARK.md](BENCHMARK.md), [launch/show-hn.md](launch/show-hn.md), [launch/product-hunt.md](launch/product-hunt.md), [launch/social-posts.md](launch/social-posts.md), [launch/blog-7mb-document-app.md](launch/blog-7mb-document-app.md), visuals in [launch/assets/](launch/assets/).

---

## B. Blockers before go-live

| # | Item | Owner | Notes |
|---|---|---|---|
| B1 | ✅ **Price LOCKED (2026-06-13):** Personal **$29** (founders **$15**) / 2 devices · Household **$59** (founders **$39**) / 5 devices | done | Propagated to README, LICENSE-SERVER, fable docs. Site pricing/founders section still to build (C). |
| B2 | **Build the launch installer + verify on-brand** | 🤖 build / 🧑 eyes | The *installed* build on this PC is pre-retheme (cream/copper). Current source builds blue `#0066F1`. `pnpm build:exe` running this session; confirm blue + recapture `docs/launch/assets/viewright-hero.png`. |
| B3 | ✅ **Launch model DECIDED: founders presale** | done | Free app + waitlist now; sell discounted founder licenses ($15/$39) before the paid update stream ships. Presale keys are valid immediately; `/releases/latest.json` returns 204 until the first paid release. |
| B4 | **SellRight checkout → set `LICENSE_ISSUE_SECRET` + wire the webhook** | 🧑 | MoR = SellRight (your backend). The `/api/licenses/issue` endpoint is built + secret-gated. Set the shared secret on the Pages project **and** in SellRight, then point SellRight's post-purchase webhook at it. Until then, mint by hand: `node scripts/mint-license.mjs`. |
| B5 | **Windows code signing** (Azure Trusted Signing ~$9.99/mo) | 🧑 | Optional for an honest unsigned beta (SmartScreen "More info → Run anyway"), but it kills the warning over time. Never change the signing identity once set. |
| B6 | **CI token scope** — add **Workers KV Storage: Read** to the `CLOUDFLARE_API_TOKEN` GitHub secret | 🧑 | Without it, a CI push-deploy can drop the license KV binding. Manual deploys already work. |
| B7 | **Re-verify competitor pricing** before any public comparison | 🤖 | Acrobat / Typora / Obsidian numbers were captured 2026-06-10. |

---

## C. Go-live sequence (launch day, in order)

1. 🧑 **Lock price** (B1) → 🤖 propagate to README + site pricing + mint defaults.
2. 🤖 **Build** the installer (`pnpm build:exe`), record SHA-256 → 🧑 **verify blue theme + approve the hero screenshot** (taste gate).
3. 🧑 **GitHub:** make the repo public, push the README, cut release **`v0.1.0-beta.1`** with the 7.2 MB installer + SHA-256 + the honest "unsigned, SmartScreen will warn" note.
4. 🤖 **Blog:** template `launch/blog-7mb-document-app.md` into `site/blog/<slug>/` and deploy (`wrangler pages deploy --branch main`).
5. 🧑 **Soft launch:** post to one niche community (r/software or r/windowsapps) → watch Issues/console for first-hour breakage.
6. 🧑 **Show HN** + **Product Hunt** (drafts ready; lead with the footprint graphic + the PathBroker access model + Tauri-not-Electron). Keep `launch/show-hn.md`'s reply bank open.
7. 🧑 **Social:** fire the X thread, LinkedIn, and r/SideProject posts (`launch/social-posts.md`).
8. 🤖 **Email the waitlist** the launch + download link via the waitlist Worker / Resend.
9. 🧑🤖 **Monitor + reply** for 48h. Triage Issues; hotfix; re-deploy.

---

## D. Post-launch

- 🔲 Publish the first **signed paid release** → write the Tauri manifest to KV `release:latest` (turns on the in-app paid updater). See LICENSE-SERVER.md §"Publishing a paid release".
- 🔲 **macOS**: Apple Developer ($99/yr) → signing + notarization → Mac build. Do not cite the Windows benchmark on a Mac page without a fresh measurement.
- 🔲 Expand the SEO blog cluster; AEO/`llms.txt` already live.
- 🔲 Move Rust CI to `windows-latest` (current CI runs the Rust job on Ubuntu — Windows-only code is never compiled in CI).
- 🔲 Replace the temp Switzer/Sentient webfonts with the official Fontshare offline kit.

---

## Pricing — status

**LOCKED 2026-06-13:** free app, all features, forever; paid product = **lifetime update access** (pay once, no subscription). **Personal $29 (founders $15) / 2 devices · Household $59 (founders $39) / 5 devices.** Checkout = **SellRight** (own backend). Launch = **founders presale**. "Lifetime" is deliberate and accurate for ViewRight (local-first, zero per-user marginal cost; if dev stops, the binary keeps working).

## Honest-claims guardrails (do not violate at launch)

- Lead with **7.2 MB download · one app for every document · local-first**. Never claim lower RAM than Typora/Obsidian — it is comparable (Chromium-class). It *is* lighter than Acrobat on PDF and far smaller to install.
- No "fast/instant" cold-start claim until cold-start is measured (not done).
- Never imply a usable macOS build exists yet.
