# ViewRight Rules

## Purpose
ViewRight is a local-first Tauri document app for viewing and editing supported local formats.
Keep product scope, release state, and open fidelity gaps explicit.

## Canonical sources
- Read `state.md` for current app state and evidence.
- Read `docs/README.md` for document authority.
- Read `docs/ARCHITECTURE.md` for app, licensing, and release surfaces.
- Read `docs/FEATURES.md` for format support and known gaps.
- Read `docs/GO-TO-MARKET.md` before pricing or public-claim changes.
- Read `PRODUCT.md` and shipped token tests before brand changes.

## Commands
- Run `pnpm exec tsc --noEmit` & `pnpm exec biome lint <changed files>` for frontend changes; fix the errors your change adds & report older ones.
- Run `gate preflight .`, then `gate build . --workspace src-tauri` for broad verification; it also builds the frontend.
- The `pnpm` build script calls Go `gate`; the package scripts call `right-release package`. Publishing has no script.
- Run UI QA as the installed-build journeys in `src-tauri/qa-e2e/tests` through `rightkit-qa` (`docs/TESTING.md`, "Journeys").
- Run the `formats` & `docx_ink` journeys for DOCX work.
- Run `pnpm exec right-release doctor --platform win` before Windows release work.

## Locked invariants
- Keep the product view-first and let feature docs own exact format capabilities.
- Keep locked pricing and brand decisions in their canonical product and market docs.
- Take the DOCX editor from `@rightkit/docx-editor` (RightKit, awaiting publication). Do not vendor it into this repository.
- Keep Source Serif 4 as a user-selectable font even when it is not default.
- Keep the production marketing site in RightSites rather than this repository.
- Keep standalone Cloudflare functions thin and grant them no new licensing authority.
- Keep `distribution.provider: "r2-rightapps"`; publish ViewRight only to stable R2 objects plus RightApps through configured `right-release publish-update`; never use `right-release upload`, GitHub Releases, or Git-origin destination inference.
- Before ViewRight publication, require configured publisher input hashes to match requested seal, then verify live R2 bytes and RightApps version/tier after publication.
- Keep routine UI QA hidden.
- Separate source verification from installed native and document-fidelity acceptance.

## Verification
- Replace redundant microtests with outcome-driven E2E workflows & delete superseded cases after replacements pass; record exact deletions, replacement workflows & uniquely necessary isolated coverage in `docs/TESTING.md`.
- Run the affected format or UI journey before the full gate build.
- Inspect rendered PDF, DOCX, image, and print output for affected formats.
- Verify installed native behaviors separately on Mac and Windows when touched.
- Use notarized output for Mac release artifacts.
