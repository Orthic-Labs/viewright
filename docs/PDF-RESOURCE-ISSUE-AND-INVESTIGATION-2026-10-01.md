# PDF peak resource usage: issue, reader comparisons & investigation

Recorded: 2026-10-01. Scope: Mac PDF reading, editing & mixed Markdown/PDF workloads.
This report consolidates existing measurements; writing it did not rerun benchmarks.

## Current outcome

**Issue remains unresolved. No verified installed fix eliminates high PDF/mixed-document peak memory.**

Latest matched installed comparison used identical seven files & 337 actions. ViewRight
0.1.131 peaked at **887.3 MB**; 0.1.133 peaked at **1,243.1 MB**, an increase of **40.1%**
in this pair. After closing every tab, same-process idle remained **965.1 MB** on 0.1.133.
Some narrower workloads improved; those improvements did not survive broader acceptance.

Installed app is signed/notarized **0.1.133**, left quit after probes. Source is **0.1.134**
with inactive-render & PDF dirty-state repairs. Source tests pass; repaired source has not
been installed or measured under matched native workload. No investigation candidate was published.

Adrian asked for verified resource reduction, then larger workloads & Devin CLI SWE 2 probes.
Work produced several real repairs & extensive measurements, but repeatedly stopped at partial
results. Those results do not satisfy original request for a demonstrated solution.

## What issue means

Repeated PDF tab activation, zoom, scrolling & editor handoff can push owned physical footprint
beyond 1 GB. Large Markdown alongside PDFs adds another pressure source. Quiet CPU & clean
logs can coexist with high memory; closing tabs does not always promptly reclaim footprint.

Mac pure reading currently uses native PDFKit. Explicit source editing, annotation, stamp or
OCR closes native view & loads PDF.js editor, preserving page/zoom/fit/rotation. Native reading
failure can also fall back to PDF.js. Saving does not switch an edited pane back to PDFKit;
editor remains owner until pane unmount/close so edits & undo state survive. Windows uses PDF.js.

High footprint predates PDF editing: completed historical 0.1.108 reading workload reached
**1,167.6 MB** over four PDFs, six cycles & 78 asserted actions. Removing editing or OCR alone
therefore cannot be claimed to solve every observed peak.

## Measurement rules

- Installed Mac measurements sum simultaneous **app-owned coalition physical footprints**,
  including owned WebContent/GPU/helpers. They are not host-only RSS or all system WebKit processes.
- MB means 1,000,000 bytes; MiB means 1,048,576 bytes. Earlier records use MiB & retain that unit
  below. Literal 1 GB & 1 GiB are different thresholds.
- Peak means largest observed sample. Requested intervals were often 250 ms; collection overhead
  & short spikes limit capture. Settled values use stated idle windows, not post-relaunch memory.
- CPU percentages represent one core, with calibrated Mach timebase conversion. Earlier
  unconverted CPU figures are superseded.
- Chromium RSS, JavaScript heap, logical canvas dimensions, native renderer-only measurements
  & installed coalition footprint measure different things. None substitutes for another.
- Matched installed pair is one fixed-order comparison, baseline before candidate. Statistical
  repeatability across launches has not been established.

## All readers included in this investigation

Four frozen PDFs were used: `scan-2page.pdf`, `sample.pdf`, `text-50page.pdf` & `image-6page.pdf`.
App/version labels & values below reproduce reviewed comparison record, not current market versions.

| Reader / tested version | One PDF peak MB | One PDF settled MB | Four PDFs peak MB | Four PDFs settled MB | Four-PDF idle CPU |
|---|---:|---:|---:|---:|---:|
| Apple Preview 11.0 | 353.0 | 297.1 | 628.1 | 459.4 | 2.21% |
| Safari 27.0, cold session | 537.5 | 411.8 | 858.9 | 575.8 | 1.34% |
| Chrome 154.0.8037.92, isolated profile | 870.7 | 594.1 | 1,334.1 | 1,033.8 | 14.57% |
| ViewRight 0.1.131, different workload | 399.3 | 257.7 | 663.1 | 234.1 | 3.92% |
| Adobe Acrobat Reader | Not measured | Not measured | Not measured | Not measured | Not measured |
| Adobe Acrobat Pro | Not measured | Not measured | Not measured | Not measured | Not measured |

One-PDF idle CPU: Preview 2.75%, Safari 1.05%, Chrome 1.09%, ViewRight 1.81%.

**This table does not support a product ranking.** Preview, Safari & Chrome visited all four
PDFs & exercised zoom. ViewRight's listed four-PDF run activated only first PDF & restored two
untitled drafts. Navigation, window sizes & foreground states differed. Later all-visited
ViewRight runs appear separately below; they cannot be spliced into this table as matched results.

### Adobe attempt

Adobe Reader was not installed for measurement. Official signed/notarized installer was downloaded
& installation reached macOS administrator authentication. Installation did not complete; no
Adobe PDF opening, navigation, CPU or memory measurement exists. Reader installation would
measure Reader, not paid Acrobat Pro. Adobe has explicit rows to preserve this missing comparison.

### Comparison exclusions

- Safari warm session included prior user browsing; only cold-session phases appear above.
- Initial Preview monitor identity failure was excluded.
- Fresh historical 0.1.108 attempt failed to paint PDF & was excluded. Separate completed
  historical reading run supplies 1,167.6 MB result.
- Earlier demo charts mixed ViewRight host-only RSS with broader browser totals; comparative
  claims based on those charts were rejected.
- Original ViewRight runtime was restored & byte-checked. Safari window archive was preserved,
  but automated reopening failed; comparison record does not establish completed Safari restoration.

Source: [reviewed reader comparison](PDF-PERFORMANCE-COMPARISON-2026-09-30.md),
[raw app summaries](../.cache/mac-pdf-comparison-20260930/summary.json),
[fixture hashes](../.cache/mac-pdf-comparison-20260930/fixture-manifest.json) &
[CPU calibration](../.cache/mac-pdf-comparison-20260930/cpu-calibration.json).

## Installed ViewRight results across attempts

Rows describe different workloads unless explicitly marked matched. They are not one continuous
before/after benchmark. Narrow improvements & later failures both remain visible.

| Version / workload | Observed peak | Settled / subsequent observation | Result |
|---|---:|---|---|
| Historical 0.1.108; four PDFs, six cycles, 78 actions | 1,167.6 MB | 645.8 MB | High peak existed before PDF editing |
| Matched 0.1.125 → 0.1.126; same two-page scan at 176% | 881.85 → 731.91 MiB | Last-10s median 531.77 → 353.76 MiB | Real narrow improvement; multi-document peaks persisted |
| 0.1.127; four tabs, three cycles, 39 actions | 1,239.36 MiB | 482.74 MiB | Resource acceptance failed |
| 0.1.128; four PDFs, six cycles, 78 actions | 1,009.71 MiB | 448.94 MiB | Packed masks helped; high peak persisted |
| 0.1.129; same four-PDF reading stress | 755.08 MiB | Cold-restart reader sample 289.02 MiB | Native reading improved; restart sample is separate |
| 0.1.129; explicit text/ink editing plus extra cycles | 1,092.43 MiB | WebContent 795.45 MiB at peak | Editor resource acceptance failed |
| 0.1.131; four-PDF reading plus explicit editing | 885.5 MB | 517.7 MB after 45.21s quiet | Below literal 1 GB for this workload |
| 0.1.131; longer Markdown/PDF QA | 1,196.5 MB | Later 528.5 MB followed relaunch | Relaunch does not prove same-process reclamation |
| 0.1.131; subsequent mixed workload, same PID | 1,220.8 MB | 629.6 MB over 29.86s, 0.182% CPU | Mixed workload still exceeds 1 GB |
| Isolated 0.1.131; all four PDFs visited/zoomed/revisited at 960×560 | 446.7 MB | 202.0 MB active idle; 295.9 MB after close | Smaller different workload; 1.59% active-idle CPU |
| Same isolated 0.1.131; editing continuation | 633.5 MB | Source correction failure found | Functional repair needed |
| 0.1.132; isolated correction/save test | 415.1 MB | Save verification failed safely | Candidate rejected; 0.1.131 restored |
| 0.1.133; one-PDF source acceptance | 505.7 MB | Separate cleanup/reopen peak 597.2 MB | Source save passed; not large-workload acceptance |
| Matched larger 0.1.131 → 0.1.133 | 887.3 → 1,243.1 MB | Closed idle 513.5 → 965.1 MB | **No reduction; +40.1% peak in this pair** |
| Different-order isolated 0.1.133; seven mixed cycles | 665.6 MB | Allocation/heap captures taken | Changed order; does not supersede 1,243.1 MB |
| 0.1.134 inactive-render repair | Not measured installed | Source regression & checks pass | Native reduction remains unproven |

Evidence: [state history](../state.md),
[initial installed differential](../.cache/pdf-fix-validation/memory-summary.json),
[127](../.cache/pdf-installed-proof-127/summary.json),
[128](../.cache/pdf-installed-proof-128/summary.json),
[129](../.cache/pdf-installed-proof-129/summary.json),
[historical 108](../.cache/historical-pdf-108/summary.json) &
[latest matched pair](../.cache/pdf-mixed-comparison-20261001/summary.json).

## Latest matched larger workload

Both signed builds ran backgrounded from `/Applications/ViewRight.app`, with identical initial
app-data/settings, fresh isolated WebKit/cache, 960×560 viewport & seven hash-verified files:
four reading PDFs, two-page source-edit PDF, 287,479-byte Markdown & syntax Markdown.

Each run executed 337 semantic actions: visit seven files; large Markdown Source/Hybrid,
typing/undo/redo; source replacement & FreeText entry; twelve mixed tab/page/zoom cycles;
explicit PDFKit→PDF.js handoff for all five PDFs; close every tab. No OCR or disk save occurred.
Idle phases lasted at least 45s; values below are final-30s medians. Each run retained one PID.

| Owned physical footprint / CPU | 0.1.131 | 0.1.133 |
|---|---:|---:|
| Whole workload peak | 887.3 MB | 1,243.1 MB |
| Idle after first six cycles | 625.7 MB | 907.3 MB |
| Idle after all editors & twelve cycles | 504.3 MB | 1,030.5 MB |
| Idle after every tab closed | 513.5 MB | 965.1 MB |
| Closed idle CPU, one core | 0.33% | 0.33% |
| Native host at respective whole-workload peak | 475.8 MB | 463.2 MB |
| WebContent at respective whole-workload peak | 268.3 MB | 657.4 MB |

Extra peak contribution is mainly WebContent. That identifies process contribution, not allocation
owner. On 0.1.133, first-six-cycle phase already reached about **1,226.5 MB before most PDF editor
handoffs**; source-edit PDF was initialized earlier. Editor-only explanation is not established.
Elevated closed-tab footprint demonstrates incomplete observed reclamation, not proof of a permanent leak.

Both runs recorded zero foreground violations. Original runtime & fixtures were restored/verified.
FreeText entry was observed; this benchmark does not qualify annotation reactivation fidelity.

## Repairs implemented & what they established

| Repair / change | Verification & result | Remaining acceptance |
|---|---|---|
| Serialize page raster work; release decoded images after paint; zero discarded canvases; bound offscreen pages | Narrow installed scan improvement; later installed multi-PDF peaks persisted | No universal peak bound |
| Release inactive pure-view panes; lazily initialize editor/OCR capability | Reduced unnecessary retained work while preserving explicit editing | Larger native acceptance still failed |
| Compact 1-bit image masks on Mac; retain ordinary OffscreenCanvas decoding/stamp encoding | Isolated 18-render peak 632.14 → 372.55 MiB; production-worker pixel comparisons 18/18 | Installed 0.1.128 still reached 1,009.71 MiB |
| Integrate native PDFKit for Mac reading; lazily hand off to PDF.js editing | Reading stress 1,009.71 → 755.08 MiB; actual native pixels & page/zoom state checked | Editing & mixed workload still high |
| Suspend inactive core Markdown projections; retain source, caret & history | Source lifecycle/selection/history checks; DOM falls sharply in browser probes | Native mixed-workload benefit unqualified |
| Reject inactive PDF rendering at entry, queued start, after page acquisition & raster completion | Commit `6b7d7579`; regression fails old source & passes repair; discard incomplete layers for clean rebuild | Source-only 0.1.134; no matched installed reduction |
| Clear closed PDF dirty markers synchronously | Focused close/discard watcher regression; other path preserved | Source follow-up absent from installed 0.1.133 |

Latest inactive-render verification: **22 focused PDF tests**, **2,372 frontend tests across
271 files**, typecheck, lint & build pass. Three test harnesses needed PDF dirty setters;
cleanup-count assertion was repaired while actual serialization checks remained.

Other repairs discovered during resource testing: page-field blur handling; stale native updates
during handoff; editor manager/listener/history teardown; native Undo/Redo routing; latest corrected
source replacement composition; deterministic font encoding; annotation placement after zoom/reload;
stale preview after undo; Markdown own-write watcher sequencing; diagnostics off-state & serialized
logs. These are functional/lifecycle fixes, not evidence that 1.24 GB peak is solved.

Installed 0.1.133 source tests reject overflow, save corrected replacement, preserve sibling text
& second page, support inline undo/redo & repeated save, then show corrected pixels after reopen.
Earlier FreeText/Ink/Stamp checks remain separate. Continuous native ink stroke & annotation
reactivation were not fully qualified. Setup-recovery prototype was rejected for mixed-edit preview
fidelity & secure URL failures; dirty PDFs now require Save or Close before preparation.

## Experiments tried without establishing resolution

### Canvas, decoding & native graphics differentials

These are diagnostic native WKWebView/renderer probes with mocked IPC, **not installed acceptance**.
Within each series, same harness/workload was used; do not compare separate series as one baseline.

| Series 129 case | Peak MiB | Outcome |
|---|---:|---|
| Graphics-instrumented frontend | 867.47 | Reference diagnostic |
| Idle-frozen final | 883.99 | High peak persisted |
| Flatten page to image | 955.19 | No resolution |
| Canvas pool | 875.86 | No resolution |
| Four-million-pixel cap | 894.46 | No resolution |
| Print-intent render | 858.07 | No resolution |
| Offscreen scratch canvas | 858.14 | No resolution |

| Series 130 case | Peak MiB | Outcome |
|---|---:|---|
| Baseline | 881.36 | Reference diagnostic |
| Scratch pool | 903.32 | No improvement |
| Larger scratch pool (`scratch-pool96`) | 958.36 | No improvement |
| Precomputed native scan raster | 862.14 | No resolution |
| Content visibility change | 896.10 | No improvement |
| Disable PDF pane promotion | 904.49 | No improvement |
| Precomputed native scan & image rasters | 746.08 | Lower diagnostic peak; native raster cost excluded |
| Opaque canvas | 867.16 | No resolution |
| Crop raster to viewport | 828.58 | Lower diagnostic peak; no installed acceptance |
| Synchronous mask readback | 867.10 | No resolution |
| CPU canvas hints | 877.85 | No resolution |
| Document-cache cleanup | 913.75 | No improvement |

Additional decoding controls:

- Disable OffscreenCanvas decoding: isolated scan peak **668.3 → 347.0 MiB**, median render
  roughly **2.8× slower**, conflicting with stamp-save support. Rejected as global product fix.
- `PDFDocumentProxy.cleanup()` between cycles: no material isolated peak reduction.
- Chunked mask experiment: **593.32 MiB**, versus baseline **632.14 MiB** & compact-mask
  **372.55 MiB** in same static 18-render series. Compact masks selected instead.
- Canvas instrumentation recorded **97.97 MB logical concurrent high-water** & about
  **3.81 GB cumulative resize allocation**. Churn is substantial; logical bytes do not attribute
  full native graphics footprint.
- Original forensic controls varied masks/OffscreenCanvas, inspected operator-list/print intent
  & WASM behavior, & captured WebContent/GPU allocation maps. They supplied investigation inputs,
  not standalone installed-reduction qualification.

Evidence: [series 129](../.cache/pdf-graphics-diagnosis-129/summary.json),
[series 130](../.cache/pdf-graphics-diagnosis-130/summary.json),
[OffscreenCanvas controls](../.cache/pdf-memory-proof-127/ab-summary.json),
[mask variants](../.cache/pdf-memory-proof-127/static-ab-summary-128.json),
[canvas instrumentation](../.cache/pdf-graphics-diagnosis-129/README.md) &
[original forensic samples](../.cache/pdf-cause-ab/samples.jsonl).

### Standalone native PDFKit & raster probes

Initial fresh-process PDFKit probe at 1440×789 logical / DPR 2 observed settled footprints
**68.14 MiB** for small text PDF, **68.09 MiB** for 50-page text PDF & **150.03 MiB** for
six-page image PDF. Teardown left similar resident footprints, consistent with caches surviving
until process exit. These were synthetic probe fixtures, not matched installed app comparisons.

Later hidden PDFView instrumented delegate attachment & actual view-driven painting:
**414 draw callbacks across 24 states / three cycles**, all background, no manual draws.
Peak **306.63 MiB**, ending **222.02 MiB**. Earlier runs without proven painting/delegate
attachment were superseded. Direct PDFKit/CoreGraphics raster tests also checked scan scaling,
crop/rotation metadata & FreeText appearance; six image pages were rasterized separately.
Precomputed PNG substitution omitted native-generation cost & full zoom fidelity, so it was
not accepted as renderer replacement. Verified view-driven results motivated actual PDFKit integration.

Evidence: [initial PDFKit summary](../.cache/pdf-memory-investigation/pdfkit/benchmarks/native-1440x789-2026-09-30/SUMMARY.md),
[verified view-driven PDFKit](../.cache/pdf-native-raster-130/pdfview/summary.json),
[native scan rasters](../.cache/pdf-native-raster-130/summary.json),
[PDFKit appearance](../.cache/pdf-native-raster-130/pdfkit/summary.json) &
[image raster results](../.cache/pdf-native-raster-130/nativeimage/summary.json).

### Heap, allocation maps & Markdown pressure

Different-order installed 0.1.133 probe reached 665.6 MB. During PDF editing, allocation map
showed **456.2 MB resident WebKit Malloc** & **42.9 MB JS VM**. Malloc zone does not identify
canvas, image, layout or worker allocation owner. About 4.2 GB reserved WASM address space is
not 4.2 GB physical footprint. `heap` emitted remote-read warnings; captures do not establish owner.

Earlier JavaScript snapshots showed about **136 → 127 MB** active/inactive heap, including
roughly 88 MB development source material. DOM fell **1,805 → 200** nodes; projected editor
children fell **1,594 → 1**. Chromium release behavior does not rule Markdown out in native WebKit.

Related cold-load/prefetch A/B ran eight trials per variant: requests **39 → 37** & transfer
bytes **2,302,240 → 1,931,727**, with source-opening behavior recorded. That is load-path evidence,
not a PDF native-memory fix. Evidence: [prefetch observations](../.cache/prefetch-ab-results.json).

Allocation/heap evidence & source regression logs: [root-cause investigation directory](../.cache/pdf-root-cause-20261001/).

## Devin CLI SWE 2: additional probes

Official Devin CLI **3000.11.3**, model **`swe-2-high`**, local session **`seemly-fine`**.
Supervision verified identity, authoritative transcript, control write, reconnect & final completion.
One review turn reached 20-minute limit; resumed final control completed normally. Devin owned
cache-only diagnostic work; no production patch, commit, install or native ViewRight control.

Old-module control substitutes pre-repair `PdfViewer.tsx` into current development app. It is
not complete 0.1.133 versus 0.1.134 build comparison. All complete controls below used hidden Chromium.

| Probe | Result | What it establishes |
|---|---|---|
| One real initialized PDF editor; four switches; old/fixed module | Both zero inactive page canvases; closed resource census 18/18 | No differential under this workload |
| Old module; twelve rapid 350ms switches | Zero observed inactive canvas pixels | No observed retention; no fixed-module burst pair |
| Four initialized PDFs; two round-robins; scroll full extent then deactivate | Both zero inactive canvas pixels; final JS heap about 31 MB | No differential; tabs remained open |
| Same multi-PDF control, final census | Old 58 acquired / 49 released; fixed 59/50; nine live each | Live resources remain for open documents; not closed-tab leak proof |
| Intended 287 KB Markdown via bulk `Input.insertText` | Largest observed renderer RSS 1,346.4 MB | Approximate-size ingestion pressure |
| Intended 1.15 MB Markdown via bulk `Input.insertText` | Largest observed renderer RSS **5,349.9 MB**, roughly **180s** insertion | Large transient; exact raw replacement proof absent |
| Exact 1.15 MB Markdown via CodeMirror transaction | Largest observed renderer RSS **700.2 MB**; data-read/dispatch/hash **1.465s** | Direct transaction avoids multi-GB cost in this run |

Exact transaction control verifies **1,149,916 UTF-8 bytes / 1,149,908 UTF-16 units** from four
copies of original fixture, SHA256
`cd273207f9b140184609de74d1e18e952335d672e15f3c759df350798df5feac`.
Post-GC heap is 81.1 MB; closing all tabs balances **7 acquired / 7 released / zero live**.
Recorded 1.465s includes data read & hashing, not only editor dispatch time. Valid RSS subset
contains 35 continuous samples, median interval about 0.368s.

Bulk case & transaction case use different input methods; bulk case lacks exact raw-state proof.
They identify useful ingestion discriminator, not installed-version reduction or proof that
app reconciliation contributes nothing. Native user paste was not qualified by this control.
During bulk insertion, OS stack sample reported about 5.1 GB peak in its rounded units;
unsymbolicated ChromeMain frames did not attribute deeper allocation cause.

### Failed, corrected & incomplete Devin probes

- Initial PDF v1 did not prove editor initialization: zero editor layers & optional/swallowed
  waits. Its plain-reader resource balance cannot validate editor behavior; retained as superseded.
- Initial Markdown v1 used wrong select-all shortcut, appended content & projected about 1.42M
  characters instead of intended 1.15M. Rejected for exact-size comparison.
- Corrected Markdown v2 still had null editor-length/selection introspection. Projected text
  proves approximate scale only; final CodeMirror API control supplied exact state/hash proof.
- First v2 loop stalled at second navigation. Root verified owned processes & terminated them;
  harness failure was not presented as app OOM.
- Initial multi-PDF toolbar selector hit inactive pane. Corrected selector scoped active pane
  & required editor banner/layer assertions for every document.
- Final transaction script initially had syntax error; failed attempt excluded from valid samples.
- Partial offscreen WKWebView attempt reached about **379.6 MB WebContent**, about **102.1 MB**
  after close. Initial footprint API guard produced invalid zero readings & was corrected.
  Scrolling failed; ownership relied on PID appearance; fixed-module pair was unfinished.
  This is partial engine evidence, not installed acceptance. Further custom native hosts were stopped.
- Claims that WebKit Malloc proves canvas ownership, Chromium rules Markdown out, negative
  controls exhaust mechanisms, or source regression proves installed peak cause were rejected.

Evidence: [root-reviewed findings](../.cache/pdf-devin-probes-20261001/root-review.json),
[final monitor receipt](../.cache/pdf-devin-probes-20261001/control-monitor-receipt.json),
[worker scripts & raw measurements](../.cache/pdf-devin-probes-20261001/worker/).
Root-reviewed findings govern where worker prose makes stronger causal claims.

## OCR branch investigated separately

Reading/matched resource runs invoked zero OCR. Accurate Apple Vision was nevertheless investigated
because explicit OCR stalled or failed repeatedly on this host.

| Attempt | Outcome |
|---|---|
| Cap input longest edge at 1800px, preserve aspect & normalized coordinates | Bounds raster cost; does not guarantee fast recognition |
| Compare actual Rust backend with direct Swift Vision canary | Both slow/stalling; native recognition implicated rather than Rust resize alone |
| Fast versus accurate recognition | Fast succeeds but language support differs; no silent substitute |
| Remove redundant live availability request; one worker at a time; caller timeout | Bounds UI wait & concurrency; request permit retained until native exit |
| Accurate production options & warm document | First calls took about 61–64s; repeated same-process call could fail with `e5rtError` 13 |
| Retain one request, fresh autorelease/request pool, explicit GPU | Second same-process failure persisted; request lifetime/GPU not sufficient fix |
| Revision 2; revision 3 CPU selection; fixed English/no automatic language | Did not establish reliable repeated recognition |
| Separate worker/process isolation, timeout/reaping/recovery checks | Later installed-helper baseline passes bounded failure/recovery; successful cases about 77–87s |
| Main-runloop/background recognition & actual scan worker | Successful about 79s canary / 71.44s scan; slow startup persists |
| Installed explicit scanned-page UI OCR | Succeeds in 71.847s; tab switch responsive during recognition |

OCR safety/responsiveness improvements are separate from PDF peak resolution. Diagnostic Swift
exception terminating probe is not evidence that ViewRight crashed. Repeated Vision failures
do not establish operating-system root cause.

Evidence: [state record](../state.md), [retained request](../.cache/ocr-proof-130/retained-request-result.json),
[GPU control](../.cache/ocr-proof-130/gpu-request-result.json),
[fresh pool](../.cache/ocr-proof-131/fresh-pool-result.json),
[revision 2](../.cache/ocr-revision-proof-131/revision2-result.json),
[CPU revision 3](../.cache/ocr-revision-proof-131/revision3-cpu-result.json),
[fixed English](../.cache/ocr-language-proof-131/revision3-fixed-en-result.json),
[runloop](../.cache/ocr-main-runloop-proof-140/result.json),
[actual scan](../.cache/ocr-actual-page-proof-140/result.json) &
[worker isolation validation](../.cache/ocr-isolation-validation-134/).

## Why qualification stopped & what remains

Two observed blockers are distinct:

1. Native automation reported Mac locked & automatic unlock failed on repeated checks.
   No ViewRight launch occurred during Devin phase. Installed 0.1.133 investigation can proceed
   once native desktop is accessible; it does not require new build.
2. Managed 0.1.134 Mac release build stopped **before compilation** because configured
   Developer ID Application identity lacked matching private key. Valid public certificate was
   recovered from verified installed 0.1.133 & restored to login keychain, but certificate alone
   cannot sign. Existing signer backup/provisioned keychain location remains needed. No signing
   bypass or unsigned release qualification was attempted.

These blockers explain missing native follow-up; they do not turn partial probes into solution.
Earlier native-control failure had different cause: resumed Node REPL lacked CUA initialization.
Initializing supplied CUA restored background control without reconnect, permission change or
app restart. Later locked-Mac observation is physical desktop-access failure, not that REPL defect.
Remaining discrimination & acceptance are concrete:

- Compare fresh installed 0.1.133 **reader-only** versus **all five PDFs handed to editor before
  cycle one**, with same seven fixtures, twelve mixed cycles & same-process closed idle.
  This separates reader/Markdown pressure from editor-conditioned growth.
- Capture owned footprint & WebContent allocation maps during cycles 1/3/6 & closed idle;
  identify retained allocation owners rather than infer them from zone labels.
- Install signed 0.1.134 & rerun exact 337-action acceptance against baseline; repeat launches
  to test reproducibility. Verify native pixels, dirty/history behavior & annotation reactivation.
- Complete Adobe Reader measurement & align reader workloads/viewports before claiming ranking.

## Preserved state & evidence index

Original app data, WebKit, cache & preferences were hash-restored after native testing. Seven
fixtures retained hashes; unrelated audit draft was preserved. Final Devin cleanup found no owned
diagnostic processes or listening QA ports. Installed 0.1.133 remained quit; R2 publication stayed on hold.

Raw `.cache` evidence is local & ignored; committing this report does not archive raw files.
Primary pointers:

| Evidence | Location |
|---|---|
| Canonical app state & source/native distinction | [state.md](../state.md) |
| Reader comparison & installed continuation | [comparison report](PDF-PERFORMANCE-COMPARISON-2026-09-30.md) |
| Initial native measurements/PDFKit probe | [memory investigation](../.cache/pdf-memory-investigation/) |
| Initial scan fix & functional validation | [fix validation](../.cache/pdf-fix-validation/) |
| Masks, decoding A/B & pixel fidelity | [memory proof 127](../.cache/pdf-memory-proof-127/) |
| Graphics experiments | [series 129](../.cache/pdf-graphics-diagnosis-129/) & [series 130](../.cache/pdf-graphics-diagnosis-130/) |
| Native raster & verified PDFView | [native raster 130](../.cache/pdf-native-raster-130/) |
| Installed competitor runs | [Mac reader comparison](../.cache/mac-pdf-comparison-20260930/) |
| Native editing/save regressions & 131/132/133 tests | [reactivation investigation](../.cache/pdf-reactivation-20260930/) |
| Latest matched seven-file / 337-action pair | [matched mixed comparison](../.cache/pdf-mixed-comparison-20261001/) |
| Inactive-render regression, tests, maps & signer recovery | [root-cause investigation](../.cache/pdf-root-cause-20261001/) |
| Supervised SWE 2 session, corrections & exact transaction | [Devin probes](../.cache/pdf-devin-probes-20261001/) |
