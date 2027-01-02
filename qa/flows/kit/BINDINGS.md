# Bindings

One file per area, `<AREA>.json`, written by someone who sees the interface. A binding says how to
find a thing, or why a step cannot run. It never holds an expected value: unknown keys are refused,
and so are keys that match nothing in the flows, a key given twice (case ignored) and `null`.

```json
{
  "targets": {
    "button|Save|toolbar": {"selector": "button[data-action=save]", "text": "exact", "nth": 1},
    "text|Word count|": {"hold": "drawn on a canvas, not readable"}
  },
  "actions": {"print": {"hold": "opens the system print dialog"}},
  "outcomes": {"save/0": {"hold": "not observable"}},
  "journeys": {"UJ-MD-004": {"hold": "needs a second machine"}},
  "window_hold": ""
}
```

- Target key: `<role>|<name>|<in>` exactly as in the flow; without `in` it ends in `|`.
- A target has either a `selector` with `text`, or only a `hold`. Without an entry it is held: "no binding".
- `text`: `exact` or `contains` keeps the elements whose label (accessible name) is, or holds, the
  target's name; `none` keeps all. A target with `label_known: false` must use `none`.
- `nth` counts the kept elements from 1. Without it: the first visible one; `count is` counts all visible ones.
- Outcome key `<action id>/<index>`: the action's own outcomes, from 0.
- Outcome key `<journey id>/<index>`: the journey's step outcomes, from 0, counted across its steps in order.
- `window_hold`, while set, holds every window journey of the area; the app is not started.

Take care with `not shown`: a selector that matches nothing makes it true. Use a selector that you
have seen match when the thing is there.

## Elements inside a frame

Add `"frame": "css"` beside `selector`: the selector of the frame in the page (such as an HTML or MDX preview). `selector`, `text` & `nth` are then
read inside that frame. The runner can read, click & type there. It reports no keyboard focus inside a frame, so `focused` stays a hold.
