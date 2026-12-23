# Moat And Disruption Strategy

Updated: 2026-06-13

## Thesis

The opportunity is not to out-Acrobat Acrobat, out-Word Word, or out-Obsidian Obsidian.

The opportunity is to make the default local document workflow feel absurd:

> Why do I need five apps, three updaters, two accounts, and a subscription just to work through the files already sitting on my machine?

ViewRight disrupts by bundling the ordinary local document day into one trustworthy app.

## The Moat

The moat is a stack, not one feature.

| Layer | Why it matters | Copy risk |
|---|---|---|
| Mixed-format breadth | Opens and edits the daily mix: Markdown, text, HTML, DOCX, images, and PDF (view, existing-text edit, added text, annotations, OCR) | hard for single-format tools because it fights their identity |
| Local-first trust | No cloud upload, no account, no remote telemetry, explicit file grants | copyable in theory, but many incumbents monetize cloud accounts and subscriptions |
| PathBroker model | Concrete least-access story instead of vague privacy copy | technically copyable, but rare in consumer document apps |
| Small install footprint | Tauri plus OS WebView2 avoids shipping Chromium | copyable by rebuilding stack, not by marketing |
| Fair paid model | free app forever, paid lifetime updates | hard for subscription-first incumbents |
| Right Suite potential | shared brand, licensing, and future bundle with sibling apps | unique to Adrian's product line |

The strongest layer is mixed-format breadth. Everything else makes the breadth more credible, more trusted, and more marketable.

## Competitor Lock-In Against Copying

Adobe/Foxit:

- Their business is deep PDF workflows, enterprise PDF, signing, and subscriptions.
- Adding excellent Markdown/DOCX/HTML/image editing is off-strategy.
- They can copy features, but not the "small local app for ordinary files" posture without undermining the suite.

Typora:

- Its identity is a pure Markdown writing experience.
- PDF, DOCX, HTML site preview, and image editing would dilute the product.

Obsidian:

- Its identity is vaults, links, plugins, and knowledge graphs.
- It can add viewers, but ordinary mixed local files are not the center.

SumatraPDF:

- It is excellent at reading.
- Editing would change the architecture and product philosophy.

Microsoft/Google:

- Their advantage is collaboration, cloud storage, accounts, and ecosystem lock-in.
- ViewRight should not compete where those are required.

## Disruption Path

1. **Start narrow but emotionally clear.**
   "One app for the local document mess" is clearer than "document productivity platform."

2. **Win with proof, not adjectives.**
   Publish installer size, installed footprint, RAM numbers, file-access diagram, and format screenshots. Avoid "fastest" and "best."

3. **Attack the app zoo.**
   The enemy is not a specific app; it is the tax of switching between Notepad, browser, Word, Acrobat, Photos, and a Markdown editor.

4. **Make privacy concrete.**
   Do not merely say "private." Show the PathBroker: explicit grants, no background indexer (the Explorer lists a folder only when you expand it), no remote telemetry, no cloud upload.

5. **Use free as distribution, lifetime updates as revenue.**
   Users can trust the free app because every feature is included. Buyers pay for maintenance and future versions, not artificial gating.

6. **Expand by format depth after usage data.**
   PDF annotations, form filling, signatures and page operations already ship (`docs/qa/ACCEPTANCE.md`); if real users churn on a PDF gap, find which one (reflow is the open one) before building it. If they churn on DOCX fidelity, improve DOCX. If they ask for ePub/MOBI, evaluate reader breadth. Do not expand from fear.

## Strategic Bets

Bet 1: The local file workflow is underserved because incumbents are chasing cloud collaboration and AI subscription surfaces.

Bet 2: A single calm app can be more valuable than six best-in-class apps for the common 80 percent workflow.

Bet 3: Honest constraints increase trust. "PDF editing covers text fixes, added text, annotations and forms, not reflow" is better than overclaiming.

Bet 4: Tauri's footprint is a marketing wedge, but not the full product. The product is the mixed-format workflow.

Bet 5: The Right Suite can eventually bundle local-first tools under one trust and licensing model.

## Moat Risks

| Risk | Signal | Response |
|---|---|---|
| Markdown tools add enough PDF/DOCX viewing | Obsidian/Typora users stop needing a companion | deepen session, search, image, and local HTML workflows |
| Free readers dominate the "view" story | users say Sumatra plus Notepad is enough | emphasize editing breadth and workflow, not viewing alone |
| DOCX quality disappoints | issues cluster around Word fidelity | prioritize round-trip fidelity or narrow public DOCX claims |
| PDF annotation becomes table stakes | requests cluster around highlight/comment/form workflows | highlight, ink, FreeText and stamp annotations and form filling already ship (`docs/qa/ACCEPTANCE.md`); reflow is not built; do not chase Acrobat prematurely |
| AI document chat resets expectations | users expect BYOK or local AI over files | consider BYOK/local-first AI only after core app trust is earned |
| SmartScreen/signing hurts trust | install drop-off or support messages | Windows builds are already signed in the release pipeline (`right-release.config.mjs`); keep signing evidence current |

## Rules For The Moat

- Never lead with a feature that a free competitor owns better.
- Never imply paid features; the app is free with all features.
- Never claim performance without a current proof artifact.
- Never hide the PDF/DOCX caveats.
- Never let GTM outrun the installed app.
