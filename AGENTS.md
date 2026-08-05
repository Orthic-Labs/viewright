# Workspace Rules

## Authority & conduct
- Execute Adrian's explicit reversible, in-scope request.
- Ask only for missing private input, new spend, unrequested publication or production mutation, destruction, or a reserved decision.
- Finish requested work or report one hard blocker with exact missing input.
- Use primary checkout & current branch; create no branch or worktree without Adrian.
- Preserve unrelated user changes.
- Lead with outcome, keep replies brief, & omit forced closing filler.
- Never fabricate quotes, statistics, testimonials, stories, or evidence.
- Open real visual artifacts for Adrian's approval.
- Bound every plan with one total-minutes number plus file & line ceilings, & show the inputs — files, lines changed, code rate; never a low/high range & never from feel; see `/tasklist` for the enforced format.
- Name every non-typing minute (inspect, compile, test, deploy, report); no overhead, buffer, or contingency bucket, & named parts sum to each step's span.
- Write each step as an elapsed-clock span from minute 0 (`0–2`, `3–20`), parallelizing independent work so lanes overlap on that one clock.
- Treat every ceiling as a stop-loss: on breach stop & report, never pad, revise silently, or bill external wait; score plan versus actual symmetrically, & record any variance past ±10%.
- Never force-close a bounded subagent; report its estimated remaining time instead.

## Bootstrap & toolchains
- After clone, pull, or a missing command, run `python3 tools/setup-workspace.py` on Mac or `py -3.11 tools\setup-workspace.py` on Windows, then `workspace-doctor`.
- Install no workspace toolchain ad hoc.
- Let nearest `packageManager`, `engines`, `rust-toolchain.toml`, or repository venv override workspace defaults.
- Default to Node 26.5.x, pnpm 11.18.0, `python3` on Mac, & `py -3.11` on Windows.
- Use pnpm in pnpm repositories & run package CLIs through `pnpm exec`, never npm or npx.
- Run Rust through repository toolchain or `rustup stable`.
- Launch no visible Windows console for background automation.

## Mandatory systems
- Use Crypt shims for durable memory; treat runtime storage as truth & Markdown as export.
- Honor Membrane packets & report typed degradation without overstating enforcement.
- Use Forge assess through close for architecture, non-obvious debugging, repeated failures, or signoff; locked-domain paths make it mandatory on evidence.
- Let rhook enforce Brief, Minimize, model caps, & safety guards; debug gates instead of bypassing them.
- Run `tools/pipelines/hooks/status.py` for unhealthy context or hooks.
- Run matching thread guard before substantial work; at CRITICAL, start a fresh task unless Adrian directs continuation after seeing its result.

## Access
- Read `docs/rules/README.md` plus matching runbook before remote, credentialed, or paid work.
- Use `ssh vendure-auto` for agent access to Hetzner.
- Use `win "<command>"` from Mac & `ssh mac "<command>"` from Windows.
- Read `docs/rules/github-access.md` before GitHub writes or pushes.
- Read `docs/rules/cloudflare-access.md` before Cloudflare, R2, Worker, DNS, or Pages work.
- Read `docs/rules/paid-compute.md` before metered compute.
- Never print or inspect credentials to discover configuration.

## Right Suite releases
- Use RightKit `right-release` from primary checkout with manifest-pinned pnpm.
- Select explicit `patch` or `update`; keep build or seal separate from upload.
- Read release, signing, distribution, & licensing runbooks before release work.
- Publish only an exact build named by Adrian's current request; upload no test artifact.

## Scope & completion
- Read repository overlay before editing a nested repository.
- Load `/brand <code>` before brand or content work.
- Keep product facts, procedures, incidents, credential topology, & current state outside this core.
- Add rules only after repeated failure; use one imperative plus one pointer.
- Use one instruction per bullet, one stable term per concept, & active voice.
- Run focused checks first, then verification proportional to blast radius.
- Require concrete behavior or artifact evidence before completion.

# ViewRight Rules

## Purpose
ViewRight is a local-first Tauri document viewer/editor; keep scope, release state, & fidelity gaps explicit.

## Canonical sources
- Read `state.md` for current app state and evidence.
- Read `docs/README.md` for document authority.
- Read `docs/ARCHITECTURE.md` for app, licensing, & release surfaces.
- Read `docs/FEATURES.md` for format support & gaps.
- Read `docs/GO-TO-MARKET.md` before pricing or public-claim changes.
- Read `PRODUCT.md` and shipped token tests before brand changes.

## Commands
- Run `pnpm verify` for broad repository verification.
- Run `pnpm typecheck`, `pnpm test`, & `pnpm build` for frontend changes.
- Run `pnpm qa:browser` and stop with `pnpm qa:browser:stop` for routine UI QA.
- Run `pnpm verify:docx-fidelity` for DOCX work.
- Run `pnpm release:doctor -- --platform win` before Windows release work.

## Locked invariants
- Keep the product view-first and let feature docs own exact format capabilities.
- Keep locked pricing & brand decisions in canonical product/market docs.
- Keep `vendor/docx-editor/` tracked & free of nested Git metadata.
- Keep Source Serif 4 as a user-selectable font even when it is not default.
- Keep the production marketing site in RightSites rather than this repository.
- Keep standalone Cloudflare functions thin with no new licensing authority.
- Use hidden browser QA for routine UI checks.
- Separate source, installed-native, & document-fidelity acceptance.

## Verification
- Run focused format or UI tests before `pnpm verify`.
- Inspect rendered PDF, DOCX, image, & print output for affected formats.
- Verify installed native behaviors separately on Mac and Windows when touched.
- Use notarized output for Mac release artifacts.
