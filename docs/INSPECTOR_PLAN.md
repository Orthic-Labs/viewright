# ViewRight — Integrated CDP Overlay Inspector (Plan)

Status: **DECLINED / parked (2026-06-05)** — decision record, NOT a live plan.
Two independent `/review` rounds both returned **NEEDS-REVISION (4/4)** on the same fundamental ground:
**F12 (shipped `4b6b0ef`) already provides localhost inspect/live-edit**, so P2.1/P2.2 are integration
polish, not capability, and the only durable ROI (P2.3 convergence) rebuilds a working disk path. Net
decision: **stop at F12; do not build the integrated overlay inspector now.** Revisit ONLY if (a) the
two-track inspect (JS-injection disk + devtools) becomes a maintenance burden worth converging, or (b)
there's concrete demand for inspect *inside* ViewRight's chrome rather than the F12 window. The §0–§7
analysis below is retained as the rationale.
Date: 2026-06-05 · Author: Claude (Opus) · Target: `D:\Claude\viewright`

## 1. Context — what already exists (so we build the *delta*, not a duplicate)

- **Disk HTML already has an integrated inspector.** ViewRight owns the disk preview (it builds the
  iframe `srcDoc` from the file bytes), so a JS-injection bridge (`htmlBridgeScript.ts`) already does
  hover-highlight + click-to-inspect, and `sourceMap.ts` (`parseAndMapSource`/`findSourceRange`) maps
  the picked element to its **exact source range**, revealed via `HtmlDocument.revealSourceRange` →
  edit → save. This loop works today.
- **F12 opens the real Chromium devtools** (shipped `4b6b0ef`) for the whole webview — so **localhost
  inspect + live-edit is ALREADY available** via the standard inspector, for both previews.
- **The gap that's left:** localhost has no *ViewRight-integrated* inspect (only the separate F12
  panel), because the localhost preview is a **cross-origin iframe** — JS injection can't reach it, so
  the existing in-app inspector can't be extended to it without a different mechanism (CDP).

## 2. Goal & the honest delta

Build an **in-app inspect mode** that works on the localhost (cross-origin) preview the same way the
disk inspector works on disk HTML: click "inspect" → hover/click an element → ViewRight highlights it
and shows it in ViewRight's own UI (element, box model, computed styles; live-edit a style with no
save, since there is no local source file).

**Delta over what we already shipped:**
| Capability | Disk HTML today | Localhost today | This plan adds |
|---|---|---|---|
| Inspect/live-edit | ✅ integrated (JS) | ✅ F12 only | integrated in-app for localhost |
| Click element → source → save | ✅ (JS + sourceMap) | n/a (no source) | (optional P2.3: converge disk onto CDP) |

**Cost/benefit to weigh (reviewers, please challenge):** F12 already gives full localhost
inspect/live-edit. So this plan's localhost win is **integration/UX polish, not new capability**, and
it carries real cost (WebView2 COM/CDP interop, Windows-only, runtime-only verification). The
strongest justification is **convergence** (P2.3): one CDP inspector replacing the JS-injection disk
path too, killing the two-track divergence — but that rebuilds a *working* disk loop for no disk-user
gain. **Open question for review: is P2.1+P2.2 (integrated localhost inspect) worth it given F12, or
should we stop at F12 and only pursue convergence if/when the JS-injection inspect becomes a burden?**

## 3. Architecture

### 3.1 CDP access (Windows / WebView2)
- Tauri `webview.with_webview(|wv| { ... })` → on Windows, `wv.controller()` (`ICoreWebView2Controller`,
  via the `webview2-com` crate, which Tauri already depends on) → `get_CoreWebView2()` →
  `ICoreWebView2`.
- Drive CDP with `ICoreWebView2::CallDevToolsProtocolMethodAsync(method, paramsJson, handler)` and
  subscribe to events via `GetDevToolsProtocolEventReceiver(event)` + `add_DevToolsProtocolEventReceived`.
- CDP domains/methods: `DOM.enable`, `CSS.enable`, `Overlay.enable`, **`Overlay.setInspectMode`**
  (`mode: "searchForNode"` + a `highlightConfig`) — this makes the engine do the hover-highlight +
  click-pick natively and fire **`Overlay.inspectNodeRequested`**; then `DOM.pushNodesByBackendIdsToFrontend`
  / `DOM.describeNode` + `CSS.getComputedStyleForNode` to read the picked node.
- **`webview2-com`/`with_webview` is unsafe COM + can change in Tauri minor versions** → pin Tauri to a
  minor (`=2.x`) and isolate all COM in one Rust module.

### 3.2 The frame-scoping problem (the real complication)
`Overlay.setInspectMode` targets the whole webview, so a naive enable lets the user pick ViewRight's
own chrome, not just the preview. We must scope inspection to the **preview iframe's frame**:
- Get the iframe's frame via `Page.getFrameTree`; filter `inspectNodeRequested` to nodes whose frame is
  the preview frame (drop picks on the app shell), or constrain the highlight to that frame.
- For localhost the preview is a separate frame/origin — CDP (engine-level) still sees it; the filter is
  on frame identity, which we can resolve once per preview mount.

### 3.3 Frontend
- Add an **inspect toggle** to the shared `PreviewChrome`/`HtmlNavChrome` (a new control in the already-
  shared chrome — `ChromeButton`). Toggling calls `invoke("inspector_start"/"inspector_stop")`.
- Rust emits an `inspector:node` event (element summary + computed styles) → a small **Inspector panel**
  (new component) renders it; style edits call `invoke("inspector_set_style", ...)` → `CSS.setStyleText`.
- **Disk reuse (P2.3):** on pick, if the doc is disk HTML, translate the CDP node (tag/attrs/text) to a
  source range via the existing `sourceMap` index and call `revealSourceRange` — same UX as today,
  different engine.

### 3.4 Cross-platform seam
- Define a Rust `Inspector` trait; Windows impl = WebView2 CDP. **macOS (WKWebView) / Linux (WebKitGTK)
  have no equivalent CallDevToolsProtocol path** → those platforms keep **F12 / open-in-browser** as the
  inspect story; the inspect toggle is hidden (or routes to `open_devtools`) off-Windows.

## 4. Phasing (each gated by a real runtime smoke on Windows)

- **P2.0 — Spike (de-risk, ~half a day):** prove `with_webview` → `CallDevToolsProtocolMethodAsync`
  works at all in this Tauri version: call `DOM.getDocument`, log the result. **Confirm WebView2
  supports the `Overlay` domain** (the biggest unknown — if not, fall back to manual highlight via
  `DOM.getBoxModel` + a CSS overlay we draw). **Go/no-go gate.**
- **P2.1 — Rust CDP plumbing:** `inspector` module (attach, enable, `setInspectMode`, frame-scoped
  `inspectNodeRequested` → emit node). Smoke: hover the localhost preview, see highlight + pick logs.
- **P2.2 — Frontend integrated inspect (localhost):** inspect toggle + Inspector panel (element + box
  model + computed styles + live style edit). Smoke: pick + edit a style live on a localhost app.
- **P2.3 — (optional) Disk convergence:** CDP node → source range via `sourceMap`; if it matches the
  current JS path's quality, retire the JS-injection inspect. Else keep both, documented.

## 4a. Decision gate + success criteria (added after /review round 1)

This feature does **not** auto-proceed past the spike. Hard gate after **P2.0**:

- **GO to P2.1 only if ALL hold:** (a) `CallDevToolsProtocolMethodAsync` works in our Tauri/WebView2
  version; (b) the `Overlay` domain is supported **or** the `DOM.getBoxModel`+CSS-overlay fallback is
  clean; (c) frame-scoping to the preview iframe is demonstrably reliable; (d) there is concrete demand
  beyond "nicer than F12" (Adrian confirms the integrated edit-loop / convergence is wanted).
- **Otherwise STOP at F12** — it already delivers localhost inspect/live-edit. Shipping nothing here is
  an acceptable, expected outcome; F12 (`4b6b0ef`) is the baseline this must beat.
- **Success metric for P2.1/P2.2:** a localhost element can be picked in-app, its box model + computed
  styles shown, and one style edited live — in ≤2 dogfood iterations. If it needs more, that's a signal
  the integration cost outweighs the F12 baseline; reassess.
- **Success metric for P2.3 (the real prize):** CDP-driven disk inspect reaches parity with the current
  JS-injection source-jump (same element→range accuracy on the test fixtures) — only then retire the JS
  path. If parity isn't reached, keep both, no regression.

## 4b. Rollback

Every increment is isolated and reversible with no data/schema migration:
- Rust: one `#[cfg(windows)] mod inspector` + 2-3 commands; rollback = delete the module + handler
  entries. No persistence touched.
- Frontend: an inspect toggle + one panel component behind a capability flag; rollback = remove the
  toggle (F12 remains). No stored state.
- P2.3 only retires the JS-injection path **after** parity is proven; until then both coexist, so a
  bad CDP path reverts by hiding the toggle.

## 4c. Testability (addresses "no automated harness")

- The COM/CDP boundary itself is dogfood-tested (runtime-only) — unavoidable.
- BUT the **valuable logic is extracted as pure, unit-testable functions**: (a) CDP-node descriptor →
  `sourceMap` range (the disk-jump correctness, vitest); (b) frame-id filtering predicate (given a frame
  tree + node, is it inside the preview frame? — vitest); (c) CDP param/response (de)serialization. So
  the only untested surface is the thin COM transport, validated by the P2.0 spike.
- Existing `cargo test` / `vitest` / `tsc` / `build` gates stay green at every increment.

## 5. Risks (ranked)
1. **WebView2 CDP Overlay-domain support is unverified.** Mitigation: P2.0 spike with a manual-highlight
   fallback path designed in.
2. **Verification is runtime-only and Windows-only.** I (the agent) cannot launch/drive the app in this
   environment, so every increment needs an Adrian dogfood pass; budget several iterations.
3. **Unsafe COM interop churn** (`webview2-com` can move in Tauri minors) — pin Tauri, isolate in one
   module, guard with `#[cfg(windows)]`.
4. **Frame scoping** complexity (don't let inspect pick the app's own chrome).
5. **ROI** — see §2: F12 may already cover the localhost need; convergence is the real prize but rebuilds
   a working path.

## 6. Verification plan
- P2.0/P2.1/P2.2/P2.3 each ship behind a manual Windows dogfood checklist (highlight shows, pick fires,
  panel populates, style edit applies, disk source-jump lands). No "done" claim without an Adrian-run
  smoke. Existing `cargo test`/`vitest`/`tsc`/`build` gates stay green at each step.

## 7. Recommendation (revised after /review round 1)

**Build only the P2.0 spike now; gate everything else on it (§4a).** The spike is cheap (~half a day,
one Rust module, no UI) and *decisive*: it answers the three unknowns the jury flagged (does CDP work
here, is Overlay supported, can we frame-scope) before any real investment.

- If the spike is clean **and** Adrian confirms demand → P2.1/P2.2 (integrated localhost inspect), then
  P2.3 (the durable win: converge disk onto CDP, retire JS-injection once parity is proven).
- If the spike is ugly, Overlay is unsupported with an awkward fallback, or demand is "just nicer than
  F12" → **stop at F12.** That is the honest expected outcome for the localhost-inspect *capability*,
  which F12 already covers. The only thing that justifies the full build is the **convergence/edit-loop**
  value (one inspector, integrated, source-aware), not "localhost inspect" per se.

Net: this plan commits to a **decision**, not to the feature. The expensive parts are explicitly
contingent on the spike result + a real demand signal — which is the correct posture given F12 exists.
