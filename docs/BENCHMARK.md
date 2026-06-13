# ViewRight Benchmark — Proof Artifact

**Date:** 2026-06-13  
**Purpose:** Source of truth for any public claims about ViewRight size, footprint, and memory use. README, blog posts, and marketing copy cite this document. Do not publish a number that is not in this file.

---

## Methodology

**Machine:** Same Windows 11 workstation for all measurements (single machine, no cross-machine comparison).

**Condition:** One document open per app, app fully loaded and idle. No other documents open. Apps were launched fresh for each measurement; no prior session state loaded.

**RAM metric:** Full process-tree working set — the parent process plus all child processes, summed by walking the parent-PID tree. This is what Windows Task Manager reports as "Memory" when you expand the full process group. It is not the RSS of a single process. It captures the WebView2/Chromium renderer(s), GPU process, and any helper processes that belong to the app.

- Markdown editors: one `.md` file open.
- PDF viewers: one `.pdf` file open (same document across ViewRight and Acrobat).

**Download / installer size:** measured from the actual installer file on disk before installation.

**Installed footprint:** measured as the total on-disk size of the program directory after a clean install (Windows "Program Files" entry or equivalent). Does not include user data, config, or cache directories.

---

## Measurements

### Download and installed size

| App | Download / installer | Installed program footprint |
|---|---|---|
| ViewRight | **7.2 MB** | ~12 MB |
| Typora | — | 326 MB |
| Obsidian | — | 350 MB |
| Adobe Acrobat | — | 1,895 MB |

ViewRight is small at download because Tauri uses the operating system's already-installed WebView2 runtime rather than bundling a full copy of Chromium. The runtime is already present on Windows 11 and most updated Windows 10 machines. The ~12 MB program directory is what the app itself adds on top of that.

### RAM — one document open, process tree, working set

| App | Document type | RAM (process tree, working set) |
|---|---|---|
| ViewRight | Markdown | 538 MB |
| Typora | Markdown | 503 MB |
| Obsidian | Markdown | 625 MB |
| ViewRight | PDF | 848 MB |
| Adobe Acrobat | PDF | ~1,100 MB |

### Competitor pricing (re-verify before publishing — captured 2026-06-10)

| App | Pricing |
|---|---|
| Adobe Acrobat | $155.88–$239.88 / year |
| Typora | $14.99 one-time (15-day trial, then paid) |
| Obsidian | Free for personal use |
| Sumatra PDF | Free |

---

## Honest Analysis

### Where ViewRight genuinely wins

**Download size.** At 7.2 MB, ViewRight is orders of magnitude smaller than any Electron-based or bundled-Chromium app. Typora and Obsidian ship their own Chromium; that alone accounts for most of their install size. This is a real, structural difference — not a tuning win.

**Installed footprint.** ~12 MB versus 326–1,895 MB. For a document editor, this matters on constrained machines and for users who are cautious about what they install.

**Format breadth per install dollar.** ViewRight edits Markdown, MDX, HTML, DOCX, TXT, and images, and views PDF — from a single 7.2 MB download. Most alternatives cover one or two formats; covering the full range typically means running several apps.

**Local-first and private.** No account, no cloud sync, no analytics, no telemetry. The only outbound network calls are the update check and license activation (if you purchase update access). The PathBroker means the app can only read files you explicitly open — it does not request blanket disk access.

### Where ViewRight does not win

**RAM among Markdown editors.** ViewRight (538 MB), Typora (503 MB), and Obsidian (625 MB) are all in the same ballpark. All three use a Chromium-based rendering engine — ViewRight via WebView2 (the OS-provided runtime), Typora and Obsidian via bundled Electron. The runtime differences affect download size, not working-set memory. Do not claim ViewRight uses less RAM than Typora or Obsidian. It does not, in any meaningful sense. The ~35 MB difference between ViewRight and Typora is within measurement noise for this kind of snapshot.

**PDF RAM vs Acrobat.** ViewRight (848 MB) is lighter than Acrobat (~1.1 GB) for PDF viewing. That is a real difference, but Acrobat is a full PDF authoring suite; ViewRight's PDF support is read-only (no annotation layer yet).

---

## What This Does NOT Show

- **Cold-start time.** App launch speed was not measured. Tauri apps may have different cold-start characteristics than Electron apps. No claim about launch speed is supported by this data.
- **Single snapshot, not sustained load.** All measurements were taken at idle after the app fully loaded. Memory under heavy use (many tabs open, large files, active editing) will be higher and was not measured.
- **Single document.** RAM scales with open documents. The 538 MB figure is for one Markdown file. Multiple tabs, large PDFs, or DOCX files will increase memory use.
- **Your numbers will vary.** RAM readings depend on the OS version, WebView2 runtime version, system-wide memory pressure, background processes, and the specific document opened. These numbers are a point-in-time snapshot on one machine.
- **macOS.** All measurements are Windows 11 only. A macOS build is planned but not yet shipped. No macOS performance data exists.
- **No stress testing or profiling.** This is not a profiling study. It captures working-set at idle, nothing more.

---

## Citation Format

When citing this document:

> Measured on Windows 11, 2026-06-13, one document open, full process-tree working set. See `docs/BENCHMARK.md` for methodology.
