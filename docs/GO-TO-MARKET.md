# Go To Market

> **25 December 2026: ViewRight is free and open source (Apache-2.0). There is no paid plan and no licence; every update is free.** Pricing, paid-update and revenue text below is retired.

Updated: 2026-10-12 (pricing, platform, site-path and PDF scope reconciled against source 0.1.167; launch sequence and channel plan are unchanged from the 2026-06-28 draft)

This is the operating GTM doc. It links to the durable docs:

- [Architecture](ARCHITECTURE.md)
- [Features](FEATURES.md)
- [Competitors](COMPETITORS.md)
- [Market Placement](MARKET-PLACEMENT.md)
- [Moat And Disruption](MOAT-AND-DISRUPTION.md)

## Launch Position

One-line:

> One app for Markdown, DOCX, HTML, images, and PDF. Local-first, Windows and Mac, no account.

Expanded:

> ViewRight replaces the small app zoo around local documents: Notepad for text, a Markdown editor, a browser for HTML, Word for DOCX, Acrobat or Sumatra for PDF, and Photos/Paint for images. It keeps files on your machine and includes every feature for free; paid users buy lifetime update access.

## Proof Assets

Every public claim needs a receipt.

| Claim | Proof needed | Status |
|---|---|---|
| small installer | measured installer size and installed footprint | measured on Windows 2026-06-13; re-check before publishing |
| local-first | PathBroker architecture and network-call statement | documented in [Architecture](ARCHITECTURE.md) |
| format breadth | screenshots/video across Markdown, PDF, DOCX, HTML, image, TXT | needs launch-ready capture |
| PDF support | real scanned/large/password/outline PDF dogfood | partial evidence exists; rerun before strong claims |
| DOCX editing | real Word round-trip corpus | not strong enough for aggressive claims |
| pricing | live Qwik pricing page and RightApps checkout flow | run live smoke before launch |
| Windows install trust | signed installer | signed path wired; re-check evidence before publishing |
| macOS | signed/notarized Mac build plus native dogfood evidence | signed/notarized builds work; the public update feed carries macOS 0.1.123 and Windows 0.1.48 (checked 2026-12-23; older records in `git show 6d6e9262:state.md`); broad release claims still need current native dogfood and release validation |

## Pricing

The app is free with all features forever.

Paid product: lifetime update access.

| Tier | Standard | Founder | Devices |
|---|---:|---:|---:|
| Personal | $39 one-time | $29 | 3 |
| Household | $59 one-time | $39 | 5 |

Checkout shape:

```text
viewright.cc/pricing/
  -> Qwik SSR pricing page on Hetzner
  -> buyer picks Personal or Household
  -> store.viewright.cc/checkout?sku=...
  -> RightApps creates cart/order/payment intent
  -> Stripe confirms payment
  -> RightApps Stripe webhook issues the ViewRight key
  -> license key emailed to the buyer
```

Route ownership: the RightSites repo (`rightsites/viewright`) owns the production marketing site, pricing page, content, downloads, legal pages, docs, changelog and comparison pages. Checkout is owned by RightApps on `store.viewright.cc`. `/checkout/` on `viewright.cc` exists only as a compatibility redirect.
Before launch claims, smoke the live checkout path by hand. `package.json` has no `verify`, `verify:launch` or `verify:live-commerce` script (checked 2026-12-23).

If the RightApps endpoint is absent, misconfigured, or returns an unusable intent, checkout must fail closed. Do not show fake payment success.

## Launch Gates

Do not run the broad launch until:

1. Current Windows installer is built from the launch commit.
2. `gate preflight .` and `gate build . --workspace src-tauri` pass from the launch commit (repo `AGENTS.md`, Commands). Run the Go journeys in `qa/go/journeys` against `viewright-dev` (`docs/TESTING.md`).
3. Any intentionally skipped native/runtime checks are listed with a concrete reason and owner.
4. The installed app is smoke-tested on real files: Markdown, TXT, HTML, PDF, DOCX, image.
5. Qwik pricing, checkout redirect, and RightApps payment path are smoke-tested on the live domain.
6. Competitor pricing used in public copy is re-verified.
7. Windows signing evidence is current and honestly messaged; do not imply paid updater-manifest availability from a public installer upload.
8. Mac claims match artifact evidence: signed/notarized local builds are ready; broad release claims still need current native dogfood and release validation.

## Channel Plan

| Channel | Lead angle | Notes |
|---|---|---|
| Hacker News / Show HN | small Tauri app, local-first PathBroker, honest benchmark table | lead with proof and caveats |
| Product Hunt | one app for the document mix | needs strong screenshots/video |
| r/windowsapps | Windows-native, local, no account, small installer | be direct, not salesy |
| r/software | app zoo pain | answer as a builder, not an ad |
| r/SideProject | indie story and free/lifetime-update model | transparent build-in-public framing |
| X / LinkedIn | footprint graphic, mixed-format demo | one claim per post |
| SEO blog | exact pain queries | "open DOCX without Word", "Markdown editor with PDF viewer", "local document app no cloud" |
| R2 + RightApps | trusted distribution | release notes, hashes, known caveats |

## Message Map

| Audience | Message |
|---|---|
| Windows power users | "Stop bouncing between five apps for local files." |
| Privacy-aware users | "Your documents stay on your machine; the app only touches files you explicitly open." |
| Markdown users | "A beautiful Markdown workspace that also handles PDFs, DOCX, HTML, and images." |
| Acrobat-light users | "If you mostly read PDFs and edit other formats, you may not need a subscription PDF suite." |
| Developers | "A document app for docs, not an IDE pretending every file is a project." |

## Launch Sequence

1. Freeze launch commit.
2. Run verification and installed-app smoke.
3. Capture screenshots/video from the verified build.
4. Deploy the Qwik SSR site on Hetzner and smoke the RightApps checkout path.
5. Publish verified installer to stable R2 + register RightApps; publish release notes, hash, and caveats.
6. Soft launch to one small channel.
7. Fix any first-hour breakage.
8. Publish Show HN.
9. Publish Product Hunt.
10. Email waitlist.
11. Monitor issues, downloads, orders, and comments for 48 hours.

Same-day fix bar: broken download, broken checkout, activation failure, crash-on-open for any headline format. Everything else queues normally. (From `git show 6d6e9262:docs/launch/LAUNCH-DAY-2026-07-14.md`, lines 147-148.)

## Metrics

Track:

- site visits to pricing and checkout
- reservation/payment starts
- completed purchases
- R2 installer downloads
- support issues
- waitlist email opens/clicks
- HN/Product Hunt engagement
- format-specific bug reports

Decision rules:

- High downloads, low purchases: revisit pricing/checkout copy.
- High checkout starts, low completion: inspect SellRight/Stripe friction.
- Many DOCX issues: narrow DOCX marketing and prioritize fidelity.
- Many PDF annotation requests: annotation already ships (FreeText, Ink, Highlight, Stamp; `docs/FEATURES.md`), so find which gap users name (reflow; forms and page operations already ship, `docs/qa/ACCEPTANCE.md`).
- Many install trust complaints: prioritize signing before more launch channels.

## Public Claim Guardrails

Allowed:

- "Windows and Mac"
- "local-first"
- "no account"
- "no remote telemetry"
- "edit existing PDF text, add text, and annotate"
- "OCR for scanned PDFs"
- "DOCX editing is experimental"
- "free app, all features, forever"
- "paid lifetime update access"

Not allowed:

- "Acrobat replacement"
- "Word replacement"
- "fastest"
- "lower RAM than Typora"
- "Mac runtime fully dogfooded"
- "full PDF editor" / "PDF form filling" (built, but not in the versions customers have)
- "perfect DOCX fidelity"
- "AI document assistant"

Claim guardrail table (from the demo and motion-ad brief, `git show 6d6e9262:docs/launch/DEMO-AND-MOTION-ADS.md`; every word on screen is a public claim):

| Safe to say (current evidence) | Do not say |
|---|---|
| "Markdown, text & code, HTML, DOCX, images, and PDF in one app" | "Replaces Word / Acrobat / Office" |
| "No account. No cloud upload. No telemetry." | "100% private" / "military-grade" / "unhackable" |
| "Opens and edits files on your own disk" | "Perfect DOCX fidelity" — DOCX is **experimental** |
| "Edit existing PDF text, add text, highlight, draw, stamp" | "Full PDF editor" / "reflow paragraphs" |
| "OCR for scanned PDFs" | "Lighter on RAM than X" (README benchmark says it isn't) |
| "Free app, every feature" | "Free trial" / "Pro features" (there are none) |
| "$39 once for lifetime updates" | Founder price ($29) — only if it is live on the day the ad runs |
| "Built on Tauri — no bundled Chromium" | A size number you did not re-measure on the recorded build |

## Post-Launch Product Loop

Use launch data to choose only one major next bet:

1. Broader PDF editing (reflow) if PDF requests dominate; existing-text edit, added text, annotation, form filling, signatures and page operations already ship (`docs/qa/ACCEPTANCE.md`).
2. DOCX fidelity if Word documents are the blocker.
3. Better search if users open many files/tabs.
4. ePub/MOBI only if reader breadth demand appears.
5. macOS release validation and native dogfood if Mac feedback becomes the next bottleneck.
