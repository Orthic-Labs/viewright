# ViewRight — Moat, Positioning & Marketing Strategy

*Created 2026-06-10. Updated 2026-06-13 — §5 "lifetime" rule retired for ViewRight; §7 retheme + session-restore gates marked DONE; licensing gate corrected to reflect server-side TODO; §8.4 free-tier shape marked DECIDED; image editing woven into format breadth. Companion to [APP-AUDIT-2026-06-10.md](APP-AUDIT-2026-06-10.md) and [LICENSING.md](LICENSING.md).*

Competitor pricing verified 2026-06-10: Acrobat Standard ~$155.88/yr, Pro $239.88/yr ([adobe.com](https://www.adobe.com/acrobat/pricing.html)); Foxit PDF Editor $129.99/yr, Editor+ $159.99/yr, perpetual ~$210 single-device ([foxit.com](https://www.foxit.com/shopping/)); PDF-XChange Editor $62–79 one-time ([pdf-xchange.com](https://www.pdf-xchange.com/product/pdf-xchange-editor/pricing)); Sumatra free/OSS; Typora $14.99 perpetual ([productivitystack.io](https://productivitystack.io/tools/typora/)); UPDF lifetime promos $42–60. **Re-verify all of these before publishing any price comparison.**

---

## 1. Positioning statement

**For people whose work scatters across markdown, PDFs, Word files, HTML, and images, ViewRight is the one fast, local app that opens all of it — and edits the formats that should be editable, including images. No cloud, no account, no telemetry, no per-format app zoo. One window, your disk, done.**

One-line versions by context:
- **Site hero:** "Every document. One app. Your machine."
- **vs Acrobat/Foxit:** "You don't need a $240/year PDF suite to *read* PDFs and *write* everything else." (Careful: never claim PDF-editing parity — we don't have annotations yet. Punch at price-for-need-mismatch, not feature-for-feature.)
- **vs Sumatra:** "Sumatra reads. ViewRight reads *and writes* — markdown, Word, HTML, text, images — with the same instant-open feel."
- **vs Typora/Obsidian crowd:** "Typora is a beautiful markdown editor. ViewRight is that, plus your PDFs, DOCX, HTML, and images — crop, annotate, export — without opening four more apps."
- **Privacy/local-first audiences (HN, r/privacy):** "A document app with a file-access broker: it can only touch files you explicitly opened. No cloud, no index service, no telemetry."

What ViewRight is **not** (internal, never on the site): not an Acrobat replacement (no annotation layer yet — audit §3 P1), not a notes/PKM system (no vault, no links graph — don't fight Obsidian), not an Office suite (DOCX editing is vendored convenience, not Word parity), not an e-reader (no ePub/MOBI — Sumatra wins there today; roadmap candidate), not a full image editor (Fabric crop/rotate/text overlay is the scope; Photoshop comparisons are false).

## 2. The moat — pressure-tested

A feature list is not a moat. Each layer scored by who can copy it.

| Layer | What it is | Can Adobe/Foxit copy it? | Can Sumatra copy it? | Can Typora copy it? |
|---|---|---|---|---|
| **1. Multi-format view+edit breadth** | md/mdx/txt/html/docx edited; pdf viewed; images viewed **and** edited (crop/rotate/text overlay/export via Fabric); one window, keep-alive tabs | Won't — their business is deep-PDF, not breadth; markdown/docx editing is off-strategy for both | Could add formats (it's a reader-engine project) but **editing** contradicts its architecture and its maintainer's scope | Could add viewers, but Typora's whole identity is single-format purity; pdf.js+docx+image editing is a rebuild |
| **2. Local-first with brokered file access** | PathBroker: canonicalized grants, token streams, no blanket disk access (audit §2) | They're cloud-pushing in the opposite direction (Acrobat = Document Cloud, AI assistant upsells) | Sumatra is equally local — parity, not advantage, vs Sumatra | Typora is local too — parity. The *broker* story (provable least-access) is ours alone |
| **3. Native speed at small size** | Tauri 2 + Rust, lazy per-format viewers, instant cold start | Structurally hard — decades of legacy code; Acrobat's weight is a meme | Sumatra is just as fast — parity. We must benchmark before claiming anything vs Sumatra | Typora (Electron) is beatable on cold start + RAM — but only claim after the benchmark doc exists |
| **4. Lifetime license** | Fair pricing: one payment, lifetime of the installed binary, no subscription rent | Adobe will never; Foxit's perpetual exists but is $210 single-device, no updates | N/A (free) — pricing is no moat vs free; the moat vs Sumatra is editing (layer 1) | Typora is $14.99 once — we cannot win "cheapest." Win on breadth-per-dollar |
| **5. Right Suite membership** | Shared identity, shared licensing infra, future bundle SKU with MailRight/HeardRight et al. | No competitor has an adjacent suite to bundle with | No | No |

**The honest read:** layer 1 is the only structural differentiator, and it holds because each competitor would have to abandon its identity to copy it. Layer 2's *broker* framing is a genuine, demonstrable story but only persuades the privacy-aware niche. Layer 3 is unproven until benchmarked — **no speed claim ships without the benchmark artifact.** Pricing (4) is offer design, not moat. Market the combination: *breadth × local-first × speed × fair pricing*. Never market any single layer where a named competitor has parity.

**Moat erosion risks (watch quarterly):**
1. **Free is the real enemy on the view side.** Sumatra + browser PDF + free Acrobat Reader cover "viewing" for $0. ViewRight's paid story must lean on *editing* + workflow (tabs, find, session) — if those stay thin, there is no purchase trigger.
2. **Typora/Obsidian add a PDF pane.** Obsidian already views PDFs in-vault. If md-editor tools grow viewer breadth faster than we grow editor depth, layer 1 inverts. Counter: ship session restore, cross-doc find, and PDF chrome (audit §5 items 3–6) before marketing pushes.
3. **An AI-PDF wave (UPDF et al.) resets buyer expectations** to "PDF app = AI chat over documents." We are deliberately not there; if it becomes table stakes, BYOK is the suite-consistent answer (see LICENSING Pro tier) — never hosted compute.

## 3. The enemy (for voice and content)

The enemy is **the app zoo and the rent on it**: four single-format programs, each with its own updater, telemetry, account nag, and subscription — to do what is fundamentally *opening files on your own computer*. Punch at Acrobat-as-default-tax ("$240/yr to read and lightly annotate"), at cloud-first document suites, at Electron bloat-per-feature. Never punch at Sumatra or open source (we'd lose the room, and they're allies in spirit); never claim PDF-editing parity we don't have.

## 4. Proof points to build (no claim without a receipt)

From the audit's not-covered list — each becomes a site section, a blog post, and a comparison row:

| Proof point | How to get it | Where it goes |
|---|---|---|
| Cold start to first page (ms) vs Acrobat, Foxit, Sumatra, Typora | scripted launch benchmark, median of N runs, same hardware | Homepage "instant" claim; every compare page |
| Installer size + RAM footprint table | measure shipped NSIS + working set with 5 mixed docs open | "small and fast" claims; vs-Electron angle |
| "What ViewRight can touch" diagram | document PathBroker: granted-paths-only, token streams, zero network calls (audit §2 backend) | Security/privacy page — the broker is the diagram |
| Scanned-PDF fidelity gallery | the JBIG2/JPEG2000 wasm fix (CLAUDE.md) vs the same files in browser viewers | Blog post; PDF credibility |
| Keep-alive tab demo | 60-s video: 8 mixed-format tabs, instant switches, no reload flash (visibility-hidden fix) | Homepage, social clips |
| Session-restore demo | ✅ shipped — demo now buildable | Feature page |
| Image editing demo | crop/rotate/text-overlay in `src/documents/image/` Fabric editor | Feature page; differentiator vs Sumatra |
| Zero-telemetry statement | network capture during a full session: zero outbound | Privacy page; HN post anchor |

Rule (suite standard): no performance or privacy claim ships on the site without its artifact.

## 5. Website / marketing gaps

There is no product site yet — `site/` has privacy + terms pages and a blog under construction (memory: parallel blog effort in the same tree — coordinate, don't clobber). Build order:

1. **Hero + one compare page first** — "vs the app zoo" composite (Acrobat + Sumatra + Typora columns), not five thin pages. Every row keyed to a proof artifact or marked "coming."
2. **The broker diagram page** — least-access file model; this is the HN-bait equivalent of MailRight's no-middleman diagram.
3. **Pricing page with lifetime framing** — see LICENSING; "lifetime updates" is the correct and locked framing for ViewRight. One-time payment, no subscription, keeps working forever.
4. **SEO cluster** targeting: "markdown editor with pdf viewer," "open docx without word," "acrobat alternative just for reading," "sumatra alternative with editing," "local document viewer no cloud," "image editor with document viewer." Intent is fragmented across formats — that fragmentation *is* the positioning, lean into it.
5. **Trust signals:** signed-installer note + SmartScreen status (currently unsigned — gate everything; see RELEASE-RUNBOOK Phase 1), changelog page, scanned-PDF gallery.
6. **Waitlist → beta funnel** reusing the MailRight Worker pattern (KV + Resend already proven on mailright.cc; ViewRight deploy notes in memory say site is direct-upload Cloudflare Pages).

## 6. Marketing motion (lean, founder-led, zero ad spend at start)

1. **Ship Windows signing before any broad push** (RELEASE-RUNBOOK Phase 1). First-impression SmartScreen dialog kills early traction more than missing features.
2. **Benchmark doc → compare page → Show HN.** The HN angle is the broker + Tauri-not-Electron + lifetime license; lead with the access-model diagram.
3. **Niche communities before broad:** r/software, r/windowsapps, Hacker News, the Typora/Obsidian forums (carefully — "alongside your editor," not "replace it").
4. **Listicle outreach:** every "best PDF reader Windows" list (jopdf, windowsmode, smallppt — see audit sources) leads with the same five apps; the genuinely-new angle (multi-format edit+view+image-editing, local-first broker) is pitchable.
5. **No paid ads until** organic conversion exists and pricing is validated.

## 7. Sequencing — strategy gates on product (strategy never outruns code)

| Gate | Status | Unblocks |
|---|---|---|
| Retheme to locked spec (Sentient/Switzer/Spline Sans Mono, blue accent) | ✅ **DONE 2026-06-11** | ANY screenshot, video, site visual, store listing |
| Trust hygiene batch (temp files, prune, .bak, binary-reject) | ✅ **DONE 2026-06-11** | "respectful local app" claims |
| Session restore (file-backed tabs persist across relaunches) | ✅ **DONE 2026-06-11** | Public beta; any "daily driver" framing |
| Benchmark doc | Pending | Every speed/size claim, compare-page numbers |
| Signed Windows installer (+ SmartScreen reputation seasoning) | Pending | Distribution beyond friendlies; Show HN |
| License server (activate endpoint + signed manifest + checkout) | **Pending — server only** | Pricing page, any revenue |
| macOS notarization pipeline (audit §8, the one L item) | Pending | Mac release, "cross-platform" claims |

## 8. Open decisions (Adrian) — with recommendations

1. ~~Brand: enforce locked spec vs re-lock to shipped.~~ **DECIDED 2026-06-10 + SHIPPED 2026-06-11: Sentient/Switzer/Spline Sans Mono, blue accent (`#3B82F6` dark / `#0066F1` light) live in the app.**
2. **Lead story:** "one app for every document" (breadth) vs "local-first/private" (broker) vs "fast/small" (Tauri). Recommendation: **breadth as the spine, broker as the trust layer, speed as the proof.** Breadth is the only layer with no competitor parity; privacy and speed each have a free competitor at parity (Sumatra).
3. **PDF annotations: build or refuse?** Recommendation: **defer past v1, decide at first real user feedback.** It's the single biggest scope item (audit §3), it drags us into Acrobat's home turf, and the wedge (view PDFs, edit text formats + images) doesn't require it. If users churn specifically on it, revisit.
4. **Free tier shape** — **DECIDED (Adrian, 2026-06-13): all features free, always. Paid = lifetime updates only.** Pricing: Personal ~$24–29 (founders ~$15, 2 devices); Household ~$49–59 (founders ~$39, 5 devices). Anchored above Typora on breadth-per-dollar.
5. **ePub/MOBI roadmap** — Sumatra's remaining breadth edge. Recommendation: backlog, revisit post-launch; e-reader users are a different audience with strong free incumbents.
