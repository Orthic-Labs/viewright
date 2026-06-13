# Product Hunt Draft — ViewRight

_Status: draft for Adrian review. Pricing marked pending final lock. Repo/download links TBD._

---

## Tagline options

**Option A (format breadth)**
`Edit Markdown, DOCX, HTML, images. Read PDFs. One app, 7 MB.`

**Option B (the app-zoo problem)**
`Stop opening a different app for every document format.`

**Option C (size + local-first)**
`A local-first document editor that installs in 12 MB — not 326.`

**Option D (direct, format-first)**
`Markdown, DOCX, PDF, HTML, and images — from a 7 MB Windows download.`

_Recommended: Option D. Concrete, complete, no filler. States the platform (Windows) so you don't mislead Mac users._

---

## Product description

ViewRight is a local-first document editor and viewer for Windows. One app covers Markdown, DOCX, HTML, images (with basic editing), PDF (view), and common text/code files. The installer is 7.2 MB.

**What it does**

- **Edits:** Markdown/MDX, TXT, HTML, DOCX, images (crop, rotate, text overlay, export)
- **Views:** PDF (read-only — annotations are not yet built)
- **Also opens:** JSON, YAML, TypeScript, Python, SQL, shell scripts, logs, and other text/code files
- Semantic Markdown rendering: callouts, steppers, FAQ blocks, comparison tables — no plugins
- Find with match-case, whole-word, and cross-document search across all open tabs
- Command palette, heading outline, session restore, 8 themes, drag-and-drop open

**Why it's small**

ViewRight uses Tauri instead of bundling Chromium. The installer is 7.2 MB; the installed program is ~12 MB. Typora installs at 326 MB; Obsidian at 350 MB.

At runtime, working-set RAM is comparable to other Chromium-based editors (ViewRight: 538 MB vs Typora: 503 MB on Markdown; all three use a WebView engine). The real difference is download size and format breadth.

**Privacy**

No account. No cloud. No analytics. No telemetry. The PathBroker architecture limits file access to documents you explicitly open — the app cannot read your disk beyond what you've granted. The only outbound calls are an update check and (if you purchase update access) license activation.

**Pricing**

The app is free with all features, permanently. The paid product is lifetime update access — pay once, receive every future version. The free app keeps working without a license.

Pricing target (pending final lock): Personal ~$29 one-time / 2 devices; Household ~$59 one-time / 5 devices.

**Platform**

Windows 10/11. macOS is planned but not yet signed — Gatekeeper will block the current Mac build.

**Not a replacement for:** Adobe Acrobat (no annotation layer yet), Microsoft Word (no tracked changes), a notes/PKM app, or Sumatra PDF (Sumatra is lighter if you only need PDF reading).

---

## Maker first comment

Hi PH — I'm the developer.

I built ViewRight after getting tired of keeping four apps open to handle the documents in a normal workday: Typora for Markdown, Acrobat for PDFs, Word for DOCX, an image editor for screenshots. Each one is fine. The combined overhead — switching, startup, 2 GB of disk for Acrobat alone — was the problem.

The goal was one app that handles the practical formats, stays out of the way, and does not make you create an account to open a file.

A few things I want to be upfront about:

The **RAM** is Chromium-class because ViewRight runs on WebView2, the same engine family as Electron apps. I measured it: 538 MB vs Typora's 503 MB with one Markdown document open. Not lighter. The genuine wins are the 7.2 MB download, the 12 MB installed size, and the format breadth.

The **DOCX support** handles the common authoring case — prose, tables, headings, basic formatting. It does not handle tracked changes, complex styles, or embedded objects. If you need that, Word is the right tool.

**PDF is view-only** for now. No annotation layer yet.

The app is **Windows only** today. A macOS build exists but isn't signed, so Gatekeeper blocks it. That's the next distribution gate.

Happy to answer questions about the Tauri/Rust architecture, the PathBroker file-access model, or the format implementation. And I genuinely want to hear which format gaps would make this actually useful for your setup.

---

## Gallery asset captions

_(4 suggested captions for screenshots/assets; asset filenames TBD)_

**Asset 1 — app window with a Markdown document open**
`Markdown rendered with callouts, tables, and code blocks. No plugins.`

**Asset 2 — multi-tab session: Markdown, PDF, DOCX visible in the tab bar**
`Markdown, DOCX, and PDF open at once. Tabs stay loaded — switching is instant.`

**Asset 3 — size comparison graphic (installer sizes: ViewRight 7.2 MB / Typora 326 MB / Obsidian 350 MB / Acrobat 1,895 MB)**
`7.2 MB download. Runs on the WebView2 runtime Windows already has.`

**Asset 4 — settings or find panel showing no account, local-only**
`No account. No cloud. Files stay on your machine.`

---
