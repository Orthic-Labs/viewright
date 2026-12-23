# Image viewer: show, zoom and rotate

Covers: none · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.

Sample files:
- `docs/qa/fixtures/image-viewer/docs/pic.png` (460 bytes, SHA-256 `a377686c2758b6168f62eff019e8675afc214161a7f766db43945cefc9bf65ba`): a 16 × 8 pixel 8-bit RGB PNG, no interlace. The pixel at column x, row y is RGB (x × 16, y × 32, 160), so red rises left to right, green rises top to bottom, and blue is 160. It is wider than tall.

Each journey starts fresh with a copy of `pic.png` in a scratch folder `docs`.

Image: `[data-vr-pane-state="active"] img.rk-iv-img`. Stage: `[data-vr-pane-state="active"] [data-rk-image-stage]`. "The image's size" below is the width and height of the image's `box` from `dom`. Wait up to 20 seconds for each size to be reached.

## Common steps

1. Open the copy with `right-ctl viewright open <path>`. If the terms are shown: click `.rk-legal-gate input[type="radio"][value="individual"]`, then `.rk-legal-gate input[type="checkbox"]`, then `.rk-legal-gate__agree` once it is enabled. `[data-vr-content-plane]` shows and `.rk-legal-gate` is gone.
2. Within 90 seconds the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a `data-vr-tab-path` ending `/docs/pic.png` (read `\` as `/`).
3. Within 60 seconds the image is shown, not blank or broken.
4. Click the stage once.

## 1. The viewer shows the PNG at its real size inside the stage

| Step | Do | Expected |
|---|---|---|
| 1 | Do the common steps. Take a screenshot. | A landscape gradient: red rising to the right, green rising downward. |
| 2 | `dom` the `box` of the image and of the stage. | The image's width and height are above 0. Its left, right, top and bottom are inside the stage's, within 1 pixel. |
| 3 | `wait` for `[role="alert"]` to be `absent`. | There are none. |
| 4 | Click `button[aria-label="Actual size"]` and `dom` the image. | The image's size is 16 wide by 8 high: the file's own size. |

## 2. Zoom controls change the painted size; Fit never upscales

| Step | Do | Expected |
|---|---|---|
| 1 | Do the common steps. Click `button[aria-label="Actual size"]` (label `100%`). | `select[aria-label="Zoom percent"]` has the value `100` within 20 seconds. The image's width is 16, within 1 pixel. Note it. |
| 2 | Click `button[aria-label="Zoom in"]` (label `+`) once. | The width is more than 1 pixel larger than in step 1. Note it. |
| 3 | Click `Zoom in` once again. | The width is more than 1 pixel larger than in step 2. The select's value is no longer `100`. Note the width. |
| 4 | Click `button[aria-label="Fit to window"]` (label `Fit`). | The width is more than 1 pixel smaller than in step 3. The width is at most 16.5 and the height at most 8.5. The button has `aria-pressed="true"`. Note the width. |
| 5 | Click `button[aria-label="Zoom out"]` (label `-`). | The width is more than 1 pixel smaller than in step 4. |

## 3. Rotate controls turn the image; rotating back returns it

Read the angle from the `style` attribute of `[data-vr-pane-state="active"] .rk-iv-canvas-box`: the number in `rotate(…deg)`. Click each rotate button exactly once per step.

| Step | Do | Expected |
|---|---|---|
| 1 | Do the common steps. Click `button[aria-label="Actual size"]`. | The image is 16 wide by 8 high, each within 1 pixel. |
| 2 | Press Edit (`[data-vr-edit-toggle]`): the rotate buttons are editing tools. Click `button[aria-label="Rotate right"]` (label `↻`). | The image is 8 wide by 16 high, within 1 pixel. The angle is exactly `90`. |
| 3 | Click `Rotate right` again. | The width is 16, within 1 pixel. The angle is exactly `180`. |
| 4 | Click `button[aria-label="Rotate left"]` (label `↺`). | The width is 8, within 1 pixel. The angle is exactly `90`. |
| 5 | Click `Rotate left` again. | The image is 16 wide by 8 high, each within 1 pixel. The angle is exactly `0`. |

Do not use `Reset edits and view` here: with edits present it asks in a native dialog.

## Also check by eye

- After `Rotate right` the picture is portrait. After the second it is landscape and upside down. After `Rotate left` twice it is as it was at the start.
- No part of the fitted picture is cut off by the viewer.

## Not observable from outside

- The image's natural width and height (16 and 8) cannot be read as such; only the size painted at `100%` shows them.
