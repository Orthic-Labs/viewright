# ViewRight contracts
> **Update 2026-11-03 (Adrian's ruling):** the only test surface is e2e journeys on the installed build, on real data with snapshot/restore. Removed 2026-11-03: all Vitest files, Rust `#[test]`s (unit tests), `scripts/qa-*.mjs` browser journeys and `qa:browser`, the PDF bench (`pdf_bench.rs`, `bench-native`), `qa-e2e/tests/upgrade.rs` and `fixtures/schema-v1.sql`, dev/debug builds, test-mode features and fixture databases. References below to those suites, files or builds describe the pre-2026-11-03 state, not current practice.

Status: draft, 2026-10-29. Uncommitted. Waiting for Adrian's answers in §5 and his go to commit.

These contracts are ViewRight's source of truth. They replace decisions.md completely. Adrian, 2026-10-29T12:45:32Z, typed to the RightKit lead (Mac) and relayed to this chat over Pulse: "Replace decisions.md completely. Contract is the source of truth. Ensure all decisions are in there. Ambiguous or contradictory ones both hot to me and decisions.md deleted." New decisions are written straight into the owning contract, never into a decisions.md.

Every contract has the same shape, taken from the Pulse Send contract:

1. Purpose and decisions (each with its source and a verbatim quote)
2. Defects
3. Facts (each with `path:line`)
4. Rules (C1…, each with a test)
5. Gaps
6. Proof on installed builds, Mac and Dell
7. Decisions for Adrian
8. Adversarial review

## 1. The contracts

| Contract | Covers |
|---|---|
| [desktop-shell.md](desktop-shell.md) | Tauri bootstrap, windows, single instance, menus, file associations, drag-drop, clipboard open, open-with, print, find, theme, sidebar and app-shell UI |
| [file-access-and-library.md](file-access-and-library.md) | Path broker, app data root, safe filesystem, file watching, recents and pins, explorer sidebar, tabs and workspace state |
| [document-io-and-save.md](document-io-and-save.md) | Read and write commands, encodings, format table, save and save-as, drafts and autosave, SQLite migrations, setup-replacement recovery |
| [markdown-and-mdx.md](markdown-and-mdx.md) | Markdown render pipeline, hybrid live editor, MDX preview, markdown index and resources. Also ViewRight's former decisions file, `docs/decisions/markdown-document-core.md`, folded in whole |
| [html-and-web-preview.md](html-and-web-preview.md) | HTML preview and Interactive mode, `viewright-site://` protocol, content webviews and DevTools, main-window CSP, live web preview |
| [text-and-image.md](text-and-image.md) | CodeMirror text and source editor, image viewer and editor |
| [pdf.md](pdf.md) | pdf.js viewer, native macOS PDFKit host, PDF editor and OCR, bench instrumentation |
| [docx.md](docx.md) | DOCX editor (`@rightkit/docx-editor`), editor host, raw-body save |
| [settings-licensing-update.md](settings-licensing-update.md) | Settings, licence and activation, in-app update, legal assent |
| [logging-diagnostics-crash.md](logging-diagnostics-crash.md) | Native and renderer diagnostics logs, support email, crash capture |
| [website-and-hosting.md](website-and-hosting.md) | `site/`, Cloudflare `functions/`, the `workers/waitlist` Worker, hosting move |
| [build-release-update.md](build-release-update.md) | Single gate entry, right-release config, git hooks, signing (E19), advisory exceptions, per-OS products, CI publication |
| [cli-contract.md](cli-contract.md) | M22: ViewRight's headless CLI contract (new; none exists today) |
| [qa-and-test-surface.md](qa-and-test-surface.md) | Native and browser QA, fixtures, release-switch scan, the test cap, stripping QA from release |

## 2. Rules new on 2026-10-29 and where they live

| Rule | Source | Owning contract |
|---|---|---|
| **M22.** Every app exposes a headless CLI contract; no app may declare it not applicable. | Adrian, 2026-10-29: "Cli for every app, yes." (`D:\Claude\decisions.md:2662-2664`) | cli-contract. M22 N/A removed; release CLI remains open ([RightKit #1658](https://github.com/bogusyogi/rightkit/issues/1658)). |
| **E19.** One signing identity per product for every build. | `rightkit/docs/GATE-CONTRACT.md:34,206` | build-release-update C8. It supersedes the 2026-10-16 "Windows dev builds stay unsigned" (`decisions.md:237-238`). |
| **Separate products per OS.** Mac and Windows may carry different versions and release independently. Broker, RightKit, Legion and Pulse are exempt. | Adrian, 2026-10-29T10:28:38Z, relayed: "Now technically both OS are separate products … This shouldn't force both apps to match at all times but it's true for broker, Rk, legion, pulse." | build-release-update R9 |
| **CI publication by default.** Local publication happens only on Adrian's own words for the named build. | `GATE-CONTRACT.md:39` (rule text attributed to Adrian, 2026-10-29; not verbatim) and #381 rule 4 | build-release-update R8, C11, C18 |

### Build approval rule (effective 2026-10-29, binds every agent working on ViewRight)

**Source.** Adrian, 2026-10-29, typed to the RightKit lead and relayed over Pulse:

> "i want a workspace level rule, no agent is allowed to build more than once, ever build needs my approval. If a build fails (after class A), i need a full breakdown, you set the format as to what failed, why it failed, was it avoidable, whose fault it was, why didn't it fail on class A. what was done to prevent another failure and my express approval for the next build. mark this in broker contract, gate contract and every app + workspace rules."

The lead set the report format in `/Volumes/D/scratch/lead-reviews/BUILD-APPROVAL-RULE.md`. Full rule and tests: [build-release-update.md](build-release-update.md) C25.

**What counts as a build.** Any gate stage that compiles or packages:
- `pnpm dev`, `build`, `test`, `package`, `qualify` or `release`;
- `rightkit-host-gate --to dev|compile|test|package|qualify|release`.

A Class A-only check is not a build.

**The rule.**
- Every build needs Adrian's express approval for that build. The request quotes his words and the time.
- One approval covers one build. No retry, re-run or re-submit without a new approval.
- If a build fails after Class A, the agent stops and writes the Build Failure Report (format in C25). It then asks for approval of the next build, and nothing builds until he gives it.

**Earlier runs.** The single 2026-10-28 `--to dev` acceptance run stopped at Class A and compiled nothing, so it was not a build failure under this rule. The 2026-10-28 stop order is still in force.

## 3. Decisions ledger: where each decision now lives

**From the workspace register** (the lead's split `decisions-migration/viewright.md`, which lists ids of `/Volumes/D/claude/decisions.md`):

| Id | Decision | Status | Owning contract |
|---|---|---|---|
| 42 | #65: tighten main-window CSP (Astra) | live | html-and-web-preview, desktop-shell |
| 43 | #67: legacy checkout worker (escalated to Adrian) | ambiguous | website-and-hosting §7 (for Adrian) |
| 44 | #65 follow-up: preview isolation via custom protocol (Astra) | live | html-and-web-preview, markdown-and-mdx |
| 49 | Test-policy cap 50, journeys over microtests (Astra) | live | qa-and-test-surface |
| 64 | #57: adopt rightkit-fs AppDirs; Windows known-folder lookup (Astra) | live; known-folder routed to RightKit | file-access-and-library |
| 129 | Needs-adrian triage: #166 keep hooks, #307 keep custom menus, #99 closed (Sage triage) | live | desktop-shell, markdown-and-mdx, text-and-image, html-and-web-preview |
| 130.0 | Six calls (RK3 Mac lead) | live | #265 and #293 in docx; #341 in html; #241 (no glass) in desktop-shell; #189 i18n parked; #91 regex toggle in text-and-image and markdown |
| 155 | HTML preview DevTools: shell denial stays, content-only inspection (RK3 Mac lead) | live | html-and-web-preview, desktop-shell |
| 236.1 | fx0/Ondine source assessment (spent) | record only | html-and-web-preview, markdown-and-mdx (as rationale) |
| 130.1 | Duplicate of 130.0 | obsolete | not copied |

**From the workspace-wide rules** (`decisions-migration/workspace-rules.md`): every entry that touches a ViewRight subsystem is placed in that contract's §1 or §9, with its id. The SellRight exemption (id 318) is recorded in cli-contract and settings-licensing-update.

**ViewRight's own decisions file.** `docs/decisions/markdown-document-core.md` is folded entry by entry into markdown-and-mdx.md. That covers the status, context, decision, consequences, the packet map, the notes and the Packet 12 addendum, and a second review checked the fold. The file is deleted in the commit that lands these contracts.

Docs that link to it are listed in markdown-and-mdx.md as follow-ups:
- `docs/ARCHITECTURE.md`
- `docs/plans/markdown-architecture-v2-status.md`
- `PACKET-00.md`, `PACKET-13.md`
- `COMPLETE-DISPATCH-v2.md`

There is no `decisions.md` at the repo root.

**Register lines that name ViewRight and are record only:** Dell `decisions.md:2071` (RK packet delivery receipt), `:2329` (why the hook blocked the cloud push), `:2370` (critical-path note). These are one-off records, not rules.

**Issues.** Every ViewRight issue, open and closed (337), was read for decisions. Each Adrian decision found is a rule in the owning contract, with its issue number, date and quote.

Nineteen issues, plus the host choices in #386, mention Adrian only as a gate. They wait on him for a signature, a publication, a card purchase or a feature promotion, and none of them records a decision:

- Legal and policy texts: #242 (legal attestation reseal), #182 (SECURITY.md contact), #184 (CHANGELOG publication)
- Product copy and launch: #115 (review-prompt copy), #266, #318, #319, #336 (launch, dogfood, demo and GTM checklists)
- Parked PDF items, each awaiting "Adrian promotes it": #208–#211, #213, #214 (pdf.md C20, `docs/pending/PDF-EDITOR-LATER.md:30`)
- Parked strategy decisions: #190 (plugin API), #201 (inline raw islands), #216 (ONLYOFFICE)
- Other: #226 (user-invoked audit), #98 (hand deletion of temp DB copies), #386's choice of brew tap repo, script host and download host (build-release-update G6)

## 4. Adversarial review

Muse Wonder Full was the required reviewer. Every Muse run returned API error 429 ("Subscription quota exhausted", reset 2026-10-29T13:57:29Z).

Adrian, 2026-10-29T10:36:18Z, typed to the RightKit lead and relayed over Pulse: "No one is ever blocked on any quota. If hit quota, do it via subagent. Keep it moving." So each contract was reviewed by read-only `legion:oracle` subagents in three rounds:

| Round | Result |
|---|---|
| 1 | 13 of 14 NOT READY. 120 findings. Every finding was fixed or answered in the contract. |
| 2 | Every round-1 fix checked. New findings were fixed. |
| 3 | Final verification of the round-2 fixes, the §7 triage, cross-contract agreement and this index. The remaining findings were fixed. |

Each contract's §8 records its verdicts, every finding and its answer, and the Muse 429 output.

## 5. Decisions for Adrian

These are the only open questions. Each one either has Adrian's own words in conflict or needs his authority. The full row, with options and evidence for and against, is in the owning contract's §7.

| # | Question | Recommendation | Contract |
|---|---|---|---|
| 1 | **Glass.** Does "no glass for us" (#241, about the Mica window material) also ban the in-page blurred capsules and panels (`index.css:1231-1275`)? | Ban all `backdrop-filter`: his words are broader than Mica, and solid panels are a small change. | desktop-shell §7 |
| 2 | **Pro by account or by key.** The register records your 2026-10-17 chat decision as "one Right account on rightsites (Hetzner) owns Pro across stores" (`decisions.md:1093`, the register's summary, marked "Decided by Adrian in chat"). ViewRight ships a key-based licence with device seats and no sign-in, and its legal text is key-based. | Keep key-based now. Link the key to an account when RightApps ships accounts. Changing now re-gates every user. | settings-licensing-update §7 S2 |
| 3 | **Old checkout worker, manifest proxy and hosting move (#67).** Astra escalated the production retirement to you. Your Hetzner words point both ways: "forget about Hetzner" (`decisions.md:1118-1120`) and "Hetzner works only with my websites" (Mac `:2137`). | Keep both until the hosting move and delete them with it, after 30 days of edge traffic counts. Retire the waitlist Worker, which has no live caller, without a replacement. | website-and-hosting §7 |
| 4 | **GLM-OCR.** `ROADMAP.md:10` says "(Adrian: add later)". Sage's #113 triage put it out of ViewRight because native OCR ships through rightkit-ocr. | Keep it out. Native OCR works, and a bundled model costs size and memory. | pdf §7 |
| 5 | **Advisory exceptions.** RUSTSEC-2024-0429 (glib) is pending your approval. RightBoss raised it for all apps on 2026-10-28. The three zip entries (2026-0367/0368/0369) are gone: the lock moved to tauri-plugin-updater 2.14.1 on 2026-11-03. | As RightBoss put it to you; see build-release-update G1. | build-release-update §7 |

Calls that are not Adrian's are recorded as decided, with the decider named, in each contract's §4. That covers engineering calls and those owned by Astra, a lead, Sage or the ViewRight owner chat. Calls owned by RightKit, the RightKit lead or the central synthesis are listed as routed in §5 of the contract. Examples are the vendored DOCX editor and RightKit's ownership of the editor engines. Any of these can be reversed.
