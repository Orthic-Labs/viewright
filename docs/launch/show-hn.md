# Show HN Draft — ViewRight

_Status: draft for Adrian review. Pricing marked pending final lock._

---

## Title options

**Option A (lead with the file)**
`Show HN: ViewRight – open any document format from a 7 MB download (Windows)`

**Option B (lead with the install size comparison)**
`Show HN: ViewRight – a Tauri document viewer/editor that installs in 12 MB vs Typora's 326 MB`

**Option C (lead with the problem)**
`Show HN: ViewRight – one app for Markdown, DOCX, PDF, HTML, images; 7 MB installer (Windows)`

_Recommended: Option A. HN responds well to the concrete number upfront. "Any document format" is directionally accurate and lets the body explain the honest scope._

---

## Body comment

---

I built ViewRight because my workflow involved keeping Typora open for Markdown, Adobe Acrobat for PDFs, Word for DOCX, and an image editor on the side. Each app works fine in isolation. The switching cost and the combined disk/memory footprint started to bother me.

**What it actually does**

- Edits: Markdown/MDX, TXT, HTML, DOCX, and images (crop, rotate, text overlay, export)
- Views: PDF (read-only — no annotation layer yet)
- Also opens common text and code files (JSON, YAML, TypeScript, Python, SQL, shell scripts, logs) as plain text
- Semantic Markdown engine: callouts, FAQ blocks, step sequences, and comparison tables render natively without plugins
- Find with match-case, whole-word, and cross-document search across all open tabs simultaneously
- Command palette, heading outline, keep-alive tabs (switching is instant, no reload), session restore across relaunches, 8 themes

**Why it's small**

ViewRight is built on Tauri, not Electron. The installer is 7.2 MB and the installed program is ~12 MB because it uses the WebView2 runtime that ships with Windows instead of bundling a full Chromium copy. Typora's installer is 326 MB; Obsidian's is 350 MB. Both also use a Chromium engine, just bundled.

**The RAM situation — honest answer**

All three (ViewRight, Typora, Obsidian) are Chromium-based at runtime, so working-set RAM is in the same ballpark. Same machine, one document open, full process-tree working set:

| App | RAM (Markdown) |
|---|---|
| Typora | 503 MB |
| ViewRight | 538 MB |
| Obsidian | 625 MB |

ViewRight is not lighter than Typora on memory. The genuine wins are download size, installed footprint, and format breadth. For PDF specifically: ViewRight uses 848 MB vs Adobe Acrobat's ~1.1 GB with one PDF open, but Sumatra PDF is much lighter than both if all you need is PDF viewing.

**Privacy model**

There is no account, no cloud, no analytics, no telemetry. The app uses a PathBroker architecture: it can only access files you explicitly open through a dialog or drag-and-drop. It cannot read neighboring files, scan your disk, or follow relative paths outside what you've granted. The only outbound network calls are an update check (and license activation if you purchase update access).

**Pricing**

The app is free forever with all features — no trial, no paywall, no feature tiers. The paid product is lifetime update access: pay once and get every future version. The app keeps working without a license; you just don't get updates.

Pricing is not final-locked yet, but the current target is around $29 one-time for personal use (2 devices), $59 for household (5 devices), with founders pricing lower at launch.

**What it is not**

Not a PDF editor — there is no annotation or form-fill layer yet. Not a note-taking or PKM app. Not a replacement for Word if you need tracked changes or advanced formatting. Not cross-platform yet — the macOS build exists but is not signed or notarized, so Gatekeeper rejects it. Windows only for now.

**Looking for feedback on**

- Format gaps: which file types would make this actually replace your current setup?
- The RAM situation: does the honest comparison above land, or does "Chromium-based" feel like a cop-out?
- The PathBroker model: is it meaningfully different from how other Tauri apps handle file access, or is it mostly marketing framing?
- Pricing: does lifetime update access as a standalone product make sense, or does it just feel weird to pay for updates?

Repo: [GitHub link — pending] | Download: [viewright.cc — pending]

---

---

## Anticipated HN comments — prepared replies

### 1. "This is just Electron with a different name. Chromium RAM is Chromium RAM."

**Reply:**

Fair point, and I tried to be upfront about it in the body. Tauri uses the OS WebView2 runtime rather than bundling Chromium, which is why the download is 7 MB instead of 120+ MB. At runtime the working set is comparable to other WebView/Electron apps — I included a table with measured numbers. The real difference is the installer/installed size, not RAM.

If that distinction doesn't matter to you, that's a reasonable position. The format breadth argument has to stand on its own.

---

### 2. "Sumatra PDF is free, handles most of these formats, and uses almost no RAM. Why would I use this?"

**Reply:**

You probably wouldn't, if PDF viewing is most of what you need. Sumatra is great and I'm not trying to replace it for pure PDF reading.

The argument for ViewRight is the Markdown + DOCX editing side, not the PDF viewing side. If you edit Markdown and read PDFs in the same session, ViewRight means one open app instead of two. If that's not your workflow, Sumatra (or Typora + Sumatra) is the better answer.

---

### 3. "DOCX support in non-Word editors is always broken. Tables, tracked changes, styles — it always corrupts something."

**Reply:**

The DOCX implementation is real but scoped. I tested round-trips including CJK content, tables, and paragraphs. It handles the common authoring case. It does not handle tracked changes, complex styles, embedded objects, or anything approaching Acrobat feature parity.

That scope is intentional and should probably be clearer on the landing page. It is not "open any Word document and edit everything perfectly" — it's "edit the prose content without destroying the file."

---

### 4. "A 7 MB download sounds great until I realize it needs WebView2 installed. What if I'm on an old Windows build?"

**Reply:**

WebView2 ships with Windows 11 and Windows 10 (21H2 and later via Windows Update). On very old Windows 10 builds it might not be present, in which case the installer would need to fetch the WebView2 bootstrap separately.

This is a real tradeoff with the Tauri approach — the small download assumes WebView2 is already there. It is a safe assumption for most Windows 10/11 users today, but not universal. I should probably document the minimum Windows requirement more clearly.

---

### 5. "What's the business model? Free forever with lifetime updates sounds like it has an expiration date."

**Reply:**

The honest answer: the per-user marginal cost is zero (local-first, no server). If development stops, the free app keeps working. The lifetime update access price is set to be sustainable as a one-person project — not VC-backed growth, closer to how Typora was priced.

The risk is I stop maintaining it. That's real. The mitigation is that the free app is not crippled without updates — it just doesn't get new features or fixes.

---
