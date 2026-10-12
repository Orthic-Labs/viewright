> Historical (2026-08-21). Current state: docs/FEATURES.md.

# ViewRight Web — Live URL Preview Final Shape

**Status:** final implementation authority for session-only Web previews
**Date:** 2026-08-21
**Master status:** `10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md`
**Primary owners:** `src/documents/web/` and the app tab/session owner

This document closes WEB-1 from master 10. Master 10 remains status authority. Web URL preview is
separate from local HTML document editing and does not inherit HTML source-mutation semantics.

## 1. Final decision and ownership

Web is a session-only URL tab. The normalized HTTP(S) URL and virtual tab identity are canonical;
remote page content is not copied into ViewRight and is never a local save buffer.

```text
Open URL → normalized http(s) URL
        ↓
web:<url> session tab
        ↓
LivePreviewPane / LiveUrlPreview
        ↓
PreviewChrome + sandboxed cross-origin iframe
```

`LivePreviewPane` validates the session metadata and passes the exact tab path to
`LiveUrlPreview`. `LiveUrlPreview` owns iframe mount/reload, viewport framing, and preview chrome.
`PreviewChrome` owns address, viewport, reload, and DevTools affordances. The remote DOM, remote
history, and iframe state are never ViewRight canonical state.

Local `.html` files remain owned by the HTML document path and its source-backed editing contract.
Web has no Source/Done/Cancel flow, local mutation plan, or rich-edit toolbar.

## 2. URL and security boundary

Only `http:` and `https:` URLs are accepted after normalization. ViewRight blocks its own app
origin before mounting a frame, showing an in-app message instead. This prevents a URL tab from
framing the shell itself.

The live page is framed with:

```text
sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
```

The URL must remain cross-origin from the ViewRight app. `allow-same-origin` is intentionally kept
for the remote page’s own cookies, storage, fetch, and HMR behavior; the self-origin block is the
security boundary that prevents the sandbox-escape combination from applying to the app shell.
Target-blank routing remains brokered by the existing native/window policy; external links may go
to the OS browser. DevTools is an explicit native action, not page authority.

Do not conflate this boundary with MDX’s opaque-origin local-code sandbox or with local HTML’s
source-backed safe-target editor.

## 3. Source and preview behavior

The URL is the only source input. There is no local source drawer and no source serialization path.
The preview is the remote page as served by its URL, inside browser-style chrome and an optional
device-width frame.

Reload increments the iframe key and remounts the page. A reload is an intentional new page load,
not a ViewRight document mutation. While mounted, the remote page may retain its normal browser
behavior, including scripts, timers, audio, network activity, cookies, storage, and HMR subject to
its origin and sandbox permissions.

## 4. Resource and inactive-runtime policy

The live iframe is an explicitly declared heavy runtime:

```text
ResourceKind:   web-iframe
DocumentFormat: web
owner:          exact documentPath (web:<url>)
mount policy:   intrinsically heavy
```

`LiveUrlPreview` acquires one census handle for its exact document path and releases it on path
change or unmount. App `formatByPath` includes Web, and the tab policy preserves Web’s intrinsic
heavy cost after a shelled pane releases its live resource. A blocked app-origin URL mounts no
iframe and acquires no resource.

Current inactive policy is the shared resource-bounded MRU window:

- active and previous-active panes stay live;
- recent Web panes compete for `LIVE_TAB_LIMIT`, weighted as heavy;
- protected/pinned state outranks the MRU window;
- shelling unmounts the iframe, stops page timers/audio/network, and releases the census handle;
- remount reloads the URL and may lose in-memory page state;
- cookies/storage may persist according to the framed origin, but ViewRight promises no restoration
  of remote in-memory state.

This accepts runtime activity while a Web pane remains live and accepts cold-remount state loss for
session-only URL tabs. No extra background-freezing heuristic is part of the contract.

## 5. Acceptance matrix

| Requirement | Current proof | Gate |
|---|---|---|
| Web URL tab is session-only and distinct from local HTML | URL tab/document routing | automated + installed |
| HTTP(S) normalization rejects invalid schemes/input | `webUrl` tests | PASS |
| App-origin URL is blocked before iframe/resource mount | URL + pane tests | PASS |
| Exact cross-origin sandbox permissions remain stable | pane test | installed native gate |
| Address, viewport, reload, and DevTools chrome work | pane tests | installed native gate |
| Reload remounts the iframe | pane test | PASS |
| `web-iframe` census acquire/release and format attribution | pane/census tests | PASS |
| Web remains intrinsically heavy after shelling | mixed-tab mount-policy stress test | PASS |
| Close releases runtime with no census leak | lifecycle/census tests | installed native gate |
| Mounted inactive page runtime behavior is understood | installed timer/audio/network run | NATIVE GATE |
| Cold remount/reload state-loss behavior is accepted | installed A→B→A run | NATIVE GATE |
| Popup/new-window routing and external-link behavior | installed WebView run | NATIVE GATE |

Native acceptance must run on installed Mac and Windows WebViews. Record behavior for scripts,
timers, audio, network, cookies/storage, popups, DevTools, reload, close, and A→B→A remounts before
claiming WEB-3 complete.

## 6. Explicit exclusions

Do not add:

- local HTML editing behavior to Web URL tabs;
- a local source buffer, Save/Done/Cancel flow, or source mutation engine;
- a persistent rich-edit or PM editor for remote pages;
- removal of `allow-same-origin` while retaining required remote page behavior;
- framing of the ViewRight app origin;
- unbounded iframe residency or a second Web resource counter;
- silent background-freezing heuristics not backed by installed evidence;
- claims that Web runtime acceptance is complete before the native inactive-runtime gate passes.
