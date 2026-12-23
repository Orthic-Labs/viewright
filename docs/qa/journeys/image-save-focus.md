# Image viewer: keyboard focus, brightness save, reopen and dirty close

Covers: #356, #228, #172, #246 (image part) · Platforms: Mac, Windows
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.

Sample files:
- `docs/qa/fixtures/image-save-focus/docs/pic.png` (460 bytes, SHA-256 `a377686c2758b6168f62eff019e8675afc214161a7f766db43945cefc9bf65ba`): a 16 × 8 pixel 8-bit RGB PNG, no interlace. The pixel at column x, row y is RGB (x × 16, y × 32, 160): red rises left to right, green rises top to bottom, blue is 160.

## Common steps

Start every journey with a new copy of `pic.png` in a new scratch folder `docs`, so its path ends `/docs/pic.png`. Record its SHA-256. Open it with `right-ctl viewright open <path>`. If the terms are shown: click `.rk-legal-gate input[type="radio"][value="individual"]`, then `.rk-legal-gate input[type="checkbox"]`, then `.rk-legal-gate__agree` once it is enabled. `[data-vr-content-plane]` shows and `.rk-legal-gate` is gone.

- The tab is selected within 90 seconds: `[data-vr-tab-path][aria-selected="true"]`, whose `data-vr-tab-path` ends `/docs/pic.png` (read `\` as `/`).
- The image is shown within 60 seconds: `[data-vr-pane-state="active"] img.rk-iv-img`, seen in a screenshot.
- Do not click on the picture.
- Press Edit (`[data-vr-edit-toggle]`). The editing tools are only there while editing.
- Click an empty part of the page so no control in the viewer has focus. Press `tab` until focus is inside the viewer (`dom` `[data-vr-image-host] :focus` finds it). This takes at most 120 presses.

**The viewer's Tab stops** are the enabled, visible controls found by `[data-vr-image-host] :is(button, select, input, textarea, [tabindex])` with a `tabindex` not below 0, in page order. An open tool panel comes before the row of buttons. There is at least one.

**Reach** a control means: press `tab` or `shift+tab` until it has the focus, within (number of Tab stops + 8) presses.

**Walk the controls** means: reach each Tab stop in order. On each one, within 3 seconds, `dom` `{"selector": "[data-vr-image-host] :focus-visible", "styles": ["box-shadow"]}` finds it, and its `box-shadow` contains `36, 111, 96` (the copper `#246f60`) and `2px`.

## 1. Every image viewer control is reached by Tab and shows the focus ring

| Step | Do | Expected |
|---|---|---|
| 1 | Do the common steps. | Focus is inside the viewer. |
| 2 | Walk the controls. | Every stop shows the copper ring. The stops include all of: `Fit to window`, `Actual size`, `Crop`, `Adjust`, `Add text`, `Export size`, `Reset edits and view`, `Zoom out`, `Zoom percent`, `Zoom in`, `Rotate left`, `Rotate right`, `Flip horizontal`, `Flip vertical` (each is the control's `aria-label`), and the image stage (`.rk-iv-stage`, `[data-rk-image-stage]`). |
| 3 | `dom` `[data-vr-image-host] button[aria-label="Undo last edit"]` and `[data-vr-image-host] button[aria-label="Redo edit"]`. | Both exist and both are disabled. |
| 4 | Reach `Adjust` by `tab` or `shift+tab` and press `enter`. | Within 10 seconds `button[aria-label="Adjust"]` has `aria-pressed="true"`. |
| 5 | Walk the controls again. | Every stop shows the copper ring. The stops include the sliders labelled `Brightness` and `Contrast` (`label.rk-iv-slider`, its `.rk-iv-slider-label` and `input[type="range"]`). |

## 2. The crop, text and export size panels show the focus ring on every enabled control

| Step | Do | Expected |
|---|---|---|
| 1 | Do the common steps. | Focus is inside the viewer. |
| 2 | Reach `Crop` (`button[aria-label="Crop"]`, the last match on the page) by keyboard and press `enter`. | Within 10 seconds it has `aria-pressed="true"`. |
| 3 | Walk the controls. | Every stop shows the copper ring. The stops include `Apply crop`, `Cancel crop` and `Clear crop` (`aria-label`). |
| 4 | Reach `Add text` (`button[aria-label="Add text"]`, the last match) and press `enter`. | Within 10 seconds it has `aria-pressed="true"`. |
| 5 | Walk the controls. | Every stop shows the copper ring. |
| 6 | Reach `Export size` (`button[aria-label="Export size"]`, the last match) and press `enter`. | Within 10 seconds it has `aria-pressed="true"`. |
| 7 | Walk the controls. | Every stop shows the copper ring. |

## 3. A brightness drag saves in place, only brightness changes, and reopening shows the saved file

| Step | Do | Expected |
|---|---|---|
| 1 | Do the common steps. | Focus is inside the viewer. |
| 2 | Reach `Adjust` by keyboard and press `enter`. | Within 10 seconds `button[aria-label="Adjust"]` has `aria-pressed="true"`. The slider labelled `Brightness` is on screen within 20 seconds. |
| 3 | `dom` the `box` of the `Brightness` slider's `input[type="range"]`. `drag` from 50% to 90% of its width, at half its height. | Within 10 seconds its `.rk-iv-slider-value` reads a number above 100. |
| 4 | `dom` the tab and the Undo button. | Within 30 seconds `[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]` is present and the title bar shows `.vr-save`. Within 10 seconds `[data-vr-image-host] button[aria-label="Undo last edit"]` is enabled. |
| 5 | Walk the controls. | Every stop shows the copper ring. `Undo last edit` is among the stops. |
| 6 | Press `cmd+s` (`ctrl+s` on Windows). Read `pic.png` from disk. | Within 60 seconds its bytes differ from the sample and its first 8 bytes are `89 50 4E 47 0D 0A 1A 0A`. |
| 7 | `dom` the tab and title bar. Record the file's SHA-256. | Within 30 seconds of the file changing, the dirty indicator is gone. `[data-vr-doc-status-bar]` shows `Saved`. |
| 8 | Run the pixel check below on the saved file. | It prints `pass`. |
| 9 | Blocked until a session can restart the app: quit ViewRight, start it again in the same data and open the same `pic.png`. | The tab is selected within 90 seconds and the image is shown within 60 seconds. |
| 10 | Blocked until a session can restart the app: click `button[aria-label="Actual size"]` and `dom` the image's `box`. | The image is 16 × 8: the saved size. |
| 11 | Blocked until a session can restart the app: `dom` the tab. | No dirty indicator. The reopened image is clean. |
| 12 | Blocked until a session can restart the app: take the file's SHA-256 again. | It equals step 7. Reopening did not change the file. |

Pixel check, run as `python3 - <path to pic.png>`:

```python
import struct, sys, zlib
d = open(sys.argv[1], 'rb').read()
assert d[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG'
i, idat = 8, b''
while i < len(d):
    n = struct.unpack('>I', d[i:i + 4])[0]
    t, b = d[i + 4:i + 8], d[i + 8:i + 8 + n]
    if t == b'IHDR':
        w, h, depth, colour, _, _, lace = struct.unpack('>IIBBBBB', b)
    if t == b'IDAT':
        idat += b
    i += n + 12
assert (w, h) == (16, 8), ('size', w, h)
assert depth == 8 and colour in (2, 6) and lace == 0, ('format', depth, colour, lace)
bpp = 3 if colour == 2 else 4
raw, s, prev, rows = zlib.decompress(idat), w * bpp, bytes(w * bpp), []
for y in range(h):
    f, line = raw[y * (s + 1)], bytearray(raw[y * (s + 1) + 1:(y + 1) * (s + 1)])
    for k in range(s):
        a = line[k - bpp] if k >= bpp else 0
        u, c = prev[k], prev[k - bpp] if k >= bpp else 0
        p = a + u - c
        paeth = min((a, u, c), key=lambda v: abs(p - v))
        line[k] = (line[k] + (0, a, u, (a + u) // 2, paeth)[f]) % 256
    prev = line
    rows.append(line)
brighter = False
for y in range(h):
    for x in range(w):
        px = rows[y][x * bpp:(x + 1) * bpp]
        assert bpp == 3 or px[3] == 255, ('alpha', x, y)
        for c, orig in enumerate((x * 16, y * 32, 160)):
            assert px[c] >= orig - 1, ('darkened', x, y, c, px[c], orig)
            brighter = brighter or px[c] >= orig + 8
        assert x == 0 or px[0] + 1 >= rows[y][(x - 1) * bpp], ('red reversed', x, y)
assert brighter, 'nothing is brighter'
print('pass')
```

It checks: still 16 × 8; every pixel opaque; no channel more than 1 below the original; at least one channel 8 or more above it; red never falls by more than 1 from left to right.

## 4. An edited image asks "Save changes?" on close: Cancel keeps the edit, Don't save leaves the file unchanged

| Step | Do | Expected |
|---|---|---|
| 1 | Do the common steps. Reach `Adjust` by keyboard, press `enter`, and drag `Brightness` as in journey 3, step 3. | Within 10 seconds `Adjust` has `aria-pressed="true"`. The slider is on screen within 20 seconds and reads above 100 within 10 seconds of the drag. Within 30 seconds the dirty indicator is on the selected tab. Within 10 seconds `Undo last edit` is enabled. |
| 2 | Press `cmd+w` (`ctrl+w` on Windows). | Within 20 seconds `[role="alertdialog"][aria-label="Save changes?"]` is present. |
| 3 | Click the dialog's `Cancel` button. | Within 20 seconds the dialog is gone. Within 10 seconds the `pic.png` tab is selected, and within 10 seconds it has the dirty indicator. |
| 4 | Press `cmd+w` (`ctrl+w`) again. | Within 20 seconds the `Save changes?` dialog is back. |
| 5 | Click the dialog's `Don't save` button. | Within 30 seconds no `[data-vr-tab-path]` ends `/docs/pic.png`. |
| 6 | Take the file's SHA-256. | It equals the sample's: the file is byte for byte unchanged. |

Save As and `Edit image externally…` open a native dialog or another application and are not part of these journeys.

## Also check by eye

- The `Save changes?` dialog says the image has unsaved changes. Its buttons are `Cancel`, `Don't save` and `Save`.
- After the brightness save the picture looks like the original, only brighter: the gradient still runs left to right and nothing is flipped or cropped.
