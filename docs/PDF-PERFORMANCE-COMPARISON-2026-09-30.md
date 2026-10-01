# Mac PDF resource comparison — 2026-09-30

Status: matched ViewRight before/after workload completed on 2026-10-01; cross-app benchmark & release qualification remain unfinished.
Peak & settled memory values below were recalculated from saved raw samples & matched
`summary.json` on 2026-09-30. Original comparison runs are retained below; isolated ViewRight continuation is recorded separately.

## Metric & workload

- Memory: sum of app-owned coalition physical footprints, including owned helpers;
  decimal MB (1 MB = 1,000,000 bytes). This is neither host-only RSS nor all WebKit processes.
- Peak: maximum sampled footprint in specified phases; 0.25-second requested sampling,
  with collection overhead. Shorter spikes can be missed.
- Settled: median footprint in final 30 seconds of idle phase, except Preview's four-PDF
  idle phase, which lasted 26.87 seconds.
- CPU: percentage of one core over final idle window; Mach timebase conversion was
  independently calibrated against process CPU time. Chrome's four-PDF CPU remained elevated.
- Same frozen PDFs: `scan-2page.pdf`, `sample.pdf`, `text-50page.pdf`, `image-6page.pdf`.
  File sizes & SHA256 hashes are in fixture manifest below.
- Apps used different navigation sequences & foreground states. Preview, Safari & Chrome
  visited four documents & exercised zoom; ViewRight's latest four-PDF run activated only
  first PDF. It also restored two untitled drafts. **Do not rank ViewRight from that row.**
- These runs do not establish repeatability, opening latency, scroll latency, edit fidelity,
  or Windows performance. Whole-app footprint includes each app's own shell overhead.

## Observations

| App/version | One PDF peak MB | One PDF settled MB | Four PDFs peak MB | Four PDFs settled MB | Four-PDF idle CPU, one core |
|---|---:|---:|---:|---:|---:|
| Preview 11.0 | 353.0 | 297.1 | 628.1 | 459.4 | 2.21% |
| Safari 27.0, cold session | 537.5 | 411.8 | 858.9 | 575.8 | 1.34% |
| Chrome 154.0.8037.92, isolated profile | 870.7 | 594.1 | 1,334.1 | 1,033.8 | 14.57% |
| ViewRight 0.1.131, **different workload** | 399.3 | 257.7 | 663.1 | 234.1 | 3.92% |
| Adobe Reader / Acrobat | Not measured | Not measured | Not measured | Not measured | Not measured |

One-PDF idle CPU: Preview 2.75%, Safari 1.05%, Chrome 1.09%, ViewRight 1.81%.
ViewRight's one-PDF run also contained two restored untitled drafts.
Four-PDF peak takes maximum across open, activity & idle phases; ViewRight uses latest
`clean-four-open` / `clean-four-idle` phases despite restored drafts.

Adobe Reader was not installed for measurement. Official signed/notarized installer was
downloaded & reached macOS administrator authentication; no Reader/Acrobat measurement exists.
Reader installation would establish Reader performance, not paid Acrobat Pro performance.

## Exclusions & separate evidence

- Safari warm-session results included prior user browsing & are excluded; cold phases used above.
- Initial Preview monitor identity failure is excluded.
- Fresh historical ViewRight 0.1.108 launch did not paint PDF; that attempt is excluded.
- Separate earlier **completed pre-editing 0.1.108** test: four PDFs, six cycles, 78 asserted
  actions; peak 1,167.6 MB, settled 645.8 MB. This proves a large peak existed before PDF
  editing was introduced. Its workload differs from table above.
- Current installed 0.1.131 longer mixed Markdown/PDF editing workload reached 1,220.8 MB,
  then settled in same process at 629.6 MB. This is separate from competitor runs.
- Earlier demo charts mixed host-only ViewRight RSS with broader browser process totals;
  those figures cannot support comparative product claims.
- Original ViewRight state was restored & byte-checked. Safari original window archive was
  preserved, but automated reopening failed; user restoration remained required when summary
  was written. This report does not claim restoration completed.

## Renderer handoff & release recommendation

Installed Mac reading uses PDFKit. Explicit text-edit, annotation, stamp or OCR action first
closes native view, preserves page/zoom/fit/rotation, then lazy-loads PDF.js editor. Native
reading failure also falls back to PDF.js. Saving does not return to PDFKit: editor remains
owner until pane unmount/close, retaining edit & undo state. Windows uses PDF.js throughout.

Keep implementation rather than deleting PDF editing. Temporarily withhold editing from
release qualification until installed Undo/Redo, save/reopen & resource acceptance pass.
Annotations use same PDF.js editing path, so they also need those checks. Scanned-image text
rewriting is already deferred from release UI; manual OCR is a separate explicit action.
Form filling is currently documented as not built. Removing OCR alone cannot resolve a
memory peak demonstrated in pre-editing builds.

## Evidence

- [Raw summary](../.cache/mac-pdf-comparison-20260930/summary.json)
- [Fixture hashes](../.cache/mac-pdf-comparison-20260930/fixture-manifest.json)
- [CPU calibration](../.cache/mac-pdf-comparison-20260930/cpu-calibration.json)
- [Preview samples](../.cache/mac-pdf-comparison-20260930/preview/samples.jsonl)
- [Chrome samples](../.cache/mac-pdf-comparison-20260930/chrome/samples.jsonl)
- [Safari first stages](../.cache/mac-pdf-comparison-20260930/safari/stage1-samples.jsonl)
  & [final idle](../.cache/mac-pdf-comparison-20260930/safari/samples.jsonl)
- [ViewRight samples](../.cache/mac-pdf-comparison-20260930/vr131/samples.jsonl)
- [Historical completed run](../.cache/historical-pdf-108/summary.json)
- [Installed qualification & failures](../state.md)
- [Mac handoff](../src/documents/pdf/MacPdfReadPane.tsx)
  & [renderer lifetime](../src/documents/pdf/NativePdfDocument.tsx)
- [Current feature scope](FEATURES.md)

Raw evidence is local ignored `.cache` content; committing this report does not archive those
files. Report is committed; raw cache evidence remains local.

## Isolated ViewRight continuation — background control restored

Resumed chat exposed plain Node REPL without CUA initialization. Existing supplied CUA library
responded after initialization; no reconnect, permission change or app restart was required.
Control receipt: `.cache/pdf-reactivation-20260930/control-recovery.json`.

Installed 0.1.131 used PDFKit reading at 960×560 logical pixels, DPR 2. This differs from earlier
competitor window dimensions, so these measurements do not establish a competitor ranking.
Frozen fixtures retained their original hashes; no OCR was requested. All four titles, actual
page pixels, zoom changes & revisit screenshots were checked in same PID 86260.

| Phase | Peak owned MB | Final 30-second median MB | CPU, one core |
|---|---:|---:|---:|
| Cold restored: one active, three never visited | 321.9 | 233.9 | 35.75% |
| All four visited, zoomed & revisited; one active idle | 446.7 | 202.0 | 1.59% |
| Four tabs confirmed closed, same process | 418.8 | 295.9 | 6.43% |

Revisit observation times were 714, 514, 755 & 518 ms, including AX/screenshot observation.
Unconfirmed sidebar-close phase is excluded. Higher final closed-tab footprint remains recorded;
it is not evidence of complete reclamation. Cold idle CPU remains unexplained in this bounded run.
Inactive offloading remains an intentional performance advantage, measured separately from visits.

Editing workload peaked at 633.5 MB. Source replacement undo/redo passed inline. An overflowing
replacement failed safely without changing disk; correcting it to shorter text still failed
because both original & corrected commands were sent to composer. Native metadata confirms
both replacement lengths, targeting identical source bounds. Source patch now sends latest
replacement per exact source locator to preview & prepare while retaining full undo history.

FreeText passed zoom, undo, redo, ordinary save & close/reopen. Saved PDF contains `/FreeText`,
`ANNOTATION 930` & appearance stream; reopened screenshot shows annotation. Native reader AX
omits annotation text, so pixel inspection supplies reopen evidence.

All native monitored phases recorded zero foreground violations. ViewRight was quit, disposable
runtime archived & original app data/WebKit/cache/preferences restored with matching hashes.
Raw samples, screenshots, regression & restoration receipts: `.cache/pdf-reactivation-20260930/`.

### 0.1.132 installed correction regression

Seal `viewright-0.1.132-0cded1c0` passed signing/notarization & was tested in isolated background
runtime. Its native wire carries only corrected 15-byte command; preview & prepare composition
succeed. Save still fails native structural verification, leaving disk unchanged. Owned coalition
peaks at 415.1 MB; zero foreground violations. Original 0.1.131 & user runtime were restored.

Native fixture reproduction isolates randomized reverse font mapping: WinAnsi space aliases
include unmeasured 0xA0, but fresh graph requires supported glyph metrics. Source now filters
invalid aliases, prefers identity bytes & chooses deterministic remaining codes. Regression
checks exact encoding, corrected text, preserved sibling & successful staging across 32 fresh
compositions. Raw evidence: `.cache/pdf-reactivation-20260930/native-correction-regression.log`
& `native-pdf-final.log`; installed evidence under `installed-132/`.


### 0.1.133 installed source acceptance

Signed/notarized seal `viewright-0.1.133-63acaa1d` installed locally without publication. In isolated
background runtime, overflowing replacement was rejected; corrected replacement saved successfully,
then inline undo/redo & second save passed. Disk extraction preserves sibling text & second page;
reopen screenshot shows `SOURCE TEST 931`. One-PDF editing workload peak 505.7 MB; separate
cleanup/reopen monitor peak 597.2 MB, same PID, zero foreground violations. These are not four-PDF
benchmark results. Ten-minute workload ended before annotation reactivation; large Markdown never
opened. Earlier 0.1.131 annotation save/reopen evidence remains separate.

Quit exposed unexpected unsaved marker after annotation discard/close/reopen. Close teardown omitted
PDF dirty cleanup while clearing DOCX/image state. Follow-up source clears closed PDF path via
synchronous setter; watcher regression verifies closed path removal & preservation of another path.
Installed 0.1.133 does not include this follow-up. Original app data, WebKit, cache & preferences were
restored with matching hashes; ViewRight quit. Raw result: `installed-133/result.json` under evidence
root `.cache/pdf-reactivation-20260930/`.


Validation before final dirty-marker follow-up: 56 focused PDF tests & 97 native PDF checks passed;
Clippy, typecheck & frontend build passed. Earlier full frontend run had 2369 passes & one Markdown
undo/redo timing failure (51.449 ms against 50 ms); isolated performance corpus rerun passed all 27.

Follow-up validation: focused watcher suite passes all 12 tests; typecheck, frontend build,
changed-file Biome & whitespace checks pass. Later 0.1.134 full-suite run exposed missing PDF setters
in three test harnesses. Harnesses are repaired & all 2372 frontend tests across 271 files pass.


## Matched larger ViewRight workload — 2026-10-01

**No peak reduction. Installed 0.1.133 reproduces greater-than-1-GB footprint.** One matched pair
peaked at 887.3 MB on 0.1.131 & 1,243.1 MB on 0.1.133 (+355.9 MB, +40.1%). This is measured pair
outcome, not an estimate from different workloads or proof of repeatability across launches.

Both signed builds ran from `/Applications/ViewRight.app`, backgrounded, with identical initial
app-data/settings, fresh isolated WebKit/cache, 960×560 captures & same seven hash-verified files:
four frozen reading PDFs, two-page source-edit PDF, 287,479-byte Markdown & syntax Markdown.
Baseline came from canonical sealed updater archive `viewright-0.1.131-4ed83e77`; candidate was
installed seal `viewright-0.1.133-63acaa1d`. Earlier backup app failed signature validation & was not
used. Candidate root Finder metadata was archived & removed for strict signature validation;
executable/resource bytes were unchanged.

Each run performed same 337 recorded semantic actions: seven visits, large Markdown Source/Hybrid
transitions plus typing/undo/redo, source replacement & FreeText entry, twelve cycles across all
seven tabs with PDF page/zoom changes, explicit PDFKit→PDF.js handoff for all five PDFs, then
closing all seven tabs. Action logs compare equal after removing timestamps/observation metadata.
FreeText entry was observed; these measurements do not qualify annotation reactivation fidelity.
No OCR or disk save was requested. All fixture hashes remained unchanged.

| Metric, owned physical footprint | 0.1.131 | 0.1.133 |
|---|---:|---:|
| Whole workload peak | 887.3 MB | 1,243.1 MB |
| Idle after first six cycles | 625.7 MB | 907.3 MB |
| Idle after all editors & twelve cycles | 504.3 MB | 1,030.5 MB |
| Idle after all tabs closed, same process | 513.5 MB | 965.1 MB |
| Closed-tab idle CPU, one core | 0.33% | 0.33% |

Idle values are final-30-second medians within phases lasting at least 45 seconds. Each version kept
one PID throughout: 10841 & 18330 respectively. Zero foreground violations. At respective peaks,
native host footprint was 475.8/463.2 MB & WebContent 268.3/657.4 MB; extra footprint is mainly
WebContent. These observations identify contribution, not its allocation/root cause. Fixed order
was baseline then candidate; no OS-wide cache purge or statistical replicate was performed.
Original historical 1,220.8 MB result remains separate; latest run independently reproduces issue.

Original app data, WebKit, cache presence/absence & preferences restored with exact hashes;
installed 0.1.133 retained & quit. Strict codesign & Gatekeeper checks pass. No build or publication.
Raw evidence: `.cache/pdf-mixed-comparison-20261001/summary.json`, versioned samples/action logs,
fixture manifest, screenshots & restoration receipt. REPL evidence-routing correction is recorded
in adjacent note; baseline cycle/final captures & all resource samples remained intact.

## Inactive rendering repair — 2026-10-01

Source commit `6b7d7579` prevents queued PDF.js page rendering after tab deactivation. Regression
fails on prior viewer source & passes after repair; focused PDF checks pass 22 tests, all 2372
frontend tests pass, & typecheck/lint/build pass. Version 0.1.134 is source only; no installed peak
reduction has been established. Different-order isolated 0.1.133 probe peaks at 665.6 MB through
seven cycles & does not replace matched 1,243.1 MB result above.

Managed Mac release build stops before compilation: configured Developer ID Application identity
is unavailable. Public certificate extracted from strictly verified installed 0.1.133 app matches
team `6KLGD3LLKF`, remains valid through 2031, & was restored to login keychain. Matching private-key
identity remains absent; login lists only unrelated Apple Development identity, System lists none.
Existing signer backup/provisioned keychain location is required for signed installed qualification.
Installed 0.1.133 remains quit, original runtime restored exactly, & no publication occurred.
Evidence: `.cache/pdf-root-cause-20261001/`, including `build-134-final.log`, regression logs,
full-suite/build logs, allocation maps & runtime-restoration receipt.

## Devin SWE 2 probes — 2026-10-01

Official Devin CLI 3000.11.3 ran `swe-2-high`, session `seemly-fine`. Root reviewed scripts,
raw samples, model/session identity, transcript, reconnect & completed final control.
One investigation turn reached its 20-minute limit; resumed control completed & cleanup passed.
Production source stayed unchanged. Earlier installed matched peak remains **1,243.1 MB**.

| Diagnostic workload | Observed outcome |
|---|---|
| Initialized single PDF, four switches, old/fixed viewer modules | Both release inactive page canvases; closed census 18/18 |
| Old viewer module, twelve rapid switches | Zero observed inactive canvas pixels |
| Four initialized PDFs, two rounds & scroll/deactivate, old/fixed viewer modules | Zero observed inactive canvas pixels in both; four documents remain open at final sample |
| Intended 1.15 MB Markdown via bulk `Input.insertText` | Largest observed renderer RSS 5.35 GB; insertion roughly 180 seconds; exact raw-state proof missing |
| 1.15 MB Markdown via direct CodeMirror transaction | Raw state/hash verified; largest observed renderer RSS 700.2 MB; data-read/dispatch/hash 1.465 seconds |

Module controls replace only `PdfViewer.tsx` with pre-repair source using cache-only Vite plugin;
remaining app source is current 0.1.134. These are hidden Chromium development workloads,
not complete installed-build comparisons. RSS samples retain per-process PID/parent/type; they
are neither WebKit physical footprint nor renderer-family sums presented as page memory.
Observed peak is sampled maximum, not guarantee of every transient allocation being captured.

Transaction control verifies 1,149,916 UTF-8 bytes / 1,149,908 UTF-16 units against four copies of
original Markdown fixture, SHA256 `cd273207f9b140184609de74d1e18e952335d672e15f3c759df350798df5feac`.
It reaches same projected text length as bulk-input case while avoiding multi-GB cost in this run.
That makes bulk-input ingestion worth isolating; it does not prove app reconciliation costs nothing,
qualify ordinary paste, or establish cause of installed mixed-workload growth. After GC, transaction
heap is 81.1 MB; closing tabs balances acquired/released resources 7/7 with zero live resources.

Separate offscreen WebKit diagnostic reached about 380 MB WebContent physical footprint & about
102 MB after closing tabs. Scroll evaluation failed, process ownership relied on PID appearance,
& fixed-module comparison was incomplete; this is partial engine evidence only. Original claims
attributing WebKit Malloc bytes to canvases, ruling Markdown out, or declaring installed peak fixed
were rejected. Existing queued-render regression proves source defect independently.

Installed reader-only versus early-editor-handoff comparison remains explicit next discriminator.
Root native automation reported locked Mac & failed automatic unlock; no ViewRight launch occurred.
No new product patch, build, install or publication. All owned diagnostic processes & ports stopped;
original app-data, WebKit, cache, preferences, unrelated audit & seven fixture hashes preserved.
Evidence: `.cache/pdf-devin-probes-20261001/worker/`, final `control-monitor-receipt.json`,
`root-review.json`, raw module/Markdown sample files & recorded failures.
