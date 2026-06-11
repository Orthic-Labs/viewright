# ViewRight Site Redesign Review — `viewright-dark.html` ("Light B · the editor" variant)

*Created 2026-06-10 via /review-frontend. Artifact: `D:\Claude\Content\Brand Identity\Right Suite\sites\viewright-dark.html` (note: filename says dark, content is a LIGHT variant). Judged against [STRATEGY-MOAT-POSITIONING.md](STRATEGY-MOAT-POSITIONING.md), the locked Right Suite brand, the codebase, and live viewright.cc.*

**Visual evidence:** `D:\Claude\viewright\.cache\qa-shots\site-review\01-hero.png` … `05-cta-hover.png` (1440×900 headless Chrome via /qa runner; hero, blocks, find+strip, final+footer, CTA hover state).

---

## VERDICT: **FAIL** — 4 P0s. The craft is genuinely good (best copy of any draft so far — zero AI slop, claims mostly TRUE against code), but it ships the retired palette, has a circular CTA with no actual waitlist form, and quietly repositions the product against the locked strategy.

---

## P0 — must fix before this goes anywhere

### P0-1 · Brand-lock violation: this is the RETIRED palette
The page's tokens (line 10–15) are the old shipped-app/DD-derivative values Adrian retired on 2026-06-10, not the locked Right Suite spec:

| Token | Page ships | Locked spec (light) |
|---|---|---|
| Accent | navy `#244A73` / `#183858` | **`#0066F1`** / hover `#0052C2` |
| Background | `#F7F4EE` | **`#F7F3EC`** |
| Surface | `#FFFDF8` ✓ | `#FFFDF8` ✓ |
| Text | `#222222` | **`#211C18`** |
| Muted | `#49443F`/`#6D665E` | **`#6E665F`** |
| Border | `rgba(34,34,34,.14)` | **`#E2DAD1`** |
| Wordmark "Right" | sage green `#5D8C63` (nav line 27, footer line 173) | **accent blue** |

Fonts are CORRECT (Sentient/Switzer/Spline Sans Mono, line 8) — the only brand element that survived. Fix: swap the `:root` block to spec values; wordmark `.word .a` → accent; the dark "chrome" editor mock should use the locked dark base `#111722` family instead of `#142337`/`#11203a`. Decision item: the per-format colors (`--md/--pdf/--docx/--html/--img`, line 15) are off-spec inventions — nice idea, but pick them as tints of the locked palette, not freelance hues. **Prod must self-host the woff2s** (Fontshare CDN call, line 7–8, leaks visitor IPs to a third party — contradicts the privacy story; the retheme spec already defines `public/fonts/`).

### P0-2 · The waitlist CTA is circular — there is no form
Every "Join the waitlist" (`nav`, hero, final) is `href="#get"`, and `#get` contains… another "Join the waitlist" button pointing at `#get` (lines 106, 114, 170). Clicking the final CTA does nothing. There is zero email capture on the page. The MailRight-pattern waitlist Worker exists for this (deploy memory: Worker + KV live). Fix: real `<form>` (email input + submit) POSTing to the Worker in `#get`, success/error states designed. Until then the page cannot convert at all — this is the one thing a pre-launch page must do.

### P0-3 · Positioning conflict with the locked strategy
Hero kicker: "**Local-first markdown editor** · Windows"; H1 "Markdown that becomes a real document"; PDFs/DOCX demoted to "Then it opens your PDFs, Word files and images too" (line 113). The locked strategy spine is **breadth** — "Every document. One app. Your machine." (STRATEGY §1, §8.2: *breadth as the spine* precisely because it's the only layer with no competitor parity; markdown-editor is Typora's home turf at $14.99-once). The live viewright.cc hero ("your local-first document & image workstation") is currently *more* on-strategy than this redesign. Either:
- **(a) Recommended:** rebalance the hero — keep the brilliant typing demo, but kicker/H1 lead with the one-app-for-every-document claim and the semantic markdown engine becomes the featured proof ("and it doesn't just view — watch markdown become a document"), or
- **(b)** Adrian deliberately pivots the wedge to markdown-first — then STRATEGY §1/§8.2 must be rewritten in the same turn (strategy and site cannot disagree).
Footer already betrays the tension: "local-first document viewer & editor" (line 173) contradicts the hero's "markdown editor."

### P0-4 · Dev artifacts + missing head metadata
- `tierbadge` variant label ("light B — the editor", line 102) and `<title>` "(Light B · the editor)" (line 6) must not ship.
- No meta description, no OG/Twitter tags, no canonical, no favicon. For the SEO cluster (blog already targets pdf-reader/docx/markdown/local-first intents) the landing needs: title ≈ "ViewRight — every document, one local app for Windows" (pick after P0-3 decision), meta description with the breadth keywords, OG image **only after the palette fix** (locked-brand screenshot rule).

## P1

1. **No focus styles anywhere** — no `:focus-visible` rules; keyboard users get default UA outline at best on a `backdrop-filter` nav. Add visible focus rings (accent, 2px offset) to nav links, buttons, ghost links, and the future form. (Accessibility gate fail.)
2. **No `prefers-reduced-motion` guard** — GSAP entrance animations, infinite typing loop, Lenis smooth-scroll, blinking caret all run unconditionally (lines 178–224). The app itself respects reduced motion ([index.css:246-248](../../src/styles/index.css)); the site must too: wrap GSAP/Lenis init in a `matchMedia("(prefers-reduced-motion: reduce)")` check and show the final typed state statically.
3. **Fact drift vs code (small but they're our own numbers):** "4 semantic block types" (line 130) — code ships **6 detectors** (callout, stepper, faq, richTable, comparison, frontmatter — [detectors/index.ts](../../src/documents/markdown/detectors/index.ts)); "Six themes" (line 163) — [themes.ts](../../src/settings/themes.ts) has **8 presets**. Under-claiming is better than over-claiming, but use the real numbers (count only user-facing blocks; verify frontmatter counts as one).
4. **"Opens instantly" speed claim with no benchmark artifact** (line 162) — violates the suite no-claim-without-receipt rule (STRATEGY §4). Soften to "starts fast, stays light" until the benchmark doc exists, or ship the benchmark.
5. **Hero right-pane dead space** — evidence `01-hero.png`: the rendered preview fills ~40% of its pane; the typing loop's table only appears at the end and the pane sits mostly empty through the loop. Tighten `.epanes` height or start the loop further along on first paint.

## P2

- Hero CTA pair good (one primary + ghost) — but nav ALSO shows the primary button, so above the fold there are two identical primary CTAs in view. Acceptable; consider nav button appearing only after scroll (`nav.stuck`).
- `#find` section heading clipped under sticky nav when anchor-jumped (66px nav, no `scroll-margin-top`). Add `section{scroll-margin-top:80px}`.
- Mono micro-labels at 10px (`.name`, line 80) — legibility floor; bump to 11px.
- Editor mock window dots are decorative macOS traffic lights on a Windows-positioned product — minor identity dissonance; either neutral dots or Windows-style.
- Smooth-scroll lib (Lenis) + GSAP + ScrollTrigger from two CDNs for a one-page site: self-host or drop Lenis; CDN scripts also weaken the privacy posture (third-party requests).

## What is genuinely GOOD (keep these)

- **Copy passes the AI-slop check clean**: no banned vocab, no fabricated stats/testimonials, short declarative sentences, concrete examples (`> [!note]` → rendered callout). The proof strip uses real facts, not vanity numbers.
- **The typing hero is the best single asset any Right Suite page has** — it demonstrates the product instead of describing it (NNG pass; this is the Peak moment, and it's tied to product value).
- **Claims verified TRUE against code** (rare for a draft site): command palette ([CommandPalette.tsx](../../src/app/CommandPalette.tsx)), outline ([Outline.tsx](../../src/documents/markdown/Outline.tsx)), semantic detectors, unified find bar across md/HTML/PDF/Word, "nothing uploads."
- Hick's law pass (one primary action), Gestalt pass (src→render pairing teaches the product), restrained luxury feel, consistent spacing rhythm.

## Interaction audit (static marketing page)

| Surface | Default | Hover | Focus | Click | Active | Disabled/err | Evidence |
|---|---|---|---|---|---|---|---|
| Nav links | pass | untested (CSS exists L29) | **fail — no style** | pass (anchors) | n/a | n/a | 01-hero.png |
| Primary CTA btn | pass | **pass** (lift+shadow) | **fail — no style** | **fail — circular #get, no form** | n/a | n/a | 05-cta-hover.png |
| Ghost links | pass | untested (CSS L32) | fail — no style | pass | n/a | n/a | 01-hero.png |
| Block cards | pass | n/a (static, correct) | n/a | n/a | n/a | n/a | 02-proof-blocks.png |
| Waitlist form | **missing entirely** | — | — | — | — | — | 04-final-footer.png |

Residual risk: hover on nav/ghost untested in pixels (CSS-only states, low risk); mobile breakpoint (≤920px) untested — single-column rules exist (line 98) but were not captured.

## Live-site coordination (viewright.cc)

The blog cluster (10 posts: PDF-reader, markdown-on-Windows, DOCX-without-Word, local-first, multi-format) is **breadth-keyworded** — it feeds the multi-format positioning, not a markdown-editor one. If this redesign replaces the live landing as-is, the hero and the blog/SEO funnel will target different intents. After the P0-3 decision, add a footer/nav "Blog" link (missing on this page; live site has one) so the cluster passes link equity to the landing. Reminder from memory: the site deploys by direct upload, not git push, and the blog is built by a parallel effort in the same tree — stage only your files.

## Fix order

1. P0-2 waitlist form wired to the Worker (the page's only job).
2. P0-1 palette swap to locked spec + self-hosted fonts + wordmark blue.
3. P0-3 positioning decision (recommend (a) breadth-led hero, typing demo as proof) — sync STRATEGY if (b).
4. P0-4 title/meta/OG/favicon, strip variant badge.
5. P1 batch: focus styles, reduced-motion, real numbers (6 blocks/8 themes), soften speed claim, hero pane density.
6. P2 polish. Then re-run this review (hover/mobile states included) before deploy.
