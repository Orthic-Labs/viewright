# ViewRight — Launch Social Posts

*Drafted 2026-06-13. Benchmark numbers are from a single Windows 11 machine, one document open, full process-tree working set. Re-verify pricing before publishing; Personal/Household prices are pending Adrian final lock.*

---

## 1. X/Twitter — Launch Thread (5–7 tweets)

**Platform:** X  
**Angle:** 7 MB download / one app for every document type  
**Asset needed:** Short screen recording or GIF — drag a PDF, a DOCX, a Markdown file, and an image onto the app one after another, switching between tabs. Keep it under 30s.

---

**Tweet 1 — hook**

> The ViewRight installer is 7.2 MB.
>
> Not a typo. The full app. Windows only right now.
>
> Here is what it opens: Markdown, MDX, DOCX, HTML, PDF, images, plain text, JSON, YAML.
>
> One app.

---

**Tweet 2 — why so small**

> The download is small because ViewRight uses the WebView2 runtime already on your Windows machine instead of bundling its own copy of Chromium.
>
> Typora installs at 326 MB. Obsidian at 350 MB. Adobe Acrobat at 1,895 MB.
>
> ViewRight installs at 12 MB on disk.

---

**Tweet 3 — honest RAM note**

> RAM is the honest part of this story.
>
> With one document open: ViewRight 538 MB (markdown) / 848 MB (PDF). Typora 503 MB. Obsidian 625 MB.
>
> All three run on a Chromium engine. They're in the same ballpark. The wins are the download size, the format breadth, and what it does not do.

---

**Tweet 4 — what it does not do**

> What ViewRight does not do:
>
> — No cloud sync. No account. No analytics. No telemetry.
> — The app can only read files you explicitly open (a path broker at the Rust layer).
> — The only outbound request is the update check.
>
> That is the whole privacy model.

---

**Tweet 5 — pricing**

> The app is free. Every feature. No trial period. No account required.
>
> If you want every future version as it ships, there is a one-time lifetime update license. The free app keeps working whether you buy it or not.
>
> This is a local-first tool. There is nothing to subscribe to.

---

**Tweet 6 — what I want**

> I built this because I was tired of running four apps to work with four file types.
>
> If this sounds useful, the waitlist is open and the source is on GitHub.
>
> [waitlist link]
> [github link]

---

**Tweet 7 — optional, if the thread gets traction**

> One more thing: the Markdown engine renders callouts, FAQ blocks, steppers, comparison tables, and rich tables natively — no plugin config, no frontmatter.
>
> It just works on open.

---

---

## 2. X — Single Post (install-size contrast)

**Platform:** X  
**Angle:** 7.2 MB vs 1.9 GB Acrobat, one sentence  
**Asset needed:** Side-by-side static image — two installer files in Explorer with their sizes visible: `ViewRight_x64-setup.exe` at 7.2 MB and the Acrobat installer at ~1.9 GB. Clean screenshot, no decoration needed.

---

> Adobe Acrobat installs at 1,895 MB. ViewRight installs at 7.2 MB and opens Markdown, DOCX, HTML, PDF, and images — locally, no account.
>
> [link]

---

---

## 3. Reddit — r/software or r/windowsapps

**Platform:** Reddit (r/software or r/windowsapps)  
**Angle:** honest "I built", what it is and is not, free + lifetime updates  
**Asset needed:** 2–3 screenshots showing different file types open (markdown render, PDF, DOCX), plus the settings panel. Clean, no marketing overlay.

---

**Title:** I built a local-first document viewer/editor for Windows — opens Markdown, DOCX, HTML, PDF, and images. 7.2 MB installer. Free, no account.

**Body:**

I have been working on ViewRight for a while and wanted to share it here for honest feedback.

**What it is**

A native Windows desktop app (Tauri + Rust backend, WebView2 front-end) for reading and editing documents locally. It opens: Markdown/MDX, DOCX, HTML, plain text, JSON/YAML and other text formats, images (crop, rotate, text overlay, export), and PDF (read-only — no annotation layer yet).

The Markdown renderer handles callouts, FAQ blocks, steppers, and comparison tables without plugins. There is a find bar with match-case and whole-word options, and cross-document search works across open tabs. Tabs are keep-alive — switching is instant with no reload. Sessions restore on relaunch.

**What it is not**

Not a PDF editor. Not an Office suite. Not a PKM or notes vault. If you need Acrobat-level annotation or Excel, this is the wrong tool.

**Privacy model**

The app uses a path broker at the Rust layer, so it can only access files you explicitly open — no blanket disk access. No cloud, no account, no analytics, no telemetry. The only outbound request is the update check.

**Size**

Installer: 7.2 MB. Installed: ~12 MB. The size is small because it uses the WebView2 runtime that ships with Windows rather than bundling Chromium. RAM with one doc open is ~538 MB (markdown) / ~848 MB (PDF) — comparable to Typora and Obsidian since all three run on a Chromium engine.

**Pricing**

The app is free, with all features. No trial, no feature gates. The paid product is a one-time lifetime update license — you pay once and get every future version. The free version keeps working forever without one.

(Pricing is pending final lock: roughly $29 one-time for Personal / $59 for Household, founders pricing lower.)

**macOS?** Planned. Not yet shipped or signed. Windows only right now.

Happy to answer questions or take honest criticism. Waitlist and more detail at [link], source at [GitHub link].

---

---

## 4. LinkedIn — Founder Post

**Platform:** LinkedIn  
**Angle:** the app-zoo problem, one local tool as the answer, measured voice  
**Asset needed:** One clean screenshot of the app with a PDF or DOCX open, or a simple graphic showing the list of supported formats. No sales graphics.

---

I used to keep four or five apps open just to work with documents.

A PDF reader. A Markdown editor. Something for DOCX. An image tool. Most of them want a subscription. One of them is over a gigabyte to install just to read a PDF.

That friction bothered me enough that I built an alternative.

ViewRight is a local-first document app for Windows. It opens Markdown, DOCX, HTML, plain text, images, and PDF in one window. The installer is 7.2 MB — it stays small because it uses the WebView2 runtime Windows already has, rather than bundling Chromium. Everything runs on your machine. No account, no cloud sync, no analytics.

A few specifics worth naming honestly: RAM use is comparable to other modern editors (around 538 MB with a Markdown file open). The download is genuinely tiny, and the installed footprint is about 12 MB. PDF is view-only — no annotation layer yet. macOS is planned but not shipped.

The app is free, with all features. If you want lifetime update access as the app develops, there will be a one-time license — no subscription.

It is built for developers and writers who work across multiple file types and want one quiet, private, local tool to do it.

Waitlist is open: [link]
Source: [GitHub link]

---

---

## 5. Reddit — r/SideProject or r/coolgithubprojects

**Platform:** Reddit (r/SideProject or r/coolgithubprojects)  
**Angle:** builder angle — Tauri/Rust, the path-broker access model, honest project status  
**Asset needed:** A short screen recording (15–20s) of the app opening a mix of file types via drag-and-drop, and a code snippet or diagram of the broker model if you want to go technical.

---

**Title:** Built a document viewer/editor in Tauri + Rust — 7.2 MB installer, opens MD/DOCX/HTML/PDF/images, path-broker access model. Windows, free, source on GitHub.

**Body:**

Side project I have been building: ViewRight, a local-first document app for Windows.

**The stack**

Tauri 2 (Rust backend) + React + TypeScript + Vite. The front-end renderer is WebView2. Rust handles file I/O, the path broker, and the native updater.

**The path broker**

The part I find most interesting technically: the app uses a path broker in the Rust layer. The front-end cannot request arbitrary paths from the filesystem — it can only work with files the user has explicitly opened or granted. This is not just a privacy policy; it is enforced at the IPC boundary. No blanket disk access is possible even if the WebView layer were compromised.

The only outbound network calls are the update check (and license activation if you buy update access). No analytics. No telemetry. No account.

**What it opens**

Markdown/MDX (semantic renderer — callouts, FAQ blocks, steppers, comparison tables, no plugins), DOCX (vendored editor), HTML (interactive or source), plain text, JSON/YAML and other text formats, images (crop/rotate/text overlay/export via Fabric.js), and PDF (pdf.js — read-only, no annotation layer yet).

**Size**

Installer: 7.2 MB. Installed: ~12 MB. Uses the OS WebView2 runtime instead of bundling Chromium. RAM with one doc open: ~538 MB (markdown) — comparable to Typora/Obsidian since all three are Chromium-based.

**Status**

Windows only. macOS build is planned but not yet signed or shipped. 287/287 Vitest passing, 51/51 Cargo tests passing, Clippy clean.

**Pricing**

App is free, all features, forever. One-time lifetime update license for people who want future versions as they ship.

Source: [GitHub link]  
Waitlist/site: [link]

Interested in any feedback on the broker model or the format support approach.

---

*End of social-posts.md*
