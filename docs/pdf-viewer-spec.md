---
title: ViewRight PDF Viewer — Match-SumatraPDF Spec
status: in progress
date: 2026-05-22
engine: pdf.js (Apache-2.0)
---

# PDF Viewer — the bar to match

SumatraPDF is the quality bar (fast, light, real text). We match its **behavior**, built clean on **pdf.js** (Apache-2.0) — no GPL/MuPDF code. SumatraPDF stays installed only as Adrian's benchmark.

## Capability checklist

| # | Capability | Status |
|---|---|---|
| 1 | **Virtualized rendering** — only pages near the viewport are rasterized; far pages unloaded (large-file safe) | ✅ inc. 1 (runtime test pending) |
| 2 | **Positioned text layer** — real selection + native Ctrl+F | ✅ inc. 1 (runtime test pending) |
| 3 | **Crisp render** at devicePixelRatio | ✅ |
| 4 | **Zoom** — −/+, percentage, fit-width, fit-page | ✅ inc. 1 |
| 5 | **Page navigation** — current/total, jump-to-page, Home/End | ✅ inc. 1 |
| 6 | **Password PDFs** — prompt + retry | ✅ inc. 1 |
| 7 | **Print** — real PDF (blob iframe) | ✅ |
| 8 | **Find-in-document** — in-app search, highlight, next/prev, match count | ✅ shared FindBar (runtime dogfood pending) |
| 9 | **Thumbnails** — page rail for navigation | ✅ (runtime dogfood pending) |
| 10 | **Rotate** — 90° increments | ✅ |
| 11 | **Outline / bookmarks** — PDF TOC if present | ✅ (runtime dogfood pending) |
| 12 | **Smooth scroll + restore last page** | ✅ (runtime dogfood pending) |

## Non-goals (for now)
Annotation/form editing (V1.1, needs a portability spike), OCR (V1.1).

## Engine note
pdf.js is pure-web and permissive. If raw speed on very large PDFs doesn't match Sumatra, the engine can later move to **pdfium** (BSD-3, Chrome's engine) behind the same viewer UI — verify exact license before shipping.
