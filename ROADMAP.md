# Roadmap

## Done
- [x] Collapsed rail close ("X") reliably closes the intended tab — closes on the first committed
  `pointerdown` using the target captured at press time; the hover zone is `pointer-events-none` so it
  no longer steals the tab's click/cursor. (commits aaa9658, c5f0e8b)
- [x] Validate TypeScript build/tests (`pnpm verify`).

## Roadmap / later
- [ ] **GLM-OCR (Zhipu) — scanned-PDF / image text extraction** *(Adrian: add later)*. Local 0.9B
  vision-language OCR (HuggingFace, no API). VR angle: "Extract / Copy text" from a scanned PDF page or
  an image doc (superseded in part: native OCR already ships for scanned PDF pages through Apple Vision on macOS and Windows.Media.Ocr on Windows, via `rightkit-ocr`; no OCR model is bundled). Primary OCR home is ScrapeRight; VR is a
  consumer. Validate on a real scanned doc before wiring. Source: `Roadmap/transcripts-research/handoffs/05-tools-workflow-handoff.md` §1.
- [ ] **MarkItDown (Microsoft) — non-md → markdown import/export**. Converts PDF/Word/Excel/PPT → clean
  markdown. VR angle: an "Export/Copy as Markdown" action for *non-markdown* docs (PDF/DOCX). Distinct from
  the shipped "Copy rendered Markdown" (which is md → rendered HTML/text). Source: handoff 05 §2.
- [ ] **In-app ReviewPage (GTM)** — dedicated review/testimonial page fired once after VR's "aha moment"
  (e.g. first doc opened / first save), brand character, single CTA, no "not now" button. Right-Suite-wide
  pattern from `handoffs/02-launch-right-apps-handoff.md` §1; replicate to VR at launch.
- [ ] **Checkout/license contract end-to-end with RightApps backend (ra-005/006)** — keep the error
  envelope + `plan`/`tier` naming aligned between ViewRight compatibility endpoints and the RightApps
  backend on Hetzner; rename `SELLRIGHT_*` env to `RIGHTAPPS_*` only in lockstep with production server
  env changes. Needs Hetzner/SSH access. See state.md.

## Cross-project references

The two handoff docs referenced above live in OTHER repos and are not in this tree (intentional cross-project boundary). Inlined gist so this roadmap is self-contained:

- **`handoffs/05-tools-workflow-handoff.md`** (ScrapeRight cross-project research handoff).
  - §1 — **GLM-OCR (Zhipu)**: local 0.9B vision-language OCR, HuggingFace, no API. Primary home is ScrapeRight; ViewRight is a consumer for scanned-PDF/image text extraction.
  - §2 — **MarkItDown (Microsoft)**: PDF/Word/Excel/PPT → clean markdown. ViewRight angle: "Export/Copy as Markdown" for non-md docs (distinct from the shipped "Copy rendered Markdown" which is md→html/text).
- **`handoffs/02-launch-right-apps-handoff.md`** (RightApps launch playbook).
  - §1 — **In-app ReviewPage (GTM)**: a dedicated review/testimonial page fired once after the "aha moment" (first doc opened / first save). Brand character, single CTA, no "not now" button. Right-Suite-wide pattern; replicate to ViewRight at launch.

When those handoff docs are needed again, copy them in from their source repos (do not re-link — the path is intentionally external so ViewRight doesn't accidentally vendor someone else's docs).
