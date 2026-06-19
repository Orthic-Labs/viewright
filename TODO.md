# TODO

## Done
- [x] Collapsed rail close ("X") reliably closes the intended tab — closes on the first committed
  `pointerdown` using the target captured at press time; the hover zone is `pointer-events-none` so it
  no longer steals the tab's click/cursor. (commits aaa9658, c5f0e8b)
- [x] Validate TypeScript build/tests (`pnpm verify`).

## Roadmap / later
- [ ] **GLM-OCR (Zhipu) — scanned-PDF / image text extraction** *(Adrian: add later)*. Local 0.9B
  vision-language OCR (HuggingFace, no API). VR angle: "Extract / Copy text" from a scanned PDF page or
  an image doc (today scanned pages only render, no text layer). Primary OCR home is ScrapeRight; VR is a
  consumer. Validate on a real scanned doc before wiring. Source: `Roadmap/transcripts-research/handoffs/05-tools-workflow-handoff.md` §1.
- [ ] **MarkItDown (Microsoft) — non-md → markdown import/export**. Converts PDF/Word/Excel/PPT → clean
  markdown. VR angle: an "Export/Copy as Markdown" action for *non-markdown* docs (PDF/DOCX). Distinct from
  the shipped "Copy rendered Markdown" (which is md → rendered HTML/text). Source: handoff 05 §2.
- [ ] **In-app ReviewPage (GTM)** — dedicated review/testimonial page fired once after VR's "aha moment"
  (e.g. first doc opened / first save), brand character, single CTA, no "not now" button. Right-Suite-wide
  pattern from `handoffs/02-launch-right-apps-handoff.md` §1; replicate to VR at launch.
- [ ] **Checkout/license contract end-to-end with RightApps backend (ra-005/006)** — align the error
  envelope + `plan`/`tier` naming across the ViewRight Cloudflare Functions and the RightApps backend on
  Hetzner; rename `SELLRIGHT_*` env → `RIGHTAPPS_*` in lockstep with the Cloudflare Pages config (renaming
  in code alone breaks checkout). Needs Hetzner/SSH access. See state.md.
