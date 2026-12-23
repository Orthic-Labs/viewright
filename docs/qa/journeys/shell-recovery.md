# The page refuses eval and remote scripts under its content security policy
Covers: #65 · Platforms: both
App state: run `viewright-dev` in a `right-ctl qa` session, which sets the app's data aside and puts it back. `../README.md` says how, and holds the shared steps and time limits. Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/shell-recovery/docs/a.md` (`# Policy`, a blank line, `body`, a newline; 15 bytes, SHA-256 `82b535a7ff484b385a1d975b20de926e3a8966c9c351a2acfc329317f3299428`).

Setup: if the terms are shown (`.rk-legal-gate`): click `.rk-legal-gate input[type="radio"][value="individual"]` and `.rk-legal-gate input[type="checkbox"]` until each is checked (up to three clicks each), wait up to 10 seconds for `.rk-legal-gate__agree:enabled`, click it, and wait up to 30 seconds until `[data-vr-content-plane]` is present and `.rk-legal-gate` is absent. Set the window to 1440 × 900 points (`set_viewport`). When a step says a path "ends" with something, read the attribute with `dom` and read every `\` as `/`.

## 1. The main page refuses eval and a remote script

| Step | Do | Expected |
|---|---|---|
| 1 | Copy `docs/a.md` into a scratch `docs/` folder and open it. | Within 90 seconds the selected tab (`[data-vr-tab-path][aria-selected="true"]`) has a path ending `/docs/a.md`. |

This step only shows that the page came up. The two policy checks below need script run inside the page, so this journey cannot pass them: record them as not run.

## Not observable from outside

- `eval` (called indirectly) and `new Function` must both throw in the main page.
- A script element added to the page with source `https://127.0.0.1:9/viewright-csp-probe.js` must, within 15 seconds, raise a `securitypolicyviolation` for a `script-src` directive and must never load.
