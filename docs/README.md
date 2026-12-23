# ViewRight docs

What each page is for. If a page and the code disagree, the code is right: fix the page.

## The app

- [state.md](../state.md): where things stand today, what is next, and the release records.
- [Architecture](ARCHITECTURE.md): how the app is put together and which part owns what.
- [Features](FEATURES.md): what each format can do, and known gaps.
- [Contracts](contracts/README.md): the rules each part of the app must keep, with the owner's decisions behind them.
- [RightKit exceptions](rightkit-exceptions/README.md): app code that a RightKit package could own, and why it is still here.
- [Roadmap](ROADMAP.md): ideas that are wanted but not started.

## Checking it

- [Testing](TESTING.md): the test policy and the journeys.
- [Acceptance checks](qa/ACCEPTANCE.md): what was checked in the real app, on which platform and at which commit. Steps are in `qa/journeys/`, sample files in `qa/fixtures/`.
- [Speed and size comparison](PARITY.md): targets and measurements.
- [Release audit leftovers](audit/2026-12-23-release-audit-leftovers.md): faults kept on purpose, with reasons.

## Security

- [HTML](HTML_SECURITY_INVARIANTS.md): how opened web pages are kept apart from the app.
- [Markdown](MARKDOWN_SECURITY_INVARIANTS.md): what is allowed through when Markdown holds HTML.

## Release and licence

- [Signing](SIGNING.md): Windows and macOS signing.
- [Update routing](UPDATE-TIER-ROUTING.md): free patches, paid updates, and how to publish.
- [Licence server](LICENSE-SERVER.md) and [RightApps](RIGHTAPPS-INTEGRATION.md): who issues licences and serves updates.

## Editors

- [PDF editing contract](PDF-EDITOR-NOW.md), its [short map](PDF-EDITOR-ARCHITECTURE.md), and [what is parked](pending/PDF-EDITOR-LATER.md).
- [Word editor](EIGENPAL_UPGRADE.md): where the editor lives and the standing decision on its upstream.
- [Markdown editor](plans/markdown-architecture-v2-status.md): what is still open. [Block editor for HTML](plans/2026-10-17-block-html-editor.md): a proposal, not decided.

## Market

- [Pitch](PITCH.md), [competitors](COMPETITORS.md), [placement](MARKET-PLACEMENT.md), [moat](MOAT-AND-DISRUPTION.md), [go to market](GO-TO-MARKET.md).

Re-check competitor prices and benchmark numbers before using them in public.

## House rules

- Put dated plans, hand-offs and audits in the issue or pull request they belong to, not here.
- [agent-rules.md](agent-rules.md) is the source of the repository's part of `AGENTS.md`.
