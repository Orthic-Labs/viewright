Last updated: 2026-10-11T16:53:35+0530

# ViewRight: where the work stopped (stopped on Adrian's instruction, 2026-10-11)

Read STATUS.md (RightKit port only) and PENDING.md (everything else) at the repo root first.

## State of this commit

- Verified and committed earlier: everything up to `36c22361` (sidebar fix, palette run-once, HTML stale drafts, journeys, real-app scenarios; full front-end suite green at `1ae05c5c`).
- In this commit but NOT verified (the full suite was interrupted by the stop): npm pin bumps `@rightkit/legal-ui` 0.2.1 to 0.2.2 and `@rightkit/qa-chrome` 0.1.3 to 0.1.5 (package.json, pnpm-lock.yaml, pnpm-workspace.yaml), and `describeLiveNode` in scripts/qa-browser-functional-helpers.mjs used by five journey files. Run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test` before trusting them. A run counts only if it exits 0 with every suite at exit 0.
- AGENTS.md: generated doctrine drift that was already in the working tree at the start; committed only so nothing stays on one machine.

## Next steps, in order

1. Full `pnpm test` on this commit.
2. Windows (Dell): build the debug `qa-native` app and the `shell` and `formats` scenarios once RustRight announces the Windows broker install; run all three with windows/run.ps1 through the one-shot scheduled task (see docs/TESTING.md). `pdf_edit` already passes there at `1ae05c5c`.
3. Mac dev build from a committed head (`right-release dev`), only after RustRight announces the Mac broker install. The installed /Applications build of 15:13 came from an uncommitted tree.
4. Port items as RightKit versions reach the registry: see STATUS.md "Blocked". `@rightkit/qa` 0.4.8 carries the 11 helper additions for the QA helper adapter.
5. PENDING.md top to bottom.

## Files here

- patches/typography-step.patch: smart-typography journey step, NOT applied. It checks the live editor, which shows source characters by design; retarget it to the rendered view (MarkdownView) or export before applying.
- patches/stale-marker.patch, patches/untested-journeys.patch: already applied in `1ae05c5c` (the draft journey step was rewritten); kept for reference.
- windows/build.ps1, windows/run.ps1: the scripts used on the Dell under %TEMP%\viewright-qa-once.
- memory/: copy of this chat's agent memory notes.

## Rules in force

Dev builds only; no signing, notarization, release or publication. Exact published RightKit versions only. Rust only through `rightkit cargo`. Subagents write code only; the lead submits builds and tests, one broker request at a time. No task chips, new chats or worktrees. Desktop-driving tools are blocked; real-app checks run hidden on the debug `qa-native` build and are labelled "debug build, not installed".
