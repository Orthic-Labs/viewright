# ViewRight: blind benchmark of user-flow QA

2 January 2027, Windows (Dell). Branch `bench/blind-qa`. The user flows were written and frozen without the old QA, other agents' QA
proposals or the app's interface source.

## Result

**The method turns documents into repeatable Go journeys. It has not yet proved that ViewRight works.**

| Level | Journeys |
|---|---|
| Defined | 273: 181 current, 46 pending, 46 disputed |
| Generated and compiled | 181 current; pending and disputed ones are listed, never generated |
| Run on the real program | 1 (`UJ-CLI-004`), twice: PASS, PASS |
| Held | 180 |
| **Verified** (passes on the real program, fails on both stand-ins) | **0** |
| Not run | every window journey; everything on the Mac |

The one pass is weak. `UJ-CLI-004` also passes on a program that refuses every command, so it proves little. The control caught it, and a
reviewer who had not seen the control result predicted it. Evidence: [levels](evidence/levels.json), [controls](evidence/controls.json),
[runs](evidence/runs).

These are journey counts, not a share of what customers do.

**Corrected after review, 2 January 2027.** This report first called that result a "false pass". Every step of `UJ-CLI-004` expects a refusal, so
passing on the refusing program is right, and it does fail on the accepting one. It is still not verified: it never checks which refusal was given,
and has no accepted command, so it cannot tell a working program from one that refuses everything. The results are unchanged; the report as
reviewed is commit `a8f2b5e4`.

## Why 180 are held

| Blocker | Journeys it touches | Who can lift it |
|---|---|---|
| Window hold: no app window until nothing can read an owner's profile (bogusyogi/rightkit#4058) | 171; for 26 it is the only blocker | Adrian, to resume #4058 |
| Terminal journeys: `open` reaches the signed-in person's own ViewRight; installing; start states that cannot be arranged | 9 | RightKit: a tester identity for `open` |

Most window journeys have further holds: 653 entries in [hold.json](../go/flows/hold.json). By my sorting of the reasons: the runner cannot do or
read it (188), the window hold (171), a sample file is missing (134), the control was not found in the interface source (60), a terminal journey cannot see a window (26),
a start fact cannot be arranged (12), other, mostly a step that names no key (62).
Reviewer 2 sampled 60: 38 true, 5 wrong, 2 doubtful, 15 window holds not checked. The holds are therefore not all sound.

## Pins

| What | Value |
|---|---|
| Product commit | `876f7a3b154ada65d442dc8ae7a9cce61cc9257c`; no product file differs on this branch |
| Commit built and run | `f441221bcc55d1d198734aee4dcb5f07a81574c0`, through Gate `0.6.48-dev.8` |
| Program run | `viewright-cli.exe`, SHA-256 `8b325ebc596e1adbc2911000de0ab78735fd6f5d4c7c9e8ef26489861aea2b3c` |
| Runner | RightKit `qa-journeys`, SHA-256 `cdae13e95cdd2eef19bdabfb3dfd8e42b92f48dfac046e1ddefc61f790439452` |
| Design input | 39 files, `e8083c22179c3bbf7c0b2510152b48d3719ff962f740a2193e17d7bbb19d0b6e` ([list](evidence/ux-input.sha256), [left out](evidence/ux-input.json)) |
| Product documents on the Test branch | `328ab10ba205e3532370c71aff92d72001d1d7ea` |
| Shared Test design | Legion `ff69bf4d06b15c409a7463e0f688ce5193e7df15` ([pin](evidence/test-design-pin.json)) |
| Frozen flows | commit `bf373294`; list `b152a288ee09668e9d4e04b8d6a97524141818cbebe291a65210d27d5a35a591`; 11 of 11 files still match |
| Generated plan | `cfb0934cc369b68598c7d5ed3d05f9b1d7c0dc3265882991ea341624f5460139` |

The program was built from a branch, **not from a merged, qualified release**. The runner also records "app build not checked" for this terminal journey. The journey itself
checked the program's SHA-256 against Gate's stored record.

## Checks

| Check | Result |
|---|---|
| Flow files against the schema, by flowkit and separately by ajv | 11 of 11 |
| Generated twice and compared | 33 files equal |
| Gate: flowkit, Go QA, `viewright-cli`, `viewright-dev` at `f441221b` | pass |
| Runner's own verification of both real runs | pass |
| Stand-in that refuses everything | `UJ-CLI-004` passed. Expected for a refusal, but see the correction above |
| Stand-in that accepts everything | `UJ-CLI-004` failed at step 1, as it should |

## Compared with the old journeys

Reviewer 1 grouped 72 old tests (the old journeys folder holds 86) into 69 flows, after the freeze ([rows with file and line](evidence/review/compare.json)). Coverage is as written, not as run.

| Coverage by the new flows | Old flows |
|---|---|
| Complete | 7 |
| Partial | 32 |
| Absent | 27 |
| Conflicting | 2 |
| Disputed | 1 |

- 134 new current journeys are cited in none of those rows. That means "not matched", not "proven new".
- 40 old tests must stay whatever happens: speed, memory and past bugs that no design document mentions.
- 12 behaviours the old tests protect are missing from the design, such as dragging tabs, the motion setting, copying the whole document, and a refused save keeping the edit.
- No old journey was deleted or weakened. One old check changed: [manifest_test.go](../go/vr/manifest_test.go) now looks only at its own folder's entries. An old journey filed elsewhere still fails as unlisted.

**The new flows do not replace the old suite.**

## What the design got wrong

1. **Files open ready to type, but `docs/FEATURES.md:34` says "Files open for reading."** The old test and `readEdit.js:11` agree with each other, and Adrian had complained about
   read-only opening. The line looks stale. 54 frozen journeys rest on it and would fail a correct app.
2. **Web links in a local page.** `docs/FEATURES.md:132` says a ViewRight tab; the old test expects the system browser. Not run, so either could be wrong.
3. **No message when a save switches a file to UTF-8**, and **no command to export a picture to a new file**. A reviewer read both in the source; neither was seen in the running app.
4. Documents that contradict each other or are stale:
   - `PDF-EDITOR-NOW.md:27` and `FEATURES.md:181-182`; `PDF-EDITOR-NOW.md:9` and `:22`
   - `FEATURES.md:34` and `PRODUCT.md:143` (Ctrl+E); `FEATURES.md:279` and VR-UPDATE-001; `FEATURES.md:258` and `ARCHITECTURE.md:127`
   - `CHANGELOG.md:23` and `FEATURES.md:231` (pinned tabs); `CHANGELOG.md:27` and `text-and-image.md:71`; `CHANGELOG.md:91` and `html-and-web-preview.md:67`
   - the picture size limit, 50 MiB in one place and 200 or 256 MiB in others; `ROADMAP.md:69`; `desktop-shell.md:87`, still "proposed"

The 46 disputed journeys each carry their question in [disputed.json](../go/flows/disputed.json).

## What the flows got wrong

Reviewer 2 read all 181 current journeys ([findings](evidence/review/quality.json)). The frozen files were not corrected afterwards.

- **81 step errors in 65 journeys.** Most leave out a press a person needs, such as choosing "Pin" after a right-click, or name no key. The 11 that leave out Edit follow from point 1 above.
- **35 outcomes in 29 journeys cannot fail.** Paging pictures and zooming a PDF pass if nothing happens. `UJ-SAVE-005` passes with autosave broken.
- **First-run terms.** The harness accepts them on every start, so `UJ-SHELL-001` would pass without testing them. It must be able to leave them unanswered.
- **Five holds are wrong.** The harness can already read the caret, PDF text and links sent to the browser.

I checked the opening rule, the three harness abilities and the terms at source. I did not re-check each of the other findings.

## Blindness

- Four authors wrote flows from the frozen folder only. The [audit of their tool calls](evidence/audit/authors.json) finds no path opened outside it, and no interface source before the freeze.
- They did see the repository's branch and commit subjects, which the host shows every agent. One mentioned the first benchmark's 83 of 95.
- The lead had seen the old journeys before. The lead wrote the format, briefs, tool fixes, window connection and terminal holds, not the flows.
- Control bindings were written after the freeze, from the interface source. They were never tried against the app.
- No other agent's QA proposal was read. The reviewers started after the freeze and did not see each other's work. They are the same model as the authors, so they share its blind spots.

## Time and tokens

15:15 to 16:27 IST, 72 minutes: flows frozen at 15:33, first journeys at 15:49, final runs at 16:23. No price was recorded, so no cost is claimed.

| Who | Output tokens | Cache written | Cache read |
|---|---|---|---|
| Four authors (Sonnet 5.6) | 325,262 | 1,650,399 | 32,872,048 |
| Tool builder (Sonnet 5.6) | 138,772 | 270,218 | 1,176,409 |
| Two reviewers (Sonnet 5.6) | 84,103 | 525,515 | 11,197,655 |
| Lead (Opus 5.6), before this report | 92,706 | 334,234 | 43,422,679 |

## Linking journeys to Workorders

[links.json](links.json) holds each journey's requirements, issues and Workorders. No real Workorder names them yet, so this was shown with [made-up ones](evidence/workorder-example):

- One of two Workorders landed: 3 journeys wait, `UJ-CLI-004` among them.
- Both landed, same build: `UJ-CLI-004` is reused and 180 are to run.
- New build: all 181 are to run again.

**Limit:** any new build reruns everything. Rerunning only affected journeys needs proof of which parts of the product each one uses. That is not built.

## Proposal for all products

1. Put `flowkit` in RightKit beside the Go QA module. Each product keeps its flows, bindings and sample files.
2. Refuse a flow at authoring time if a press has no key, an outcome was already true before the step, or no step could make the outcome fail. This targets most of the 35 outcomes that cannot fail.
3. Require a pass on the real program **and** a fail on both stand-ins before calling a journey verified.
4. Resolve stale documents before the freeze. One wrong line affected 54 journeys.
5. Give RightKit shared sample files, a tester identity for `open`, and a switch for the first-run terms.
6. Keep old tests for speed, memory and past bugs, and add their 12 missing behaviours to the design.

For the same result every time, pin the design input, flows, bindings, generator, runner and program by SHA-256, as here. Writing the flows is still a model's
judgement; only what follows is repeatable.

**Gate:** it picked the private app by the order of `--workspace` names. Naming `viewright-cli` before `viewright-dev` was refused; the reverse was accepted.
This belongs with the Gate owner. It has not been reported yet.

## Mistakes in this run

- The first manifest was refused: names with underscores, and journeys for one system in shared files.
- Terminal journeys shared one manifest entry, so a held one cancelled the runnable one's pass. Each now has its own.
- My guard against running `open` misread a space and stopped four runs. Nothing ran.
- Reviewer 2 read generated files at `c5a40b85`; later commits moved some of them. The flows and bindings did not change.

## Repeat it

From the repository root, after a Gate build of `viewright-dev`, `viewright-cli`, `qa-go` and `qa-flowkit`, in that order:

1. [make.sh](scripts/make.sh): flows to journeys, page and manifest.
2. [run-flows.sh](scripts/run-flows.sh): one run; use it four times.
3. [evidence.sh](scripts/evidence.sh): controls, levels and the Workorder example.

The scripts use this machine's `D:/` folders. To read the flows, open [flows.html](flows.html).
