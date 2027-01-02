# Brief for the flow binding step (still blind to the old journeys)

The flows are frozen. Do not change `work/flows`. The rules of `FLOW-AUTHOR.md` still hold. Added to what you may read:
`D:/scratch/vr-blind2/interface` & `D:/scratch/vr-blind2/work/flowkit/BINDINGS.md` & `.../runtime/window.go.txt`.

The interface pack holds the app's own UI source (`app-ui`), the shared UI packages it shows (`ui-packages`), the command-line
program (`app-cli`), RightKit's QA library (`rightctl`: what a tester may do & read through the approved runner) & how this app opens a
session (`app-session`; some selectors there come from older QA: do not use one unless you found the same control in the UI
source yourself).

Write `D:/scratch/vr-blind2/work/bindings/<AREA>.json` for each of your areas, in the form of `BINDINGS.md`:

- One entry for each `role|name|in` target of your flows. Find the real control in the UI source & give a selector from what it really
  renders: an `aria-label`, a role, a `data-` attribute, a stable class. Prefer what a person or screen reader gets. Never a generated class.
- A flow is the approved UX. If the UI has no such control, or calls it something else, bind the nearest real control only when it clearly is the same one.
  Otherwise write a `hold` that says "not found in the UI: ..." with what you looked for. That is a finding, not a failure.
- If the approved runner cannot do an action or read an outcome, write a `hold` with the exact missing thing, starting with `runner: `. Examples to
  judge for yourself from `rightctl`: system dialogs, native menus, drag from another program, printing, the system clipboard, the window's size or place,
  a second display, network replies, a killed process. Never use an internal app command in place of a person's action.
- A sample file that has to be made: `hold`, starting with `sample: `.
- `window_hold` is the same text in each window area: `window: the owner has put window runs on hold until RightKit's tester stops reading the signed-in user's own files (bogusyogi/rightkit#4058)`.
  It stands besides your own holds; still bind everything.
- No expected value may be in a binding.

CLI area: it has no window. Leave `window_hold` out & bind only what needs a hold.

Write JSON with the Write tool if Python is refused. Answer in under 200 words: targets bound & held per area, holds by kind (not found in the UI, runner,
sample), the five most important UX differences between the flows & the real UI, & what a lead must check.
