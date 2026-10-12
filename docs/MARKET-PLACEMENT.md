# Market Placement

Updated: 2026-10-12 (pricing table corrected to the locked prices; other sections dated 2026-06-18)

## Category

ViewRight belongs in a deliberately awkward category:

**Local-first document workspace for mixed everyday files.**

It is not a PDF suite, not a PKM/vault, not a browser editor, not an Office suite, and not an IDE. That awkwardness is the opening: users do not experience their documents as a neat software category. They experience them as a folder full of Markdown, PDFs, Word files, screenshots, text snippets, HTML exports, and code-like config files.

## Positioning Statement

For people whose work scatters across Markdown, PDFs, Word files, HTML, text, and images, ViewRight is one calm local app that opens all of it and edits the formats that should be editable. No cloud, no account, no remote telemetry, no per-format app zoo.

## Primary Market

Windows and Mac users who:

- work with several document formats every week
- care about local files and privacy
- do not want subscriptions for basic document workflows
- use Markdown or text alongside PDFs and DOCX
- are comfortable downloading an indie desktop app

Primary buyer/user profiles:

| Segment | Pain | ViewRight hook |
|---|---|---|
| Technical writers and documentation people | Markdown, PDFs, screenshots, HTML previews, DOCX handoff | one workspace for writing, reading, previewing, and lightweight image edits |
| Solo operators and founders | contracts, PDFs, notes, HTML/site files, screenshots | less app switching, no account, local files stay local |
| Developers who handle docs | Markdown plus local HTML, README files, PDFs, config files | document-first alternative to opening VS Code for everything |
| Privacy-aware Windows users | cloud docs and account prompts feel wrong for local files | PathBroker, no remote telemetry, no cloud upload |
| Acrobat-light users | pay for a PDF suite but mostly read PDFs and edit other formats | free app plus optional lifetime updates |

## Market Map

```text
                     cloud/collaborative
              Google Docs / Microsoft 365 / Notion
                             |
single-format  Typora ---- Obsidian ---- VS Code       multi-format/project
                             |
              SumatraPDF / Notepad / ViewRight
                             |
                       local/private
```

ViewRight sits in the local/private, multi-format quadrant. Its strongest contrast is against the app zoo:

- Notepad for text
- browser for HTML
- Typora or VS Code for Markdown
- Word for DOCX
- Acrobat or Sumatra for PDF
- Photos or Paint for images

ViewRight does not need to be best-in-class at every individual format to be valuable. It needs to be good enough at the daily mix and excellent at moving between them.

## Pricing Placement

The app is free with all features forever. Paid means lifetime update access.

| Plan | Standard | Founder | Devices |
|---|---:|---:|---:|
| Personal | $39 one-time | $29 | 3 |
| Household | $59 one-time | $39 | 5 |

This puts ViewRight:

- above free readers on price, but broader on editing
- broader on formats than Typora (third-party prices are unverified here; see `COMPETITORS.md`)
- far below Acrobat/Office subscription spend for users who do not need those suites
- friendly to skeptical indie-software buyers because the free app remains useful forever

## Honest Boundaries

ViewRight should not claim:

- full Acrobat parity
- Word-level DOCX fidelity
- Obsidian-level PKM
- VS Code-level development tooling
- Google Docs collaboration
- lower RAM than every Electron app
- broad macOS release claims before current signed/notarized native dogfood is complete

## Messaging Spine

Use this order:

1. Breadth: one app for the document mix.
2. Local-first: your files stay on your machine.
3. Small install: Tauri/WebView2 keeps the app footprint low.
4. Fair pricing: free app, pay once for lifetime updates.
5. Proof: benchmarks, dogfood, screenshots, and clear caveats.

## Beachhead

Launch as a Windows and Mac beta for people who already feel the problem. Do not try to educate the whole market at once.

Best first channels:

- Hacker News
- r/windowsapps
- r/software
- Product Hunt
- indie-builder social channels
- SEO pages for exact file-format pain queries

The first users should be tolerant of beta rough edges but intolerant of dishonest claims. That is why the public posture should be specific, measured, and caveat-rich.
