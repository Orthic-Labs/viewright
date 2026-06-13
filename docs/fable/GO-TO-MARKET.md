# ViewRight — Go-To-Market Execution Guide

*Created 2026-06-13. Marketing-execution playbook. Distinct from [STRATEGY-MOAT-POSITIONING.md](STRATEGY-MOAT-POSITIONING.md) (moat analysis) and [../LAUNCH-CHECKLIST.md](../LAUNCH-CHECKLIST.md) (ops go-live sequence). This document covers channels, messaging, content-asset map, launch cadence, founders-presale mechanics, and metrics. Cross-reference [../LICENSE-SERVER.md](../LICENSE-SERVER.md) for the activation/issue API and [../SIGNING.md](../SIGNING.md) for the release-signing pipeline.*

---

## 1. Positioning

### One-liner

**Every document format. One native app. Your machine.**

Variant by context:

| Context | Line |
|---|---|
| Site hero | "Every document. One app. Your machine." |
| HN / technical | "One app for Markdown, DOCX, PDF, HTML, and images — 7.2 MB installer, no cloud, no account." |
| vs Acrobat | "You don't need a $240/year PDF suite to open PDFs and write everything else." |
| Privacy / local-first | "The app can only access files you explicitly open. No telemetry. No index service. No account." |
| Pricing angle | "Free app, all features. Pay once for every future version." |

### The three honest pillars

**1. Download size and installed footprint.**
7.2 MB installer. ~12 MB installed program. Typora is 326 MB. Obsidian is 350 MB. Adobe Acrobat is 1,895 MB. ViewRight uses the WebView2 runtime already present on Windows rather than bundling its own Chromium copy. This is provable, concrete, and verifiable. Source: [../BENCHMARK.md](../BENCHMARK.md).

**2. Format breadth — the only layer with no competitor parity.**
Edits Markdown/MDX, TXT, HTML, DOCX, and images (crop/rotate/text overlay/export). Views PDF. One window, keep-alive tabs, cross-document find, session restore. No competitor matches this combination: PDF tools don't edit Markdown; Markdown editors don't view PDFs; neither edits images. This is the structural differentiator. See STRATEGY-MOAT-POSITIONING.md §2 for the competitive analysis.

**3. Local-first with the PathBroker access model.**
No account. No cloud. No analytics. No telemetry. PathBroker means the app holds explicit grants for each file you open — it cannot read adjacent files, scan directories, or follow paths you didn't grant. The only outbound network calls are the update check and (if purchased) license activation. This is verifiable from the source code and from the Tauri permission manifest.

### Messaging do/don't

| Lead with | Never say |
|---|---|
| 7.2 MB download · 12 MB installed | "Blazing-fast" or "lightning-fast" (not measured) |
| One app for every document format | "The best document app" or "the only document app" |
| Local-first + PathBroker file access | "Lower RAM than Typora" (it is comparable: 538 MB vs 503 MB — see BENCHMARK.md) |
| Free app, all features, forever | "Revolutionary", "disruptive", "game-changing" |
| Pay once for lifetime update access | "Limited time" / "act now" |
| Lighter than Acrobat on install and PDF RAM | Any claim implying a usable macOS build (unsigned — Gatekeeper will block it) |
| Honest "no annotation layer yet" on PDF | Speed or cold-start claims (not measured) |

---

## 2. Audience and channels

### Primary audience

People who work across multiple document formats — technical writers, developers who write documentation, solo operators managing a mix of Markdown notes, PDFs, and Word files, and Windows users who pay for Acrobat because nothing else opens everything. Secondary: privacy-aware users who want a local tool with a verifiable, minimal footprint.

### Channels and rationale

| Channel | Angle | Audience fit |
|---|---|---|
| **Hacker News — Show HN** | 7 MB / Tauri / honest RAM table / PathBroker | HN responds to concrete numbers, transparency, and novelty in the implementation story (Tauri vs Electron). The RAM honesty is an asset, not a liability. |
| **Product Hunt** | Format breadth tagline + local-first | PH rewards clear value props with a visual. The footprint.png graphic and a screen recording of format-switching are the main assets. |
| **r/software** | "What do you use for DOCX/PDF/Markdown?" threads | Genuine question answers. Lead with the problem (app zoo), not the product. |
| **r/windowsapps** | Windows-only angle; call out Tauri explicitly | This community knows Electron's weight. Tauri is credible here. |
| **r/SideProject** | Indie / solo-dev origin story | Lead with the builder story: "I was tired of running four apps." |
| **Typora / Obsidian forums** | Not a replacement — a companion | Frame explicitly as "alongside, not instead of." Pitch breadth: PDFs, DOCX, images, in one window with the Markdown workflow you already use. Do not claim to replace either tool. |
| **"Best PDF reader / Markdown editor Windows" listicles** | Outreach to existing listicle authors | Request inclusion as a free option with the 7 MB and local-first angle. The comparison table in BENCHMARK.md is the ready-made asset. |
| **X / indie-hacker** | X thread, single image post | The X thread draft is in [../launch/social-posts.md](../launch/social-posts.md). Lead with the footprint number; the honest RAM tweet is the one that will get replies. |
| **LinkedIn** | Builder story + format breadth | Professional framing: "I built this because the document app zoo was costing me money and attention." Less technical than HN; more story. |
| **SEO blog cluster** | Organic — "best PDF viewer Windows free", "Typora alternative", "DOCX editor no subscription" | Already live at viewright.cc/blog. Expands post-launch (see §7). |
| **GitHub repo** | Discovery + updater fallback | Public repo is a discovery surface. Stars and Issues signal real usage. The GitHub Releases page is also the public (free) updater fallback when no paid manifest is in KV. |

---

## 3. Content-asset map

| Asset | Location | Channel(s) | Visual |
|---|---|---|---|
| Show HN post + reply bank | [../launch/show-hn.md](../launch/show-hn.md) | Hacker News | None (HN is text-only) |
| Product Hunt description + taglines | [../launch/product-hunt.md](../launch/product-hunt.md) | Product Hunt | footprint.png + screen recording |
| X thread (5–7 tweets) | [../launch/social-posts.md](../launch/social-posts.md) | X / Twitter | Screen recording or GIF of format-switching |
| X single post | [../launch/social-posts.md](../launch/social-posts.md) | X | footprint.png |
| r/software post | [../launch/social-posts.md](../launch/social-posts.md) | r/software | None or footprint.png |
| LinkedIn post | [../launch/social-posts.md](../launch/social-posts.md) | LinkedIn | viewright-hero.png |
| r/SideProject post | [../launch/social-posts.md](../launch/social-posts.md) | r/SideProject | footprint.png |
| Blog post: "The 7 MB Document App" | [../launch/blog-7mb-document-app.md](../launch/blog-7mb-document-app.md) | SEO / organic / link-in HN post | viewright-hero.png + BENCHMARK.md table |
| Proof artifact (benchmark numbers) | [../BENCHMARK.md](../BENCHMARK.md) | All — cite, do not paraphrase | — |
| Footprint graphic | [../launch/assets/footprint.png](../launch/assets/footprint.png) | PH, X single, r/software, LinkedIn | — |
| App hero screenshot | [../launch/assets/viewright-hero.png](../launch/assets/viewright-hero.png) | Site, PH, LinkedIn, blog | — |
| README | [../../README.md](../../README.md) | GitHub repo | footprint.png (embedded) |

The blog post and the Show HN body are the two long-form assets. Everything else is a distillation of one of those two.

---

## 4. Launch-day sequence — founders presale

Steps in order. Owner key: **A** = Adrian only (account, taste gate, irreversible) · **Agent** = agent-assistable on request.

| Step | Action | Owner | Notes |
|---|---|---|---|
| Pre-launch | Free app + waitlist live at viewright.cc | A | Already done. Waitlist Worker + KV collecting emails. |
| 1 | Build signed installer; verify blue retheme on screen | A + Agent | `pnpm build:exe` → SHA-256. A reviews the installer visually (taste gate). |
| 2 | Cut GitHub release `v0.1.0-beta.1` | A | Make repo public. Attach installer + SHA-256. Add the "unsigned — SmartScreen will warn" note in the release body. |
| 3 | Deploy blog post | Agent | Template [../launch/blog-7mb-document-app.md](../launch/blog-7mb-document-app.md) into `site/blog/<slug>/` and deploy via `wrangler pages deploy`. |
| 4 | Soft launch — one community | A | r/software or r/windowsapps. Watch Issues for first-hour breakage before wider launch. |
| 5 | Show HN | A | Use [../launch/show-hn.md](../launch/show-hn.md). Post in the morning (HN peak). Keep the reply bank open in a browser tab. |
| 6 | Product Hunt | A | Use [../launch/product-hunt.md](../launch/product-hunt.md). Schedule for midnight PT to get a full day. Attach footprint.png + screen recording. |
| 7 | Social — X thread + LinkedIn + r/SideProject | A | Use [../launch/social-posts.md](../launch/social-posts.md). X thread first; cross-post the single-image variant. |
| 8 | Email waitlist | Agent | Compose via waitlist Worker / Resend. Include download link + founders pricing. |
| 9 | Monitor for 48h | A + Agent | Triage GitHub Issues; hotfix; re-deploy. A replies on HN (replies come from the account that posted). |

---

## 5. Founders-presale mechanics

The presale sells discounted lifetime update-access licenses before the first paid release ships. The free app is available immediately on GitHub. The presale creates urgency on price, not on access.

**Flow:**

```
Buyer → SellRight checkout → SellRight POST /api/licenses/issue (shared secret gated)
→ viewright.cc/functions/api/licenses/issue.ts mints VR-XXXX-XXXX-XXXX key in KV
→ SellRight emails buyer the key + activation instructions
→ Buyer enters key in Settings ▸ Updates → app activates against /api/licenses/activate
→ Activation token stored in OS keyring (Windows Credential Manager)
→ /releases/latest.json returns 204 until first paid release (no updates yet — by design)
```

See [../LICENSE-SERVER.md](../LICENSE-SERVER.md) for the full endpoint specification and KV schema.

**Pricing (locked 2026-06-13):**

| Tier | Founder price | Standard price | Devices |
|---|---|---|---|
| Personal | $15 | $29 | 2 |
| Household | $39 | $59 | 5 |

**Key behaviours to communicate to buyers:**
- The free app works without a license, permanently. Purchasing unlocks the paid update stream, not the app itself.
- The founder key is valid immediately. There are no updates to receive yet — the manifest returns 204 until the first paid release ships. This is intentional and will be stated clearly on the checkout page and in the confirmation email.
- Seat limit: Personal = 2 devices, Household = 5. Re-activating the same device is idempotent.

**Manual mint (before SellRight webhook is wired — blocker B4 in LAUNCH-CHECKLIST.md):**
```
node scripts/mint-license.mjs --tier personal --email buyer@example.com
```

---

## 6. Metrics

These are the signals to watch, not fabricated targets. Qualitative thresholds guide decisions; hard numbers are not specified here.

| Metric | Source | What to watch |
|---|---|---|
| Waitlist signups | Cloudflare KV / Worker analytics | Rate before vs after each launch step. Spike on HN/PH = real signal. |
| GitHub stars | GitHub repo | Stars are a social-proof proxy for developer community reception. Watch the rate, not the absolute. |
| GitHub release downloads | GitHub release page | Actual installer downloads. More direct than stars. |
| HN rank and comment count | Show HN thread | Front-page placement and comment quality. Honest, critical comments are more valuable than upvotes. |
| PH rank | Product Hunt | Day-of ranking at noon PT and end-of-day. |
| Conversion to founder license | SellRight order count | The ratio of downloads to purchases is the key signal for pricing and messaging fit. |
| Issues filed | GitHub Issues | Format-specific failures (PDF rendering, DOCX fidelity) reveal where to invest next. |
| Waitlist email click-through | Resend analytics | Measures whether the launch email is landing. |

Decisions driven by these signals:
- Low conversion but high downloads → messaging or pricing misalignment; revisit the checkout page copy.
- Issues cluster around a specific format → prioritize that format in the next release.
- HN comments question the RAM story → the honest benchmark table is the reply. Do not soften the numbers.

---

## 7. Post-launch loop

**SEO cluster expansion.**
The blog at viewright.cc/blog is the organic channel. Post-launch priorities, in order: (1) "Typora alternative for Windows" — covers the format breadth angle for the Markdown audience; (2) "Free PDF viewer Windows no install bloat" — punches at the Acrobat-as-default-tax angle; (3) "DOCX editor without Word" — targets the no-subscription angle. Each post cites BENCHMARK.md for any numbers used.

**HN reply bank.**
[../launch/show-hn.md](../launch/show-hn.md) includes prepared replies for anticipated comments: RAM objections, "why not just use Sumatra," the macOS question, and the PathBroker skepticism question. Keep the file open during the 48h monitoring window.

**Signed release → activate the in-app paid updater.**
When the first paid release is ready, the manifest is written to KV `release:latest` (see LICENSE-SERVER.md §"Publishing a paid release"). This is the moment the founders-presale fulfills: holders of founder keys get their first update. Until this step, the manifest endpoint returns 204 to all valid tokens.

Checklist for first paid release:
1. Build + sign the release (see [../SIGNING.md](../SIGNING.md)).
2. Generate the Tauri updater manifest (minisign-signed JSON).
3. `wrangler kv:key put --namespace-id=... "release:latest" "$(cat latest.json)"` on the Pages project.
4. Email the waitlist + post a brief update note on the channels where the launch landed.

**macOS.**
Do not reference Windows benchmark numbers on a Mac page without a fresh measurement on Mac hardware. The RAM and install-size numbers in BENCHMARK.md are Windows-only. When a signed Mac build ships, run the same methodology (same machine across all comparators, full process-tree working set) and produce a separate Mac section in BENCHMARK.md.

---

## 8. Guardrails

These are non-negotiable before any public post goes out.

**No speed or cold-start claims.**
Cold-start time has not been measured. "Instant" and "fast" are not in the allowed vocabulary until that measurement exists and is documented in BENCHMARK.md.

**No RAM advantage claims over Typora.**
ViewRight at 538 MB (Markdown) vs Typora at 503 MB — ViewRight is slightly higher. The win is download size and format breadth. The benchmark table is honest and should be published as-is. Do not round, soften, or omit the RAM numbers.

**No macOS implication.**
The macOS build is unsigned. Gatekeeper blocks it. Every public post that mentions platform must say "Windows 10/11" and, if macOS is mentioned at all, "planned but not yet signed — Gatekeeper will block the current Mac build."

**Re-verify competitor prices before any public comparison.**
The numbers in BENCHMARK.md and STRATEGY-MOAT-POSITIONING.md were captured 2026-06-10. Acrobat, Foxit, Typora, and UPDF prices change. Run a fresh check before publishing any pricing comparison. Do not publish a price that has not been verified in the same session.

**No annotation or form-fill claims for PDF.**
ViewRight views PDFs. It does not annotate, fill forms, or edit PDF content. Any post that mentions PDF must be clear on this scope.

**Fabrication rule.**
No fabricated user stories, testimonials, statistics, or quotes. All benchmark numbers come from BENCHMARK.md. All pricing comes from LAUNCH-CHECKLIST.md §Pricing. All feature claims are verifiable in the shipped app.
