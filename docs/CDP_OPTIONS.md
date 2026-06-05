# ViewRight — DevTools / Inspect: Minimal CDP vs Full CDP

**Status:** decision pending. Written so a second engineer can sanity-check the two paths.
**Date:** 2026-06-05
**Scope:** Windows-first (WebView2). macOS/Linux notes at the end.

---

## 0. Background — what already exists today

Three separate things, often conflated. Keep them distinct:

| Feature | What it does | Mechanism | Works on |
|---|---|---|---|
| **View source** (VR differentiator) | Right-click an element → opens VR's editable source drawer (CodeMirror) and scrolls/highlights the matching source range. You can **edit and save**. | Pure in-app. The HTML preview is a srcdoc iframe VR *built from disk*, so it's same-origin; an injected bridge reports the clicked element; `sourceMap.ts` maps it back to a source range. | **Disk HTML only** (same-origin srcdoc). Cannot reach a `localhost` URL (cross-origin iframe — JS can't read its DOM). |
| **Open DevTools** (F12 / "Inspect" menu) | Opens the real Chromium DevTools in a **detached window**. | `WebviewWindow::open_devtools()` (Tauri, gated by tauri's `devtools` Cargo feature — now enabled in all builds). | **Everything** — disk preview *and* localhost iframe. DevTools is engine-level, so origin doesn't matter. |
| **Live CSS edit** | Edit inline CSS in VR, pushed into the running interactive iframe with no reload. | postMessage `APPLY_CSS` → in-frame bridge swaps a `<style>`. | Disk HTML (same-origin). |

**The gap the user is pointing at:** in a normal browser, right-click → **Inspect** opens DevTools *with that exact element already selected in the Elements panel*. VR's "Open DevTools" opens the panel but **does not pre-select the clicked element** — you land at `<html>` and hunt. That's the entire UX delta we're deciding how to close.

Everything below is about closing that delta. Both options drive **CDP** (Chrome DevTools Protocol). The difference is *how much* of CDP we drive and *who renders the inspector UI*.

---

## How CDP is reachable from VR (the shared plumbing)

WebView2 exposes the **public, documented** CDP bridge — no `--remote-debugging-port`, no security hole:

- `ICoreWebView2.CallDevToolsProtocolMethodAsync(method, paramsJson, handler)` — call any CDP method (e.g. `Overlay.setInspectMode`, `DOM.getDocument`).
- `ICoreWebView2.GetDevToolsProtocolEventReceiver(eventName)` — subscribe to CDP events (e.g. `Overlay.inspectNodeRequested`, `DOM.documentUpdated`).

We already reach `ICoreWebView2` in Rust via `with_webview` (webview2-com 0.38.2 / windows 0.61.3). So **both options share the same Rust bridge**; the question is how much CDP surface we build on top.

> Both options need a ~1-day spike to **confirm** `CallDevToolsProtocolMethodAsync` behaves while the detached DevTools window is also attached to the same target (two CDP clients on one target). If they conflict, Option A's exact shape shifts slightly — but the bridge itself is proven (we already call `open_devtools`).

---

## OPTION A — Minimal CDP ("arm the picker")

**Goal:** make "Inspect" behave like a browser's right-click → Inspect: DevTools opens **and the element you clicked is selected**, with the element-picker armed so the next click selects.

### How it works
When the user invokes Inspect (or presses F12 with intent to select):
1. `open_devtools()` (already have this).
2. Through the CDP bridge, fire a tiny sequence:
   - `Overlay.enable`, `DOM.enable`
   - `Overlay.setInspectMode({ mode: "searchForNode", highlightConfig: {...} })` → arms the page picker (hover highlights, click selects).
3. The picker click is handled by the **DevTools front-end itself** (it's attached to the same target), so the Elements panel selects the node. We don't render any UI — Chromium's DevTools does it all.

Optionally subscribe to `Overlay.inspectNodeRequested` if we want VR to *also* react to the pick (e.g. cross-jump into View source) — but that's already drifting toward Option B.

### Work involved
- **Rust:** one new command, `arm_inspect(window)`, that resolves `ICoreWebView2` and issues the 2–3 `CallDevToolsProtocolMethodAsync` calls in sequence (chained async handlers). ~1 file, ~60–100 lines.
- **Frontend:** wire the "Inspect" menu item + F12 to call `arm_inspect` instead of bare `open_devtools`. ~2 small edits.
- **Spike first:** confirm setInspectMode works alongside the open DevTools window on WebView2 (the two-CDP-clients question). ~0.5–1 day.
- **Tests:** Rust unit around the param JSON; manual dogfood for the UX.

### What you get
- Local disk **and** localhost: right-click → Inspect → DevTools opens with the picker armed / element selected. Browser-parity for *selecting*.
- Zero new UI to maintain. Chromium owns the inspector.

### What you DON'T get
- Inspector stays **detached** (separate window), not docked inside VR.
- No tie-in to **View source** (VR's editable jump) for localhost — DevTools edits are ephemeral (lost on reload), not saved to a file.
- No VR-branded inspector experience. It's Chromium's DevTools, as-is.

### Cost / risk
- **Effort:** ~2–4 days including the spike.
- **Risk:** low. Public API; worst case the two-client conflict forces "arm picker *before* opening the detached panel" or a small ordering tweak. Nothing here is load-bearing or hard to revert.
- **Maintenance:** ~nil. We ride Chromium's DevTools; WebView2 updates keep it current for free.

---

## OPTION B — Full CDP (native inspector inside ViewRight)

**Goal:** VR *is* the dev tool. A docked, VR-branded inspector that does element-pick → highlight → DOM tree → computed styles → live edit, and — the real prize — **select element → jump to editable source and scroll**, working for **both disk HTML and a localhost dev server**. This is "genuinely replaces the browser for dev work."

### How it works
Drive CDP comprehensively from the VR side and render the inspector ourselves:
- **Pick & highlight:** `Overlay.setInspectMode` + `Overlay.inspectNodeRequested` event → we receive the picked `backendNodeId`. `Overlay.highlightNode` for hover.
- **DOM tree panel:** `DOM.getDocument`, `DOM.requestChildNodes`, `DOM.getOuterHTML`; keep a node map; live-update on `DOM.documentUpdated` / `DOM.childNodeInserted` etc.
- **Styles panel:** `CSS.enable`, `CSS.getMatchedStylesForNode`, `CSS.getComputedStyleForNode`; live edit via `CSS.setStyleText` / `DOM.setOuterHTML`.
- **The differentiator — node → source map for localhost:** when an element is picked, fetch the **served** HTML for that route, run it through `sourceMap.ts` (the same matcher View source uses on disk), and open the corresponding source. For a dev server this maps rendered DOM → served file; for framework output (React/Vue compiled DOM) it maps to the *served HTML*, not original components (component-level mapping would need sourcemaps/HMR integration — a separate, much bigger effort, explicitly out of scope here).
- **Cross-origin reach:** because we drive CDP at the *engine* level (not in-page JS), we bypass the same-origin wall that blocks today's injection approach — so localhost inspection finally works the way disk does.

### Work involved (Windows)
1. **Rust CDP bridge module** — generalized `cdp_call(method, params) -> json` + an event pump that forwards `GetDevToolsProtocolEventReceiver` events to the frontend (Tauri events). Lifecycle, error handling, target/session management. ~new module, sizable.
2. **Frontend inspector UI** — docked panel: element-picker toggle, DOM tree view (virtualized), computed/matched styles, live-edit fields, hover-highlight wiring. This is a real UI surface, not a button.
3. **Node ↔ source mapping for localhost** — fetch served HTML, reuse/extend `sourceMap.ts` for cross-origin, handle routes, handle "view source isn't the on-disk file" cases gracefully.
4. **Highlight overlay** — either CDP `Overlay.highlightNode` (engine draws it) or our own overlay; reconcile with VR chrome.
5. **State & persistence** — selected node, panel layout, dock/undock, picker state across reloads.
6. **Tests** — bridge unit tests, sourceMap cross-origin tests, UI tests, manual dogfood matrix (disk, localhost static, localhost dev-server, framework output).

### What you get
- Docked, VR-native inspector — no detached window.
- localhost inspection **and** the VR superpower: pick a live element → jump to its **editable, savable** source. This is the thing no browser does.
- A genuine "replaces the browser for dev work" story you control end-to-end.

### What you DON'T get (honest limits)
- **Not** Chromium DevTools' full depth — no Network/Performance/Memory/Sources-debugger panels unless you build each (each is its own multi-week CDP surface). You'd be rebuilding a slice of DevTools and would always trail it.
- Framework **component-level** source mapping (React component, not compiled DOM) is a separate, larger effort (needs HMR/sourcemap integration). Out of scope for v1 of this option.

### Cost / risk
- **Effort:** multi-month for a credible v1 (bridge + UI + source-map + tests + dogfood), then ongoing.
- **Risk:** medium-high. You own an inspector that must track Chromium/CDP changes; CDP is stable but broad. The DOM-tree + styles UI is real frontend surface with real maintenance.
- **Maintenance:** ongoing. Every "why doesn't VR's inspector do X that Chrome does" is now your backlog.

---

## Cross-platform reality (applies to both, B more)

- **Windows = WebView2 (Chromium)** → CDP, clean public API. Both options work here. **Ship Windows first.**
- **macOS = WKWebView**, **Linux = WebKitGTK** → **not Chromium, no CDP.** Inspection uses WebKit's own remote-inspector protocol (different shape, parts private/awkward). 
  - Option A degrades gracefully: on mac/Linux, "Inspect" just opens WebKit's inspector without the armed picker (or we hide the picker affordance). Small.
  - Option B must implement a **second inspector backend** per engine to keep feature parity — effectively doubling the platform-specific work. This is the main reason B is "multi-month, then more."

---

## Recommendation (mine, for the record — your call)

- **If the goal is "match the browser's right-click → Inspect" with minimal surface:** **Option A.** ~days, low risk, no maintenance tail, ships Windows now and degrades cleanly elsewhere. Pair it with the existing **View source** (which already gives the savable-edit superpower on disk) and you've closed 90% of the felt gap.
- **If the goal is genuinely "VR replaces the browser for dev work,"** and you'll fund it for months: **Option B**, but stage it — (1) ship Option A first as the floor, (2) build the Rust CDP bridge + element-pick → **View source jump for localhost** (the unique value) *before* rebuilding DOM-tree/styles panels (which merely re-skin what DevTools already does well). The localhost→editable-source jump is the only part a browser can't already do; lead with that, not with re-implementing the Elements panel.

**Suggested sequence either way:** do the 1-day spike (confirm `CallDevToolsProtocolMethodAsync` + setInspectMode behavior with DevTools open) → ship Option A → decide on B with real data.

---

## One-paragraph version (for whoever you're asking)

> ViewRight is a Tauri/WebView2 desktop doc app. On Windows the webview is Chromium, so we can drive the **public** Chrome DevTools Protocol via WebView2's `CallDevToolsProtocolMethodAsync` (no remote-debugging-port). **Option A (minimal, ~days):** when the user hits Inspect, also call `Overlay.setInspectMode` to arm the element-picker so the detached DevTools opens with the clicked element selected — browser parity for *selecting*, Chromium renders the inspector, ~zero maintenance. **Option B (full, multi-month):** build a native docked inspector inside the app (DOM tree, styles, live edit) plus the differentiator — pick a live element on a **localhost** dev server and jump to its **editable, savable source** — by driving CDP comprehensively from the app side and mapping the served DOM back to source. B must be redone per-engine for mac/Linux (WebKit, no CDP). Which is the better investment for a product that wants to "replace the browser for dev work"?
