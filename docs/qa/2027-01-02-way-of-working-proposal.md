# Proposal: how agents test an app

2 January 2027. For Adrian's decision. Nothing here is built yet, apart from the parts marked "exists".

## What is wrong today

The tools work. What an agent must do with them is not written down in one place, and nobody has to look at the screen.

| What I found in ViewRight | Evidence |
|---|---|
| A full run checks behaviour and almost never the look. | The Dell run of 79 journeys on 2 January kept **2 pictures**. One of those was of a failure. |
| No step asks anyone to judge a picture. | The run's `result.json` has no field for it. Your own ruling says screenshots "need to be judged with intelligence either human or machine". |
| You found the visual faults, not the tests. | Cut-off labels, sideways file types, double lines in the toolbar, the square corner inside a curve, and the address bar on the right. No run reported one of them. |
| The user's path and the test can drift apart. | 35 written pages in `docs/qa/journeys` and 84 Go journeys. Nothing checks that a test still follows its page. |
| The instructions contradict each other. | `docs/qa/README.md` says to quit ViewRight and that your data is set aside. `docs/TESTING.md` says ViewRight can stay open and a run has its own empty profile. The second is true. |
| The rules are in at least five places. | RightKit's test standard, journey procedure and QA design; Legion's QA manual; each app's own testing page. |

## The proposal in one line

**One journey is one user task, written once as steps. Go runs the steps and takes a picture at each one. An agent must judge every picture that changed before the run can pass.**

## 1. Three kinds of test, all in Go

| Kind | Question | How it runs | Use it for |
|---|---|---|---|
| Rule | Is the decision right? | Go asks the built app's private entry, with no window. Seconds. | Paths, saves, parsing, limits, settings |
| Journey | Can a person do the task? | Go drives the hidden app through `right-ctl`, like a tester | Anything a user does, across windows, files and restarts |
| Look | Does it look right? | Pictures from the journey, judged by an agent | Every screen a journey passes through |

Choose the lowest kind that can show the fault. A fault a user *saw* always needs the Look kind too.

## 2. A journey is written as steps

The step list lives in the Go test, so there is one copy. The readable page is printed from it, never written by hand.

```go
j := vr.Journey(t, "Edit a web page's text", "A person fixes a typo and saves")
j.Step("Open page.html", "The page shows. The address bar is centred.", func() { … })
j.Step("Double-click the heading", "The heading can be typed in. The tools are on one row.", func() { … })
j.Step("Type, then save", "The dot on the tab goes away. The file holds the new text.", func() { … })
```

Each step has what the person does, what they should see, and the check. `Step` takes the picture itself, so an agent cannot forget it.

**Every journey covers:** the normal path, one thing going wrong, and coming back (close, reopen, check the result).

## 3. Pictures

- **Where:** after each step, in the sizes and looks the app declares. For ViewRight I suggest 1440×900 light for every step, then dark, narrow (1000 wide) and wide (1920) for each journey's last screen.
- **Compared first by machine** with the last approved picture of the same step, system, size and look. Unchanged pictures need no judging, which keeps a run cheap.
- **Judged by an agent** when new or changed. It answers a fixed list per picture:
  1. Is everything the step promises visible?
  2. Is any text cut off, overlapping or sideways?
  3. Are edges, rows and icons aligned, with equal gaps?
  4. Are there double lines, clashing corners or wrong colours?
  5. Would the user know what to do next?
- **The judge is not the author.** A second agent, which did not write the change, looks at the pictures and the expected text only.
- **You approve new looks.** An agent can reject a picture. Only you can approve an intended change to how the app looks.

## 4. What an agent does, in order

1. **Before coding:** find the journey for the task. If there is none, write its steps first.
2. **While coding:** run only the affected rules and journeys.
3. **When done:** build both machines from one commit, then run everything on both.
4. **Judge:** open the contact sheet of changed pictures and record a verdict for each.
5. **Verify:** the runner checks the receipt. **No verdict on a changed picture means no pass.**
6. **Report:** the form in section 6.

A fault you report follows the same order: make a journey or rule fail on it first, then fix it.

## 5. Where each part belongs

| Part | Owner | State |
|---|---|---|
| Hidden app, clicks, keys, pictures | RightKit `rightkit-qa-host` and `right-ctl` | exists |
| Runs, receipts, clean-up, "your data is untouched" | RightKit `qa-journeys` | exists |
| `Step`, automatic pictures, comparison, contact sheet, the verdict file and its check | RightKit `qa/go`, shared by every app | **to build** |
| The steps themselves, sizes and looks | Each app | to convert |
| The written procedure | One page in RightKit. Legion's QA skill and each app's page only link to it | **to write**, and delete the rest |

The comparison and the verdict belong in the shared runner, not in the private app. The app must never grade itself, as you ruled.

## 6. The report you get

One page per run, for both machines side by side:

- the commit, and the version installed on each machine;
- passed, failed, blocked and not run, with a reason for anything that is not a pass;
- the pictures that changed, before and after;
- what was not checked at all.

No run is called done while anything in it is unjudged.

## 7. Order of work

1. Shared: `Step`, automatic pictures and the verdict check.
2. ViewRight as the trial: convert five journeys (open and edit a web page, Markdown, PDF, tabs, settings). Put back three faults you found earlier and prove the run catches them.
3. Convert ViewRight's other journeys and remove its hand-written pages.
4. Replace the scattered instructions with the one page, then move the other apps over.

Time: unmeasured. Step 1 sets it, because everything else waits for it.

## Decisions for you

1. Adopt this as the way of working? **I recommend yes**, with ViewRight as the trial.
2. Should an unjudged picture fail the run? **I recommend yes.** Without it, this becomes advice again.
