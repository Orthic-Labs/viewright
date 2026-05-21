---
title: ReadRight Detector Showcase
author: Adrian
status: draft
---

# ReadRight Detector Showcase

This file exercises all six semantic detectors. Open it in ReadRight and toggle
dev mode to see which detector fired and at what confidence.

> [!NOTE] This is a callout
> Callouts render from GFM alert blockquotes. Five types: NOTE, TIP, IMPORTANT, WARNING, CAUTION.

> [!WARNING]
> Low-confidence detections fall back to plain markdown silently — no scary
> "I think this is a stepper" labels in the reader.

## How to ship a release

1. Run the detector tests.
2. Build the frontend and check the bundle.
3. Compile the Rust backend.
4. Tag and sign the build.

### Pros
- Fast to read
- Renders like a document
- Fully offline

### Cons
- Markdown only for the rich path
- PDF is view-only in V1

### Q: Does this work offline?
Yes — fonts and the PDF worker are bundled. No CDN calls.

### Q: Can I force a component?
Yes. Drop `<!-- readright: stepper -->` before a block to force it.

## Benchmark table

| Engine | WER % | Latency s |
|---|---|---|
| TDT Hybrid | 3.04 | 1.07 |
| RNN-T Hybrid | 2.36 | 1.43 |
| Whisper turbo | 4.10 | 0.90 |

This bare list should stay plain (no process heading, low confidence):

1. milk
2. eggs
3. bread
