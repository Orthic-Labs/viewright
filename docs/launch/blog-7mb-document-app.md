---
title: "ViewRight is a 7 MB Download. Here Is Why Your Document App Is Not."
description: "Most document apps are 300–350 MB downloads. ViewRight is 7.2 MB. The reason comes down to how the app is built — and what the tradeoffs actually are."
slug: why-document-apps-are-so-large
publish_path: /blog/why-document-apps-are-so-large/
status: draft
date: 2026-06-13
author: Adrian D'Souza
reading_time: ~7 min
---

# ViewRight is a 7 MB Download. Here Is Why Your Document App Is Not.

Most document apps are large. Typora is a 326 MB install. Obsidian is 350 MB. Adobe Acrobat sits at nearly 1.9 GB. ViewRight installs in 12 MB and its installer is 7.2 MB to download.

This is not a minor difference. It is a structural one. The reason most desktop document apps are large is not bad engineering. It is that they bundle an entire web browser inside the installer — and most people do not know that.

## Why most desktop apps are so large

Modern cross-platform desktop apps are commonly built with Electron. Electron wraps a web application — built in HTML, CSS, and JavaScript — inside a bundled Chromium browser and a Node.js runtime. The app is, functionally, a website running inside its own copy of Chrome.

That approach is popular because it lets developers write one codebase and ship on Windows, macOS, and Linux without platform-specific rewriting. The cost is paid in download size: Chromium adds roughly 80–130 MB to the installed footprint. Combined with the app code, a medium-sized Electron app typically installs at 200–400 MB.

Obsidian and Typora are both Electron apps. Their download sizes reflect that bundled runtime.

A separate framework called CEF (Chromium Embedded Framework) follows the same model — bundle Chromium, embed it, ship it. Apps built on CEF have the same size characteristics.

This is not a flaw in Electron or CEF. It is a known tradeoff. The developers of both frameworks have been explicit about it for years.

## What Tauri does differently

ViewRight is built with Tauri, a different approach. Instead of bundling Chromium, Tauri uses the operating system's existing WebView runtime.

On Windows, that runtime is WebView2 — part of the Microsoft Edge engine, which ships with Windows 11 and is available as a system component on Windows 10. It is already on your machine. Tauri apps call into it rather than bundling their own copy.

The practical result: the installer ships no browser engine. It ships the app code, assets, and a thin Tauri runtime. That is why ViewRight is 7.2 MB as a download and roughly 12 MB installed.

There is one meaningful caveat to state plainly: WebView2 is a Chromium-based engine. Tauri apps do not eliminate Chromium — they share the system copy. That has implications for memory use, which the next section covers honestly.

## What this means for RAM

Download size and installed footprint are the genuine wins from the Tauri approach. RAM is a different story.

WebView2 is still a Chromium engine. A Tauri app in normal use carries Chromium memory overhead — it just shares the runtime rather than isolating it. In practice, the RAM numbers for Tauri apps are in the same range as Electron apps, not dramatically lower.

Here are the numbers from a controlled test on one Windows 11 machine, one document open, full process-tree working set:

| App | Format | RAM (working set) | Download size | Installed size |
|---|---|---|---|---|
| ViewRight | Markdown | 538 MB | 7.2 MB | ~12 MB |
| Typora | Markdown | 503 MB | ~170 MB | 326 MB |
| Obsidian | Markdown | 625 MB | ~160 MB | 350 MB |
| ViewRight | PDF | 848 MB | 7.2 MB | ~12 MB |
| Adobe Acrobat | PDF | ~1,100 MB | ~800 MB | 1,895 MB |

**Honest reading of this table:**

Among Markdown editors, ViewRight uses slightly more RAM than Typora (538 vs 503 MB) and less than Obsidian (625 MB). These differences are small. All three apps run on Chromium-based engines; all three are in a comparable range. Do not choose ViewRight expecting to recover significant memory compared to Typora — you will not.

Where ViewRight compares well on RAM is against Acrobat for PDF viewing: 848 MB versus roughly 1.1 GB. Acrobat is a full PDF editor and carries its own overhead accordingly.

The download and install size numbers are where the comparison is genuinely stark: 7.2 MB versus 160–800 MB. That is the concrete advantage the architecture delivers.

## Why the install size matters

A smaller download is convenient. But the install footprint has a more durable benefit: it is an honest signal of what the app actually is.

Large installs often reflect a large dependency graph — multiple bundled runtimes, embedded update frameworks, telemetry stacks, plugin systems, and supporting libraries that exist to serve the platform rather than the user.

A small install is not automatically better software. But it is a prompt to ask: what is this app actually doing, and for whom?

ViewRight is a document viewer and editor. It opens files from your drive, renders them, and lets you work on them. There is no cloud sync, no account, no analytics pipeline, no plugin marketplace. The app does a defined set of things and no more.

The 12 MB footprint is partly architecture (Tauri/WebView2), partly scope. Keeping scope narrow is a deliberate product decision. It is not a limitation waiting to be addressed — it is the point.

## What ViewRight actually opens

Because this post is about size and architecture, it is worth being specific about what the app handles:

**Edits:** Markdown (.md, .mdx), plain text (.txt), HTML (.html), DOCX (.docx), and images (crop, rotate, text overlay, export).

**Views:** PDF (read-only — no annotation layer yet).

**Also opens as text:** common code and config files (JSON, YAML, TypeScript, and similar).

The Markdown renderer supports callouts, FAQ blocks, steppers, comparison tables, and rich tables natively — no plugins or extensions required. Find works across the active document and across all open tabs simultaneously. Tabs stay loaded and switch instantly. Sessions restore across relaunches.

The app reads only files you explicitly open. A path-broker mechanism means ViewRight has no blanket access to your disk. No document content leaves your machine during normal use. No account or internet connection is required to open or edit files.

## The honest comparison

If you are deciding between ViewRight and Obsidian for Markdown editing, RAM is not the differentiator. Both apps will use a comparable amount of memory. The differentiators are format breadth (ViewRight handles DOCX and PDF in the same app), install footprint (7.2 MB vs 350 MB), and local-first privacy posture (Obsidian has sync plugins that are optional; ViewRight has no sync at all by design).

If you are deciding between ViewRight and Adobe Acrobat for PDF viewing, the comparison is also narrow: Acrobat is a full PDF editor with annotation, signing, form-filling, and enterprise features. ViewRight reads PDFs cleanly and privately but does not have an annotation layer yet. If you need to annotate or sign PDFs, Acrobat or a comparable PDF editor is the right tool. If you need to read PDFs alongside other documents without a 1.9 GB install and a $156–240/year subscription, ViewRight is worth considering.

## What the 7 MB number actually signals

A 7.2 MB installer does not mean ViewRight is a lightweight app in the sense of being limited. It means the app ships app code, not a browser. The browser was already on your machine.

The result is an installer small enough to store a dozen copies on a USB drive, an installed program that fits on a device with constrained storage, and an app that starts without unwrapping and initializing a bundled browser process from scratch.

That is an engineering choice with honest tradeoffs. The download is small. The RAM is Chromium-class. The format support is broader than most single-format editors. The files stay on your machine.

---

**ViewRight is currently in waitlist.** It is free to download and use with all features. Paid update access (lifetime, one-time) will be available at launch.

[Join the waitlist at viewright.cc/waitlist/](https://viewright.cc/waitlist/)
