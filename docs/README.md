# ViewRight Docs

This folder is the canonical product and business documentation for ViewRight.
It intentionally replaces the older handovers, audit notes, launch drafts, and
fable-era strategy files.

Read in this order:

1. [Architecture](ARCHITECTURE.md) - how the app, file authority, licensing, and release surfaces fit together.
2. [Features](FEATURES.md) - what ViewRight does today, by format and workflow.
3. [Competitors](COMPETITORS.md) - what ViewRight does versus named alternatives.
4. [Market Placement](MARKET-PLACEMENT.md) - where ViewRight sits in the document-app market.
5. [Moat And Disruption](MOAT-AND-DISRUPTION.md) - why the wedge is hard to copy and how to attack the market.
6. [Go To Market](GO-TO-MARKET.md) - launch motion, proof assets, pricing, and operating guardrails.

Operational appendices:

- [Testing](TESTING.md) - outcome-first browser workflows, retained unit boundaries & completed reductions.
- [Acceptance checks](qa/ACCEPTANCE.md) - what was checked in the real app, on which platform and at which commit.
- [Test replacement inventory](TEST_QUALITY_INVENTORY_2026-10-06.md) - exact deleted cases, E2E replacements & verification receipts.
- [Audit reports](audit/) - historical, non-canonical audit reports (`VR audit.md`, `SITE_AUDIT_2026-06-28.md`, `AUDIT-FINDINGS-DISPOSITION-2026-07-16.md`). The outcome of the December 2026 release audit is in [`2026-12-23-release-audit-leftovers.md`](audit/2026-12-23-release-audit-leftovers.md). Read for history; verify claims against code and `state.md`.
- Tracked Markdown/MDX dogfood fixtures live in `dogfood/`; `../dogfood-fixtures/` is gitignored local scratch. Both are test inputs, not documentation.

- [PDF Resource Issue & Investigation](PDF-RESOURCE-ISSUE-AND-INVESTIGATION-2026-10-01.md) - peak-memory issue, reader comparisons including Adobe, attempted repairs, failed probes & current acceptance.
- [License Server](LICENSE-SERVER.md) - RightApps license/update authority, R2 artifact lanes, checkout contract.
- [Signing](SIGNING.md) - Windows code signing and macOS Developer ID/notarization setup.
- [Mac Release Handoff](MAC-RELEASE-HANDOFF.md) - Mac-specific build, signing, notarization, and runtime verification packet.
- [HTML Security Invariants](HTML_SECURITY_INVARIANTS.md) - the opaque-origin sandbox wall + browser-parity CSP for interactive HTML; runtime invariants, not "hardening" suggestions.
- [Markdown Security Invariants](MARKDOWN_SECURITY_INVARIANTS.md) - Safe HTML sanitizer allowlist, URL/image rules & their tests.
- [PDF Editor Architecture](PDF-EDITOR-ARCHITECTURE.md) - horizon router & locked PDF editing decisions.
- [PDF Editor, Current Implementation Contract](PDF-EDITOR-NOW.md) - current PDF-editing scope (the file labels it "Setapp"; no Setapp integration or distribution exists in the source or configs), source graph, edit session, font pipeline, sparse Save protocol, migration, & acceptance.
- [PDF Editor — Later](pending/PDF-EDITOR-LATER.md) - deferred PDF capabilities that do not block current delivery.
- [DOCX editor upgrades](EIGENPAL_UPGRADE.md) - the `@rightkit/docx-editor` package and the standing decision on the EigenPal line.

Ground rules:

- Verify implementation details against the code before making release claims.
- Before a release handoff run `gate preflight .` and then `gate build .`: types, lint, clippy, the Rust and frontend builds. The app journeys are listed in `TESTING.md`.
- Re-run tests before publishing a public release or updating benchmark numbers.
- Re-verify competitor pricing before using it in public copy.
- Keep historical scratch and launch drafts out of this folder unless they become canonical. Audit reports belong in `audit/`, which holds non-canonical history only.
