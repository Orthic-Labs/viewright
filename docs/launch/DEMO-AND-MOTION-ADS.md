> Historical (2026-09-29). Current state: docs/GO-TO-MARKET.md.

# ViewRight — Mac Demo Recording & Motion-Graphics Ad Brief

Updated: 2026-09-29 · App version at time of writing: **0.1.123**

This is the production brief for (1) recording a real screen demo of ViewRight on a Mac and
(2) turning that footage into a set of motion-graphics ads with **HyperFrames** (primary) or
**Remotion** (alternate). It ends with copy-paste agent prompts for both tools.

Canonical sources this brief was built from: `docs/FEATURES.md` (2026-08-28), `PRODUCT.md`,
`docs/GO-TO-MARKET.md`, `docs/COMPETITORS.md`, `src/settings/themes.ts`, `src/styles/index.css`,
`src/documents/FileTypeIcon.tsx`, `src-tauri/icons/`. If any of those change, they win over this file.

---

## 0. Before you record — claim guardrails

Every word on screen is a public claim. `GO-TO-MARKET.md` says every claim needs a receipt.

| Safe to say (current evidence) | Do not say |
|---|---|
| "Markdown, text & code, HTML, DOCX, images, and PDF in one app" | "Replaces Word / Acrobat / Office" |
| "No account. No cloud upload. No telemetry." | "100% private" / "military-grade" / "unhackable" |
| "Opens and edits files on your own disk" | "Perfect DOCX fidelity" — DOCX is **experimental** |
| "Edit existing PDF text, add text, highlight, draw, stamp" | "Full PDF editor" / "reflow paragraphs" / "fill forms" |
| "OCR for scanned PDFs" | "Lighter on RAM than X" (README benchmark says it isn't) |
| "Free app, every feature" | "Free trial" / "Pro features" (there are none) |
| "$39 once for lifetime updates" | Founder price ($29) — only if it is live on the day the ad runs |
| "Built on Tauri — no bundled Chromium" | A size number you did not re-measure on the recorded build |
| "Mac and Windows" — only if both current installers are published | Competitor prices — re-verify first (`COMPETITORS.md`) |

Stale sources to ignore while writing ad copy:
- Any older draft or post that says "PDF is read-only". `FEATURES.md` (2026-08-28) supersedes it:
  PDF text edit, add text, FreeText/Ink/Highlight/Stamp, and OCR are built. (`README.md` and
  `PRODUCT.md` were corrected on 2026-09-29.)
- `docs/launch/assets/viewright-hero.png` shows an old build (callout renders as literal `[!note]`).
  Re-shoot all stills from the build you record.

Size receipt: the last recorded Mac universal DMG was 0.1.111 at 23,069,852 bytes (~23 MB, `state.md`).
Re-measure the 0.1.123 DMG before putting "~23 MB" in an ad.

---

## 1. The creative core

**Product in one line:** ViewRight is one calm, local-first desktop app for the documents already on
your machine — Markdown, text, HTML, DOCX, images, and PDF.

**The enemy:** the *app zoo* — a text editor, a Markdown app, a browser, a word processor, a PDF suite,
and a photo editor, each with its own updater, account, and subscription.

**The promise:** *Six formats. One window. Files stay on your disk.*

**Brand personality (from `PRODUCT.md`):** calm, exact, capable. Quiet enough for long reading, honest
about limits. The ads should feel like a well-set book page that moves — not a SaaS launch reel.

**Anti-references:** generic SaaS dashboard, cloud suite, "AI" gradient landing page, code editor
pretending every file is a project. No neon, no glitch/RGB-split, no whoosh-heavy hype edits, no
fake 3D phones, no stock "person smiling at laptop".

**Hook library** (first 1.5 s of any ad):
1. "You don't have a document problem. You have an app-zoo problem."
2. "Six file types. Six apps. Or…"
3. "Fix a typo in a PDF. Without a subscription."
4. "Your files never leave your Mac."
5. "Markdown that renders while you type."
6. Pure visual: six file icons fly at the screen, one window catches them all.

**End card (all ads):** icon + `ViewRight` wordmark · "One app for your documents." ·
"Free app. Every feature." · `viewright.cc` · (platform line only if true on ship day).

---

## 2. Visual system for video

### 2.1 Color tokens (pulled from the app)

Default light theme — **ViewRight Paper** (`src/styles/index.css` fallback / `themes.ts`):

| Token | Hex | Use in ads |
|---|---|---|
| `ink` / reader surface | `#F7F3EC` | primary background (warm paper) |
| `panel` | `#FFFDF8` | cards, lifted windows |
| `panel-2` | `#EDE8DF` | secondary surfaces, grid lines |
| `line` | `#E2DAD1` | hairlines, rules |
| `paper` (text) | `#211C18` | headlines, body |
| `muted` | `#6E665F` | captions, secondary text |
| `primary` (ViewRight blue, light) | `#0C6AA5` | accent, underline sweeps, CTA |
| `chrome` | `#1B2540` | dark bands, window chrome |
| `chrome-paper` | `#F7F3EC` | text on chrome |

Dark theme — **ViewRight Night**:

| Token | Hex |
|---|---|
| `chrome` (deepest) | `#0B0F18` |
| `ink` | `#111722` |
| `panel` | `#1A2030` |
| `paper` (text) | `#F4EFE7` |
| `muted` | `#A39A91` |
| `primary` (ViewRight blue, dark) | `#3FA3DE` |

Format badge colors (`src/documents/FileTypeIcon.tsx` — use these, don't invent new ones):

| MD | TXT | PDF | DOCX | HTML | IMG | MDX | WEB |
|---|---|---|---|---|---|---|---|
| `#2F7D45` | `#68707A` | `#B83A2F` | `#1F5FAE` | `#B45424` | `#8A3B8E` | `#7A5CAE` | `#0F737A` |

Badge text is white; contrast is enforced ≥ 4.5:1 by `FileTypeIcon.test.tsx`.

### 2.2 Type

All files live in `public/fonts/` — copy them into the ad project, don't hot-link.

| Role | Font | File |
|---|---|---|
| Wordmark only | **Tanker** 400 | `Tanker-400.woff2` |
| Headlines (editorial) | **Sentient** (variable) | `Sentient-Variable.woff2` |
| UI-style labels, captions | **Inter** (variable) | `Inter-Variable.woff2` |
| Accent only — file names, shortcuts, extensions | **Spline Sans Mono** | `SplineSansMono-Variable.woff2` |

Rules: mono is an **accent**, never body copy (that's what made the app read as a terminal — see the
typography decision in `PRODUCT.md §4`). Headline max 6 words. Sentient headlines at 600–700 weight,
tight tracking (−1%). Keyboard shortcuts render as keycaps in Spline Sans Mono: `⌘ ⇧ P`.

### 2.3 Logo & icon assets

- App icon: `src-tauri/icons/icon.png` (512², blue `V` chevron on near-black rounded square),
  `icon.icns` for the Mac look.
- Per-format icons: `src-tauri/icons/filetypes/viewright-{markdown,text,pdf,docx,html,image}.icns`
  (preview sheet: `filetypes/preview.png`). Export PNGs with `sips -s format png X.icns --out X.png`.
- UI icon vocabulary: **Phosphor** (`@phosphor-icons/react`), regular weight; fill for active.
- The `V` chevron is the signature shape: use it as a mask wipe (a downward "into the document"
  motion), never distort or recolor it outside the blue values above.

### 2.4 Motion language

- **Easing:** `cubic-bezier(0.22, 1, 0.36, 1)` (GSAP `expo.out`/`power3.out`) for entrances;
  `power2.inOut` for camera moves. **No bounce, no elastic, no overshoot > 2%.**
- **Durations:** UI-scale moves 350–600 ms; camera push-ins 800–1200 ms; holds ≥ 1.2 s on any text a
  viewer must read.
- **Camera:** footage lives inside a floating macOS window card (12 px radius, soft shadow
  `0 30px 80px rgba(33,28,24,.18)` on Paper). Push-ins scale the footage 1.0 → 1.6–2.2 toward the
  action point; ease out; hold; pull back. Max one zoom per shot.
- **Transitions:** hard cut on the beat, horizontal panel slide (like a tab switch), or the `V`
  chevron mask wipe. Theme flip Paper → Night (a real app feature) is the hero transition.
- **Texture:** flat paper `#F7F3EC` with an optional 1 px `#E2DAD1` baseline grid at 8 px. No
  gradients except a very soft vignette on dark scenes.
- **Text reveals:** word-by-word rise (12 px, 60 ms stagger) or a blue `#0C6AA5` underline sweep under
  the key word. Never type-on for more than 8 characters.
- **Cursor:** keep the real cursor; add a 36 px soft ring (`#0C6AA5` at 25%) on clicks, 250 ms.

### 2.5 Audio

- Music: minimal, warm, 90–110 BPM (felt piano / soft plucks / light percussion). No EDM drops.
- SFX: soft key clicks, a paper-slide for tab switches, one gentle "settle" tone on the end card.
  Mix SFX at −18 LUFS under music; master at −14 LUFS integrated for social.
- All social cuts must work **muted**: burn in captions.

---

## 3. Part A — Recording the demo on your Mac

### 3.1 Machine prep (do once)

1. **Clean profile.** Create a macOS user "Demo" (or quit ViewRight and move
   `~/Library/Application Support/app.viewright` aside — restore it afterwards). No personal file
   names in recents, no personal wallpaper.
2. **Install the exact build** you're advertising (0.1.123 notarized DMG). Note the version for the
   receipt.
3. **Focus mode on** (Do Not Disturb), quit Slack/Mail/Messages, hide menu-bar clutter.
4. **Dock:** System Settings → Desktop & Dock → auto-hide. **Wallpaper:** solid color `#1B2540`
   (ViewRight chrome navy) or `#F7F3EC` — it's replaced in the edit, but keeps edges clean.
5. **Display:** record on the internal Retina display at *Default* scaling, or an external 4K at
   "looks like 1920×1080". You want ≥ 2× pixels so push-ins to 2× stay sharp.
6. **Pointer:** System Settings → Accessibility → Display → Pointer size one notch up; turn **off**
   "Shake to locate".
7. **Appearance:** Light (for Paper takes), Dark (for Night takes). Match macOS to the ViewRight theme
   so the traffic lights and menus agree.
8. **Keystroke overlay (optional):** KeyCastr, only if you won't add keycaps in the edit. Prefer adding
   keycaps in motion (cleaner).

### 3.2 ViewRight settings for recording

- Theme: **ViewRight Paper** for the master takes; re-record S05, S13 and the end-card plate in
  **ViewRight Night** for dark variants.
- Interface font: Inter (default). Reading typography: default (Sentient).
- Zoom: reset to 100% (`⌘0`) in every document before each take.
- Settings → Privacy: `Restore session` **on** (needed for S15), but start each take from a
  known tab set.
- Autosave: leave off so the dirty dot / `⌘S` moment is visible.
- Updates: disable prompts for the session so no banner appears mid-take.

### 3.3 Window size (repeatable framing)

Pin the window to an exact size before every take (points, not pixels):

```bash
# 16:9 master — 1600×900 pt → 3200×1800 px on Retina
osascript -e 'tell application "System Events" to tell process "ViewRight" to set position of front window to {160, 90}' \
          -e 'tell application "System Events" to tell process "ViewRight" to set size of front window to {1600, 900}'

# Tall variant for 9:16 / 4:5 crops — 1080×1350 pt
osascript -e 'tell application "System Events" to tell process "ViewRight" to set size of front window to {1080, 1350}'
```

(Grant Terminal Accessibility permission the first time.)

### 3.4 Capture settings

- **Tool:** OBS (Display capture or macOS Screen Capture source, 60 fps, CQP 14 / Apple VT HEVC high
  quality) or the built-in `⌘⇧5` → *Record Selected Portion* around the window. Record **raw** — no
  Screen Studio auto-zoom; the motion project owns every zoom so shots stay consistent.
- **Frame rate:** 60 fps constant. **Audio:** off (music/SFX added later).
- **Take discipline:** one clip per shot, 2 s of stillness before and after the action, cursor parked
  off the action point at start. Name files `S06_pdf-edit_take2.mov`.
- **Transcode for the motion tools** (headless Chrome can't seek ProRes/HEVC reliably):

```bash
for f in footage/raw/*.mov; do
  ffmpeg -i "$f" -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p \
         -r 60 -g 30 -movflags +faststart -an "footage/$(basename "${f%.*}").mp4"
done
```

`-g 30` keeps a keyframe every 0.5 s so frame-accurate seeking during render is fast and exact.

### 3.5 Demo document kit

Create a folder `~/Demo/ViewRight Demo/` with realistic but fictional content (no real clients, no
real people). Use the fictional company **Northwind Studio**.

| File | Purpose | Must contain |
|---|---|---|
| `Q4 Plan.md` | Markdown wedge | H1, callout `> [!NOTE]`, GFM table, task list, `==highlight==`, Mermaid flowchart, KaTeX line, code block |
| `Launch Checklist.md` | long doc for distraction-free + outline | 8+ H2 sections, ~1,500 words |
| `Services Agreement.pdf` | PDF view + edit | 4–6 pages, outline/bookmarks, embedded standard fonts, one planted typo "recieve" on p.2 |
| `Scanned Invoice.pdf` | OCR | a genuine scan (print → scan, or phone photo → PDF), upright, clean background |
| `Proposal.docx` | DOCX edit | simple styles, one table, the word "Acme" ×4 for replace — keep it simple (DOCX is experimental; don't film a torture test) |
| `site/index.html` + `site/style.css` + `site/app.js` | HTML interactive + safe edit | a small landing page with a working JS toggle/counter and a same-folder stylesheet |
| `Screenshots/01.png … 05.png` | image paging, crop, adjust, text | five varied 16:10 screenshots/photos, natural names |
| `config.yaml`, `events.json` | code/text | 40–80 lines each, readable |

Starter for `Q4 Plan.md`:

````markdown
---
title: Q4 Plan
owner: Northwind Studio
---

# Q4 Plan

> [!NOTE]
> Ship the redesign before the holiday freeze.

| Workstream | Owner | Status |
|---|---|---|
| Website refresh | Mara | ==On track== |
| Pricing page | Theo | At risk |
| Docs migration | Ines | Done |

- [x] Kickoff
- [x] Research synthesis
- [ ] Final review

```mermaid
flowchart LR
  Draft --> Review --> Ship
```

Budget check: $$C = \sum_{i=1}^{n} h_i \cdot r$$
````

### 3.6 Shot list

Shortcuts are Mac (`⌘` works everywhere `Ctrl` does). Each shot = one clip. ★ = used in 3+ ads.

| # | Shot | Setup | Action (exactly) | Length |
|---|---|---|---|---|
| S01 ★ | **Finder open** | Finder window of the demo folder beside ViewRight's closed state | Double-click `Q4 Plan.md` → ViewRight launches with it | 6 s |
| S02 ★ | **Markdown live edit** | `Q4 Plan.md` open, cursor at end of callout | Type a new line in the table row; type `==done==` and watch it highlight; tick a task box | 12 s |
| S03 | **Callout renders** | empty line under H1 | Type `> [!TIP]` + text → it becomes an admonition | 6 s |
| S04 | **Mermaid + math** | scroll to the diagram | Slow scroll through diagram, math, code block | 6 s |
| S05 ★ | **Drag in the zoo** | ViewRight with one tab; Finder with the other files | Select PDF, DOCX, HTML, PNG, YAML → drag into window → tabs appear | 6 s |
| S06 ★ | **Tab cycle** | six tabs open, one per format | `⌘1` … `⌘6`, hold ~1.2 s on each | 9 s |
| S07 | **PDF read** | `Services Agreement.pdf` | Open thumbnails, click page 3, open outline, jump to "Renewal" | 8 s |
| S08 ★ | **PDF typo fix** | p.2, typo visible | Enter Edit PDF → click "recieve" → fix to "receive" → click away → `⌘S` | 10 s |
| S09 | **PDF annotate** | any page | Highlight a clause, add a FreeText note, draw a quick Ink mark | 8 s |
| S10 | **OCR** | `Scanned Invoice.pdf` | Run OCR on the page → `⌘F` "total" → match highlights on the scan | 10 s |
| S11 | **DOCX replace** | `Proposal.docx` | `⌘F` → expand the Replace row → "Acme" → "Northwind" → Replace all → `⌘S` (don't use `⌘H` — on Mac it hides the app) | 8 s |
| S12 ★ | **HTML interactive** | `site/index.html` in Interactive mode | Click the working toggle/counter (scripts run, sandboxed) | 5 s |
| S13 | **HTML safe edit** | switch to Safe | Double-click headline → retype → toolbar bold → Done | 8 s |
| S14 | **HTML source drawer** | Interactive | Open the Source drawer from the HTML toolbar → change a CSS color → preview updates | 7 s |
| S15 ★ | **Image paging** | `Screenshots/01.png` | `→` `→` `→` through the folder | 5 s |
| S16 | **Image edit** | `03.png` | Crop to 16:9 → Adjust brightness/contrast → add text overlay → export | 12 s |
| S17 | **Code/text** | `config.yaml` | Scroll, `⌘F` a key, replace a value | 6 s |
| S18 ★ | **Find across tabs** | six tabs | Sidebar content search "Northwind" → hits in MD, PDF, DOCX | 7 s |
| S19 ★ | **Command palette + theme flip** | Paper theme | `⌘⇧P` → type "theme" → pick ViewRight Night (whole app flips) | 6 s |
| S20 | **Distraction-free** | `Launch Checklist.md` | `⌘⇧F` → chrome fades → slow scroll → `⌘⇧F` back | 8 s |
| S21 | **Session restore** | six tabs | `⌘Q` → relaunch from Dock → all tabs return | 8 s |
| S22 | **Offline proof** | Control Center visible | Turn Wi-Fi off → open & edit & save a file | 10 s |
| S23 | **Mac file associations** | Settings → File associations | Show the format groups; set Markdown default | 6 s |
| S24 | **Privacy panel** | Settings → Privacy | Slow pan over local diagnostics toggle / restore session | 4 s |
| S25 | **Clean plates** | one beautiful Markdown page, cursor hidden | 10 s of stillness in Paper and in Night (end-card backgrounds) | 2×10 s |

Also capture stills (`⌘⇧4` + Space on the window, 2× PNG) of each format at rest for posters,
thumbnails, and the Product Hunt gallery.

### 3.7 Full demo cut (60–90 s, no motion graphics)

For the website / Product Hunt: S01 → S02 → S05 → S06 → S08 → S11 → S12 → S15 → S18 → S19 → S21 →
end card. Light zooms only; lower-third captions in Inter naming each action ("Fix a PDF typo",
"Replace across a DOCX"). This is the "honest walkthrough" and should run at real speed.

---

## 4. Part B — Motion-graphics ad set

### 4.1 Deliverables matrix

| ID | Name | Length | Ratios | Primary channel |
|---|---|---|---|---|
| AD1 | The App Zoo | 30 s | 16:9, 9:16, 1:1 | YouTube pre-roll, X, LinkedIn, Product Hunt |
| AD2 | One Window | 15 s | 9:16, 4:5 | Reels, TikTok, Shorts |
| AD3 | Stays On Your Mac | 20 s | 16:9, 9:16 | X, LinkedIn, Reddit |
| AD4 | Fix the PDF | 12 s | 9:16, 1:1 | Reels/Shorts, X |
| AD5 | Markdown, Rendered | 15 s | 16:9, 9:16 | X, dev communities |
| AD6 | Bumper | 6 s | 16:9, 9:16 | YouTube bumper, retargeting |

Sizes: 16:9 = 1920×1080, 9:16 = 1080×1920, 4:5 = 1080×1350, 1:1 = 1080×1080. 30 fps for social, 60 fps
master for the website. H.264 High, yuv420p, AAC 320 kbps, −14 LUFS.

**Vertical safe zone:** keep all text/logo inside x 90–990, y 220–1500 on 1080×1920 (platform UI covers
the bottom ~420 px and top ~220 px).

### 4.2 AD1 — "The App Zoo" (30 s, hero)

| Time | Visual | On-screen text | Motion / audio |
|---|---|---|---|
| 0.0–2.0 | Paper background. Six generic app tiles pop in on a grid (text editor, Markdown app, browser, word processor, PDF suite, photo editor — **generic silhouettes, no real logos**) | "Six file types." | Tiles rise 12 px + fade, 80 ms stagger; soft key-tap SFX per tile |
| 2.0–4.5 | Each tile sprouts an "Update available" badge, a sign-in chip, and a "$/mo" tag | "Six apps. Six updaters. Six logins." | Badges snap in on beat; slight camera push 1.0→1.08 |
| 4.5–6.0 | Tiles jostle, overlap, clutter | "You don't have a document problem." | Mild shake (≤ 4 px), then freeze |
| 6.0–7.5 | Freeze → tiles collapse into one point → ViewRight `V` chevron mask wipes open | "You have an app-zoo problem." | Chevron wipe, paper-slide SFX |
| 7.5–11.0 | Floating Mac window: **S05** drag-in, tabs appear | "One window." | Window card rises; push-in on tab bar |
| 11.0–17.0 | **S06** tab cycle; each tab gets its colored format badge flying to a row at the bottom (MD, PDF, DOCX, HTML, IMG, TXT) | "Markdown. PDF. DOCX. HTML. Images. Text." (word per tab) | Horizontal slide per tab, badge colors from §2.1 |
| 17.0–20.0 | **S08** PDF typo fix, zoom 2× on the word | "Even fix the PDF." | Push-in, click ring, blue underline sweep under "receive" |
| 20.0–23.0 | **S02** Markdown live edit | "Markdown that renders as you type." | Push-in on highlight |
| 23.0–26.0 | Window pulls back; three lines stack | "No account. No upload. No telemetry." | Word rise; hold 1.5 s |
| 26.0–30.0 | **S19** theme flip Paper → Night as transition to end card | Wordmark · "One app for your documents." · "Free app. Every feature." · viewright.cc | Settle tone; logo holds 2 s |

Optional VO (calm, unhurried, ~65 words): *"Six file types. Six apps. Six updaters. Six logins. You don't have a
document problem — you have an app-zoo problem. ViewRight opens Markdown, PDF, Word documents, HTML,
images and text in one window. Edit them. Search across them. Even fix the typo in a PDF. No account.
No upload. No telemetry. ViewRight. Free app, every feature."*

### 4.3 AD2 — "One Window" (15 s, vertical, no VO)

| Time | Visual | Text |
|---|---|---|
| 0–1.5 | Six file-type icons (`filetypes/*.icns` → PNG) fly toward camera from all edges | "6 file types" |
| 1.5–3 | They snap into the tab bar of a ViewRight window (tall take) | "1 app" |
| 3–10 | **S06** tab cycle, each tab 1.1 s, badge label pinned top in mono (`.md` `.pdf` `.docx` `.html` `.png` `.yaml`) | extension label per tab |
| 10–12.5 | **S18** find across tabs — hits light up in three tabs | "Search all of them at once" |
| 12.5–15 | End card (Night) | "ViewRight · Free app. Every feature." |

### 4.4 AD3 — "Stays On Your Mac" (20 s)

| Time | Visual | Text |
|---|---|---|
| 0–2.5 | Dark (`#0B0F18`). A file icon drifts toward a cloud outline… and stops short, returns to a Mac window | "Your files never leave your Mac." |
| 2.5–6 | **S22** Wi-Fi off in Control Center → open/edit/save still works | "Works offline." |
| 6–10 | Diagram: a file → a small lock "token" → a gate drawn in accent blue → the file. Text is plain, not jargon | "The app only touches files you open." |
| 10–14 | **S24** privacy settings pan | "No account. No telemetry. Diagnostics stay on-device." |
| 14–17 | **S01** Finder double-click → opens | "Your disk. Your files." |
| 17–20 | End card | "ViewRight · Free app. Every feature." |

Claim note: "never leave your Mac" is true for opening/editing/saving. Outbound calls exist only for
user-driven update/license checks, external links, and remote resources a document itself references
(`FEATURES.md → Privacy`). Keep the wording scoped to *your files*, not "zero network".

### 4.5 AD4 — "Fix the PDF" (12 s)

| Time | Visual | Text |
|---|---|---|
| 0–1.5 | Extreme close-up of "recieve" on the PDF, red squiggle drawn in motion | "Typo in a PDF?" |
| 1.5–7 | **S08** at 2× — click, retype, click away | "Click. Fix. Save." (one word per action) |
| 7–9.5 | **S09** highlight + note, quick | "Highlight. Note. Draw." |
| 9.5–12 | End card | "No PDF subscription needed for everyday fixes." · ViewRight |

Do not show a paragraph reflow or form fill — not built.

### 4.6 AD5 — "Markdown, Rendered" (15 s)

| Time | Visual | Text |
|---|---|---|
| 0–2 | Split: raw Markdown source (mono) on left, blank right | "Markdown…" |
| 2–4 | Right side resolves into the rendered page (callout, table, Mermaid) — then the split merges into one live surface | "…rendered while you type." |
| 4–9 | **S02** + **S03** live editing | "Callouts. Tables. Tasks. Mermaid. Math." |
| 9–12 | **S20** distraction-free reading | "Read without the chrome." |
| 12–15 | End card, with a small line "Plus PDF, DOCX, HTML, images." | ViewRight |

### 4.7 AD6 — Bumper (6 s)

0–2 s S06 tab cycle at 2× speed · 2–4 s "Six formats. One window." · 4–6 s end card. No VO.

---

## 5. Tool choice

**Recommendation: HyperFrames.** Compositions are plain HTML/CSS/GSAP, so the app's own tokens and
`woff2` fonts drop in unchanged, and it's built to be driven by a coding agent (Claude Code plugin
available). Use **Remotion** instead if you want React components, frame-exact `spring`/`interpolate`
maths, or Remotion Lambda for batch renders — check Remotion's license terms for your company size.

### 5.1 HyperFrames setup

Requires Node 22+ and FFmpeg (`brew install node ffmpeg`).

```bash
npx hyperframes init viewright-ads
cd viewright-ads
claude plugin marketplace add heygen-com/hyperframes
claude plugin install hyperframes@hyperframes     # then /hyperframes:hyperframes in Claude Code
npx hyperframes preview                            # live preview
npx hyperframes render                             # MP4 out
```

Core composition contract (from the HyperFrames README): a root element with
`data-composition-id`, `data-start`, `data-width`, `data-height`; every timed element has
`class="clip"`, `data-start`, `data-duration`, `data-track-index`; the GSAP timeline is created
`paused: true` and registered on `window.__timelines[<composition-id>]` so the renderer can seek it.

### 5.2 Remotion setup

```bash
npx create-video@latest viewright-ads-remotion   # pick the blank TypeScript template
cd viewright-ads-remotion
npx remotion studio                              # preview
npx remotion render AppZoo16x9 out/ad1-16x9.mp4  # render one composition
```

One `<Composition>` per ad × ratio in `src/Root.tsx`; footage via `<OffthreadVideo src={staticFile(...)} />`;
timing with `<Sequence from durationInFrames>`; motion with `interpolate` + `Easing.bezier(0.22,1,0.36,1)`
(use `spring` only with high damping — no bounce).

### 5.3 Shared asset layout

```
viewright-ads/
  assets/
    footage/        S01_finder-open.mp4 … S25_plate-night.mp4   (transcoded, §3.4)
    stills/         format stills, 2× PNG
    brand/          icon.png, icon-1024.png, filetypes/{md,txt,pdf,docx,html,img}.png
    fonts/          Tanker-400, Sentient, Inter, SplineSansMono (.woff2 from public/fonts)
    audio/          music.wav, sfx/{tap,slide,settle}.wav
  brand.css         :root tokens from §2.1 + @font-face from §2.2
  compositions/     ad1-app-zoo/, ad2-one-window/, ad3-local/, ad4-pdf/, ad5-markdown/, ad6-bumper/
  out/
```

---

## 6. Copy-paste agent prompts

### 6.1 Master prompt — HyperFrames (paste into Claude Code inside `viewright-ads/`)

```text
/hyperframes:hyperframes

You are producing a set of motion-graphics ads for ViewRight, a calm, local-first Mac/Windows
desktop app that opens and edits Markdown, text & code, HTML, DOCX, images, and PDF in one window.
No account, no cloud upload, no telemetry. Free app with every feature; $39 once buys lifetime
updates. Brand personality: calm, exact, capable — a well-set book page that moves. NOT a SaaS hype
reel: no neon, no glitch, no bounce/elastic easing, no fake 3D devices, no stock people, no real
third-party logos.

ASSETS (already in ./assets):
- footage/S01…S25 *.mp4 — raw 60 fps screen recordings of the real app (shot list in the brief).
- brand/icon.png (blue V chevron app icon), brand/filetypes/{md,txt,pdf,docx,html,img}.png.
- fonts/: Tanker-400.woff2 (wordmark ONLY), Sentient-Variable.woff2 (headlines),
  Inter-Variable.woff2 (labels/captions), SplineSansMono-Variable.woff2 (accent ONLY: file
  extensions, keycaps like ⌘⇧P).
- audio/music.wav, audio/sfx/{tap,slide,settle}.wav.

BRAND TOKENS — create brand.css with these and use nothing else:
Paper (light, default): bg #F7F3EC, card #FFFDF8, surface2 #EDE8DF, line #E2DAD1, text #211C18,
muted #6E665F, accent #0C6AA5, chrome #1B2540, text-on-chrome #F7F3EC.
Night (dark): deepest #0B0F18, bg #111722, card #1A2030, text #F4EFE7, muted #A39A91, accent #3FA3DE.
Format badges (white text): MD #2F7D45, TXT #68707A, PDF #B83A2F, DOCX #1F5FAE, HTML #B45424,
IMG #8A3B8E.

MOTION RULES:
- Entrances ease cubic-bezier(0.22,1,0.36,1) (GSAP "expo.out"), 350–600 ms; camera moves
  "power2.inOut", 800–1200 ms. No overshoot.
- Screen footage always sits inside a floating macOS-style window card: 12 px radius, shadow
  0 30px 80px rgba(33,28,24,.18) on Paper. Push-ins scale footage 1.0→1.6–2.2 toward the action,
  hold, pull back. One zoom per shot max.
- Text: headline max 6 words, Sentient 650, tracking -1%; word-by-word rise 12 px, 60 ms stagger;
  key word gets a 3 px #0C6AA5 underline sweep. Every readable line holds ≥ 1.2 s.
- Click moments: 36 px ring, accent at 25% opacity, 250 ms.
- Transitions: hard cut on beat, horizontal slide (like switching tabs), or a mask wipe in the
  shape of the V chevron from brand/icon.png. The Paper→Night theme flip in footage S19 is the hero
  transition into end cards.
- Background: flat #F7F3EC with optional 1 px #E2DAD1 8 px baseline grid; dark scenes #0B0F18 with a
  very soft vignette.
- Captions burned in (all ads must work muted). Music under, SFX -18 LUFS, master -14 LUFS.

END CARD (every ad, last 2.5–4 s): app icon, "ViewRight" in Tanker, "One app for your documents.",
"Free app. Every feature.", "viewright.cc". Logo holds ≥ 2 s. Settle SFX.

COMPOSITIONS TO BUILD (one composition per ad × ratio; 1920×1080, 1080×1920, 1080×1350, 1080×1080;
30 fps). For vertical, keep all text/logo within x 90–990, y 220–1500.
AD1 "The App Zoo" 30 s (16:9, 9:16, 1:1) — follow storyboard §4.2 of the brief exactly:
  0–2 six GENERIC app tiles (text editor, Markdown app, browser, word processor, PDF suite, photo
  editor) rise in a grid "Six file types." · 2–4.5 each gets an "Update available" badge, a sign-in
  chip and a "$/mo" tag "Six apps. Six updaters. Six logins." · 4.5–6 clutter "You don't have a
  document problem." · 6–7.5 collapse → V chevron wipe "You have an app-zoo problem." · 7.5–11 S05
  drag-in "One window." · 11–17 S06 tab cycle, a colored format badge per tab lines up at the bottom,
  one word per tab "Markdown. PDF. DOCX. HTML. Images. Text." · 17–20 S08 at 2× "Even fix the PDF."
  with underline sweep under the corrected word · 20–23 S02 "Markdown that renders as you type." ·
  23–26 "No account. No upload. No telemetry." · 26–30 S19 theme flip → end card.
AD2 "One Window" 15 s (9:16, 4:5) — §4.3.
AD3 "Stays On Your Mac" 20 s (16:9, 9:16) — §4.4.
AD4 "Fix the PDF" 12 s (9:16, 1:1) — §4.5.
AD5 "Markdown, Rendered" 15 s (16:9, 9:16) — §4.6.
AD6 Bumper 6 s (16:9, 9:16) — §4.7.

COPY GUARDRAILS — never write: "replaces Word/Acrobat/Office", "full PDF editor", "perfect DOCX",
"100% private", "lighter on RAM", "free trial", "Pro", any competitor price, any installer size,
"$29". Allowed PDF verbs: view, search, edit existing text, add text, highlight, draw, stamp, OCR.

WORKFLOW:
1. Create brand.css and a shared components file (window card, keycap, format badge, caption,
   end card, chevron wipe) before any ad.
2. Build AD6 first as the style test; render it and show me 4 frames (0.5 s, 2 s, 4 s, 5.5 s).
3. After I approve the style, build AD1 16:9, then its 9:16 and 1:1 re-layouts (re-compose, don't
   just crop), then AD2–AD5.
4. After each render, extract frames at every scene boundary and check: text inside safe zones,
   nothing clipped, no text under 36 px on 1080-wide, contrast ≥ 4.5:1, footage never upscaled past
   2.2×, fonts actually loaded (not fallback).
5. Output to out/<ad>-<ratio>.mp4 and a contact sheet PNG per ad.
```

### 6.2 Master prompt — Remotion variant

Use the same text as 6.1 with these substitutions:

```text
Build this in Remotion (TypeScript). Register one <Composition> per ad × ratio in src/Root.tsx
(ids like AppZoo16x9, AppZoo9x16, OneWindow9x16 …) at 30 fps. Put assets under public/ and load
with staticFile(). Play footage with <OffthreadVideo>, sequence scenes with <Sequence from
durationInFrames>, animate with interpolate(frame, …, {easing: Easing.bezier(0.22,1,0.36,1),
extrapolateRight: "clamp"}); if you use spring(), set damping ≥ 200 so nothing bounces. Load fonts
with @font-face in a global CSS file and gate rendering with delayRender/continueRender until
document.fonts.ready. Make shared components (WindowCard, Keycap, FormatBadge, Caption, EndCard,
ChevronWipe) in src/components. Render with `npx remotion render <id> out/<id>.mp4` and verify
frames with `npx remotion still <id> --frame=<n>`.
```

### 6.3 Single-shot prompt (quick one-off ad)

```text
Make a 15-second 9:16 ad for ViewRight using footage/S06_tab-cycle.mp4 and footage/S08_pdf-edit.mp4.
Paper background #F7F3EC, headlines in Sentient, labels in Inter, accent #0C6AA5, mono only for file
extensions. Beats: 0–1.5 s "6 file types" with six format badges (MD #2F7D45, PDF #B83A2F,
DOCX #1F5FAE, HTML #B45424, IMG #8A3B8E, TXT #68707A) flying in · 1.5–9 s S06 in a floating window
card, extension label per tab · 9–12.5 s S08 zoomed 2× "Even fix the PDF." · 12.5–15 s end card:
icon, "ViewRight" in Tanker, "Free app. Every feature.", viewright.cc. Calm easing, no bounce, all
text inside y 220–1500. Burn in captions.
```

---

## 7. Pre-publish checklist

- [ ] Footage recorded from the build that is live for download, version noted: `0.1.___`
- [ ] No personal data in any frame (recents, Finder sidebar, menu bar, notifications, file paths)
- [ ] Every on-screen claim appears in the "safe" column of §0, or has a fresh receipt in `state.md`
- [ ] Platform line ("Mac and Windows") matches what's actually published on R2/RightApps that day
- [ ] Price on the end card matches the live `viewright.cc/pricing/`
- [ ] No third-party logos or trademarks in the app-zoo tiles
- [ ] Font licenses: Sentient/Switzer (ITF FFL, `public/fonts/LICENSE-fontshare.txt`) permit this use;
      confirm Tanker's license too (Fontshare ITF FFL)
- [ ] Music/SFX licensed for paid social
- [ ] Watched every ratio muted on a phone at arm's length; captions readable
- [ ] Loudness −14 LUFS integrated, true peak ≤ −1 dBTP
- [ ] Final files named `viewright_<ad>_<ratio>_<len>s_v<n>.mp4`
