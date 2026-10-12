> Historical (2026-07-14). Current state: docs/GO-TO-MARKET.md.

# ViewRight Launch Day — 2026-07-14

Owner: Adrian. Execution runbook for going live. Strategy, pricing, message map, and claim
guardrails live in [GO-TO-MARKET.md](../GO-TO-MARKET.md) — this doc is the day-of sequence only.

```mermaid
flowchart LR
  A[Freeze commit] --> B[pnpm verify + build 0.1.10]
  B --> C[Installed-app smoke]
  C --> D[Publish installers to R2]
  D --> E[Site + live commerce smoke]
  E --> F[Soft launch: r/SideProject]
  F --> G[Show HN]
  G --> H[X / LinkedIn + Product Hunt]
  H --> I[Monitor 48h]
```

## 0. Current state (verified against repo, 2026-07-13)

| Item | State | Launch action needed |
|---|---|---|
| Tree | **dirty** — 0.1.10 changes uncommitted (`package.json`, `lib.rs`, `logs.rs`, tests, etc.) | commit + push before anything else |
| Version | 0.1.10 in `package.json` + `tauri.conf.json` | build tonight |
| Windows installer | last built = **0.1.8** (`ViewRight_0.1.8_x64-setup.exe`, Authenticode valid) | rebuild at 0.1.10 |
| Mac DMG | **0.1.6** universal, signed + notarized + stapled | decide: rebuild 0.1.10 on the Mac, or launch Windows-first (see §1) |
| Site | Qwik SSR on Hetzner (`~/sites/viewright/qwik`), PM2, Cloudflare DNS/CDN | live smoke §3 |
| Checkout | RightApps on `store.viewright.cc`, Stripe, webhook issues key | live smoke §3 |
| Pricing | Personal $39 ($29 founders, 3 devices) · Household $59 ($39 founders, 5 devices) · app free forever | confirm site copy matches |

## 1. Platform decision (make tonight)

**Recommendation: Windows-first.** Windows 0.1.10 is buildable tonight from this machine; the Mac
DMG is two versions behind and broad Mac release still lacks current native dogfood
(GO-TO-MARKET launch gate 8).

- **Option A (recommended):** launch with Windows 0.1.10. Site shows Mac download as 0.1.6 with
  honest version label, or "macOS build lands this week" if you'd rather not ship a lagging
  version. Never imply version parity that doesn't exist.
- **Option B:** rebuild Mac 0.1.10 tonight on the Mac (`pnpm build:mac`, profile
  `apple-dev-notary`), smoke it natively, publish both. Only if the Mac is available and the
  smoke passes — do not rush a notarized build past the gate.

## 2. Tonight (T-1)

Run in order; each step gates the next. Stop and fix on any red — do not carry a red gate into
launch morning.

1. **Freeze.** Review the dirty tree, commit the 0.1.10 work, push `origin/main`. Record the
   launch commit hash here: `____________`.
2. **Verify.** `pnpm verify` from the launch commit (TypeScript, Vitest, guards, Vite build, site
   preflight, Rust fmt/check/test/clippy, dep audit). Any intentionally skipped native check gets
   a written reason + owner in `state.md`.
3. **Build.** `pnpm build:exe` → typecheck → NSIS → Azure signing → root copy → hardening scan.
   Then `pnpm verify:installer-evidence` and record hash/size in `state.md`.
4. **Installed smoke on the real machine.** Install 0.1.10 over 0.1.8 (this exercises the new
   snapshot/restore upgrade path — first-run bootstrap note applies: close old ViewRight normally
   once first). Open one real file of each: md, txt, html, pdf (scanned + normal), docx, png.
   Edit + save where editable. Check Settings → License activation UI renders.
5. **Publish artifacts.** PowerShell env load (R2 + RIGHTAPPS_ADMIN_TOKEN per CLAUDE.md), then the
   tier-named release script for the public installer path
   (`viewright/installers/windows/current/ViewRight_x64-setup.exe` in `rightapps-downloads`,
   updater payload to `rightapps-updates`). Replace-only — confirm exactly one current object per
   platform afterward. `release:doctor` if anything looks off.
6. **Site + commerce smoke** — §3, full pass.
7. **Capture proof assets** from the verified 0.1.10 build: hero screenshot per format, the
   mixed-format tab demo (md + pdf + docx + image open at once), installer size screenshot.
   Existing: `docs/launch/assets/viewright-hero.png`, `footprint.png` — re-shoot if they show an
   older UI.
8. **Draft posts staged** (§5) — final copy pasted into a scratch doc, links resolved, no TODO
   left in any post body.

## 3. Live smoke checklist (tonight + re-run 30 min before first post)

All on the live domain, not localhost. `pnpm verify:launch` (or `pnpm verify:live-commerce`
after a local `pnpm verify`) plus manual:

- [ ] `viewright.cc` loads over Cloudflare, no mixed content, fonts render (Sentient/Switzer)
- [ ] `/pricing/` shows $39/$29 and $59/$39 founders pricing exactly as locked
- [ ] Download button serves the 0.1.10 installer; hash matches `state.md` evidence
- [ ] Pricing → `store.viewright.cc/checkout?sku=...` redirect works
- [ ] **Real test purchase** with a live card (smallest tier), license key email arrives,
      key activates in the installed app, then refund via Stripe dashboard
- [ ] Checkout fails closed if RightApps is unreachable (spot-check: no fake success states)
- [ ] Legal pages, changelog, docs links resolve (no 404s from nav)
- [ ] Competitor pricing named anywhere in public copy re-verified today

## 4. Launch morning sequence

No clock times promised — order matters, not the hour. Each channel goes out only after the
previous one has had a sanity window with no breakage.

1. Re-run §3 smoke.
2. **Soft launch:** r/SideProject post (builder story, free-app/lifetime-updates model,
   transparent caveats). This is the canary — watch download → install → first-open on a
   clean machine report from any commenter.
3. Fix any first-hour breakage before widening. A broken download link found on r/SideProject
   is cheap; found on HN it's the story.
4. **Show HN.** Title suggestion:
   `Show HN: ViewRight – one local-first app for Markdown, DOCX, HTML, images, and PDF`.
   First comment from you: architecture honesty (Tauri, PathBroker local-first design, what's
   read-only, what's experimental), installer size with the measurement, pricing model rationale.
5. **X / LinkedIn:** one claim per post. Post 1 = the app-zoo replacement demo clip/screenshot.
   Post 2 (later) = footprint graphic. Link to site, not the HN thread.
6. **Product Hunt:** only if screenshots/video from §2.7 are genuinely strong; otherwise push PH
   to day 2-3 — a weak PH page is worse than a late one.
7. **Waitlist email** (if list exists): plain, founder-voice, one CTA to the download page,
   founders pricing called out with no fake urgency.

## 5. Channel copy skeletons

Guardrails apply verbatim from GO-TO-MARKET §Public Claim Guardrails. Allowed: local-first, no
account, no remote telemetry, free app all features forever, paid lifetime update access, PDF
viewing is read-only, DOCX editing is experimental. Banned: Acrobat/Word replacement, "fastest",
RAM comparisons, PDF annotations, AI anything.

**r/SideProject**
> I built ViewRight because my "open a local file" workflow was five apps: Notepad, a Markdown
> editor, a browser for HTML, Word for DOCX, a PDF reader. ViewRight is one local-first app for
> all of them — Windows [and Mac], no account, nothing leaves your machine. The app is free with
> every feature, forever; what I sell is lifetime update access ($29 founders). Honest caveats:
> PDF is view-only, DOCX editing is experimental. [screenshot] [link]

**Show HN first comment (yours)**
> Builder here. Tauri 2 + React front, Rust core. Local-first is architectural, not a setting —
> the app can only touch files you explicitly open (PathBroker), and there's no telemetry
> endpoint to disable because there isn't one. Installer is ~8 MB signed NSIS. PDF rendering is
> pdf.js with the WASM decoders for scanned/JBIG2 pages; DOCX editing is real but I'm calling it
> experimental until the round-trip corpus is stronger. Free app, all features; revenue is
> lifetime update access. Happy to answer anything about the sandbox model or why not Electron.

**X post 1**
> Markdown, DOCX, HTML, images, PDF — one app, all local. No account. Free, all features.
> ViewRight, out today for Windows. [demo clip] viewright.cc

## 6. Monitor (first 48h)

Watch: download count, checkout starts vs completions, license activation errors (RightApps
logs), GitHub issues, HN/Reddit comment themes, format-specific bug clusters.

Decision rules (from GO-TO-MARKET §Metrics): high downloads/low purchases → pricing-page copy;
checkout starts/low completion → Stripe/RightApps friction; DOCX complaint cluster → narrow DOCX
copy same day; install-trust complaints → check the signed-installer messaging before adding
channels.

Same-day fix bar: broken download, broken checkout, activation failure, crash-on-open for any
headline format. Everything else queues normally.

## 7. Rollback / fail-closed

- Installer defect post-publish: replace the single current R2 object with the last good build
  (replace-only contract — no versioned pile-up), note the swap in `state.md` with hashes.
- Checkout defect: RightApps checkout already fails closed; if it's misbehaving, pull the buy
  buttons on the Qwik site (deploy = `git pull` + `pnpm build` + `pm2 restart` on the box) and
  keep the free download live. A launch day with downloads and no checkout survives; fake
  payment success does not.
- Never edit live storefront/nginx/Docker on the box beyond the ViewRight site process — Adrian's
  sudo only.

## 8. Post-launch

Within 48h, pick **one** next bet from launch data (PDF annotation vs DOCX fidelity vs search vs
Mac validation) per GO-TO-MARKET §Post-Launch Product Loop. Update `state.md` and this doc's
gate table with what actually shipped.
