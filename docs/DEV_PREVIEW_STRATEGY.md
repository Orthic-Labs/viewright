# ViewRight as a dev-preview tool — strategy + research (2026-06-05)

## TL;DR recommendation
**Don't build the docked CDP inspector now.** Source editing (save-to-file) + detached F12 DevTools is a
**solid, defensible product** for local dev preview. Fix the *flaky* disk inspect, lean into the one thing
a browser can't do (edit-and-**save** the real file), and keep real DevTools (F12) as the deep-inspect
escape hatch. Detached DevTools is a **minor** friction, not a real problem. Revisit a docked inspector
only if there's repeated real demand AND you've decided ViewRight's identity is "a dev tool."

## The positioning question (answer this first — it sets the budget)
ViewRight is a **local-first document app** (md / pdf / html / docx / image). HTML preview+edit is *one*
feature. "Genuinely replace the browser for dev work" is a real but **big** ambition that competes with
**VS Code Live Preview + Chrome DevTools** — and DevTools is a world-class, free, deeply-staffed product.
So the honest budget question: is HTML a **first-class dev surface** for ViewRight, or a **great preview**
of a document you're editing? This plan assumes the second, because the first means rebuilding DevTools.

## What devs actually use a browser/DevTools for (researched), vs what ViewRight has
Core front-end dev loop (from Chrome DevTools docs + MDN + the VS Code Live-Preview comparable):

| Dev task | Browser/DevTools | ViewRight today |
|---|---|---|
| Live preview + auto-reload | ✅ | ✅ Interactive/Safe preview + reload |
| Inspect element → DOM/CSS | ✅ (any element) | ⚠️ disk: right-click→source (text-only, flaky); F12 DevTools (any element, both) |
| Edit CSS live → see it | ✅ (ephemeral) | ✅ **source drawer edit that SAVES** (disk); F12 live-edit (no save) |
| Console (JS errors/logs) | ✅ | ➖ via F12 DevTools only |
| Network panel | ✅ | ➖ via F12 DevTools only |
| Responsive / device testing | ✅ | ✅ pc/tablet/phone viewports |
| **Edit the actual source file** | ❌ (devtools edits are throwaway) | ✅ **this is ViewRight's unique strength** |

## The key realization
1. **DevTools is a solved, world-class problem.** Inspect/console/network/live-tweak — Chrome's DevTools
   are better than anything we'd build, and ViewRight already exposes them via **F12** (WebView2 = real
   Chromium DevTools). Rebuilding a *docked* version means shipping something **worse than the free F12**,
   just docked. That's poor ROI — and matches your own observation ("DevTools is way more advanced").
2. **ViewRight's real differentiator is NOT a better inspector** — it's **inspect/edit → SAVE to your
   actual file**. A browser's DevTools edits vanish on reload; ViewRight's source-drawer edits persist.
   That loop (preview ↔ editable source file) is the thing a browser fundamentally can't do, and it's
   what makes ViewRight worth using for dev preview. **Invest there, not in cloning DevTools.**

## Is the docked inspector needed by devs?
**Probably not as a priority.** The *capability* (inspect any element, console, network, live-tweak —
disk and localhost) is **already delivered by F12**, and better. "Detached" is a minor friction; plenty
of devs run DevTools on a second monitor or undocked by choice. VS Code's Live Preview docks a *lite*
DevTools, but developers still pop full Chrome for deep work — "different tools for different jobs."

## What's actually worth doing (tiered by value/cost)
**Tier 1 — fix what's broken (high value, low cost):**
- **Disk right-click Inspect is flaky** — it only fires on text under the cursor and (seems to) only the
  first time. Make it (a) fire every time, and (b) work on *any* element by mapping the element
  (id/tag/class) to a source range, not just text. This makes ViewRight's *unique* loop reliable.
- Already done this session: F12→source toggle, chrome button spacing, source-drawer blank-render fix.

**Tier 2 — lean into the differentiator (medium value):**
- Make the source-drawer editing experience excellent (it already is — CodeMirror, find, save). Maybe:
  live CSS hot-apply is already there; consider element→source highlight on hover.

**Tier 3 — keep the escape hatch (zero cost):**
- Keep **F12 → real DevTools** for deep inspect/console/network. Position it clearly ("full DevTools").
  Detached is fine.

**Tier 4 — optional taste of integration (only if you really want it):**
- A *small* read-only "computed styles / box model" peek in the drawer via a single CDP read — a hint of
  integration without rebuilding DevTools. Nice-to-have, not needed.

## "Genuinely replace the browser for dev work" — reality check
To *truly* replace a browser you'd need console + network + sources/breakpoints + performance +
storage/application + lighthouse… = rebuilding Chrome DevTools. Not worth it. The pragmatic, achievable
version of "browser replacement for **local dev preview**" = **great live preview + great save-to-file
source editing + one-key access to real DevTools.** ViewRight is already ~80% of that; Tier 1 closes the
gap. That's a solid product without going crazy.

## If you DO build the docked inspector later — architecture (Windows-first)
- **`Inspector` trait**, one backend per engine:
  - **Windows / WebView2:** in-process **CDP** via `with_webview → ICoreWebView2.CallDevToolsProtocolMethodAsync`
    + `GetDevToolsProtocolEventReceiver`. Domains: `Overlay.setInspectMode` → `inspectNodeRequested` → `DOM`/`CSS`.
    Match Tauri's `webview2-com 0.38` / `windows 0.61`. **No remote-debugging-port** (it opens a CDP socket
    any local process can drive — incompatible with ViewRight's broker/CSP security model).
  - **macOS / WKWebView** and **Linux / WebKitGTK:** WebKit's *own* inspector protocol (different API,
    partly private). Real additional work — hence Windows-first, degrade to F12 elsewhere.
- **Docked panel** where the source drawer lives: selected element + computed styles + live edit (CSS.setStyleText).
- **Frame-scope** to the preview iframe (don't let inspect pick the app chrome).
- For **disk** files, map the CDP node back to the source range (reuse `sourceMap.ts`) → the save loop.
- **Reality:** substantial, multi-platform, runtime-iteration-heavy. The jury (two `/review` rounds) and
  the research both say its ROI over F12 is weak. Treat as a *positioning* bet, not a feature.

## Sources
- [Chrome DevTools docs](https://developer.chrome.com/docs/devtools/) · [View & change CSS](https://developer.chrome.com/docs/devtools/css/) · [Network panel](https://developer.chrome.com/docs/devtools/network)
- [MDN — What are browser developer tools](https://developer.mozilla.org/en-US/docs/Learn_web_development/Howto/Tools_and_setup/What_are_browser_developer_tools)
- [VS Code Live Preview](https://marketplace.visualstudio.com/items?itemName=ms-vscode.live-server) (10M+ installs; embedded preview + right-click → Open DevTools) · [microsoft/vscode-livepreview](https://github.com/microsoft/vscode-livepreview)
