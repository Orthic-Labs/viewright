# HTML content webviews: migration plan

Status: design only. Nothing in this plan is implemented, built, or tested.
Date: 2026-10-17
Decision being implemented: `/Volumes/D/claude/decisions.md`, entry "2026-10-17 — ViewRight HTML preview DevTools (rightkit#386b / #109)". The main webview keeps the shell's DevTools denial (the ledger-180 guard). HTML content moves into `html-content-*` content webviews, where content-only inspection is allowed.

## 1. Verdict

The move is **feasible for Interactive mode** and **not feasible for Safe mode without degrading the editor**. The plan is hybrid:

- **Interactive mode** (sandboxed `allow-scripts`, opaque origin) moves to a per-document native content webview. It already talks to the app only through tagged, untrusted messages (`htmlInteractiveProtocol.ts`), so the boundary is already the right shape. The postMessage transport is replaced, and the messages stay the same.
- **Safe mode and all in-frame editing** (sanitized, scriptless, `sandbox="allow-same-origin"`, with ProseMirror mounted by app code directly into the iframe's `contentDocument`) stays as an iframe in the main webview. It gets no DevTools, which matches the decision: Safe output is ViewRight's sanitized rendering, not the author's page.

Why Safe mode cannot move:
1. The CE-5 editor (`HtmlSafeBlockEditor.tsx`, `useHtmlInframeTarget.ts`) creates a ProseMirror `EditorView` in the main webview's JS realm. The editor uses `inframeMount.ownerDocument` and holds live `HTMLElement` references inside the iframe. A separate webview is a separate process and JS realm, so no object references can cross into it.
2. Running ProseMirror inside the content webview would mean shipping the app's editor bundle, the mutation engine inputs, and undo state into a webview that renders user content and is deliberately inspectable. It would also mean rebuilding every editor ↔ app interaction (`useHtmlBlockOps`, `useHtmlBlockUndoRedo`, `useHtmlBlockDrafts`, toolbars, IME) as an async wire protocol over a channel with no IPC (see §5). That rewrites the editor and weakens the trust model. It does not port the editor.
3. Find, theme, and print in Safe mode read the iframe DOM synchronously (`HtmlViewer.tsx` around lines 297 and 653). These reads would also become async.

If Adrian requires DevTools on Safe-mode content too, the only route that keeps the editor intact is a **RightKit content-only inspection mode for a sub-frame of the main webview**. The decision rejected that route because it opens the inspector on the privileged main webview. It is not proposed here. §10 records it as the escalation path.

## 2. Evidence read

- RightKit shell `aae957e9:crates/rightkit-tauri-shell/src/devtools.rs`:
  - `DevToolsPolicy::{Denied, ContentOnly}`.
  - `ContentWebview { label (prefix pattern such as html-content-*), window_label, capabilities, app_acl_manifest }`. Registration is refused if any app capability applies to the content webview by its own label or its parent window label, or if the app has no ACL manifest. As a result, **the content webview has no Tauri IPC**.
  - `open_content_devtools(app, label)` is the only way to open the inspector.
  - Only registered content webviews are inspectable. On Windows they get a trimmed Inspect-only context menu.
  - The `content-devtools` feature adds `tauri/unstable`, which provides `Window::add_child` multi-webview support.
- `386b.patch`:
  - `set_inspector_shortcut_scope(app, label, enabled)` (macOS `developerExtrasEnabled`; Windows key-rule toggle). The shell refuses to turn this on for a denied webview.
  - The macOS inspector guard (element picker off, Elements tab).
  - A RightKit preview store (`register` / `revoke` / `preview_url` / `serve_preview_request`).
  - `print::show_print_ui(window, ui)`.
  - WebView2 helpers: `webview2_menu::{classify_frame, install_context_menu, disable_browser_accelerator_keys, route_new_windows}`.
- `386a.patch`: window ops, menu state, open-paths queue. Only `apply_window_op` is relevant here.
- `windows.rs`: window-level creation with safe labels and placement announcements. It has no child-webview helper, so ViewRight creates children itself and registers the label pattern.
- ViewRight:
  - `htmlInteractiveProtocol.ts`: about 30 message types; senders use `postMessage(..., "*")`.
  - `htmlBridgeScript.ts`: the in-frame bridge for find, links, hover, zoom, history keys, inspect, context target, print content, edit-visual hint, scroll, and activity.
  - `HtmlDocumentView.tsx`: the interactive iframe with `sandbox="allow-scripts"`, plus focus/hover-driven `setDevtoolsShortcutScope`.
  - `HtmlViewer.tsx`: the Safe iframe with `allow-same-origin`.
  - `preview_protocol.rs`: tokenized `viewright-preview://` with a per-kind CSP.
  - `site_root.rs`: broker-scoped site serving.
  - `commands/external.rs`: the donor macOS inspector guard and shortcut scope, now upstream in 386b.

## 3. What moves and what stays

| Concern | Interactive mode | Safe mode / editing |
|---|---|---|
| Rendering surface | Native child webview `html-content-<docId>` of `main`, registered as `ContentWebview` | Iframe in main webview (unchanged) |
| Page origin | `viewright-preview://localhost/<token>` (kept); site-root pages through the existing broker scheme | `srcdoc`, sanitized (unchanged) |
| Bridge script | Same `htmlBridgeScript.ts` logic, injected as an initialization script; transport swapped | n/a |
| ProseMirror / block editor | Not hosted. A double-click hint (`EDIT_VISUAL`) switches the doc to Safe and opens the in-frame editor, as today | Unchanged |
| DevTools | `open_content_devtools`, plus shortcut scope while the content webview has focus | None |
| Find, print, zoom, theme | Over the new channel (same messages) | Unchanged |
| Chrome, toolbars, find bar, source drawer, HUDs | Main webview, laid out outside the content rect (§6) | Unchanged |

The app keeps one `ContentSurface` interface with two adapters: `IframeSurface` (current code) and `NativeWebviewSurface`. `HtmlDocumentView` picks the adapter. The protocol message set is shared, so every message handler in `HtmlDocumentBridge.tsx` is reused unchanged.

## 4. Lifecycle, placement and the inactive-tab policy

- **Create:** When an Interactive doc first becomes active in the native shell, a Rust command `html_content_open(docId, token, rect)` calls `main.add_child(WebviewBuilder::new("html-content-<docId>", url).initialization_script(bridge), pos, size)`. The command:
  - validates the label with the shell's `safe_label`;
  - applies the shell's per-webview hardening (the gate decides `AllowContent` from the registered prefix);
  - on Windows, installs the trimmed context menu, `disable_browser_accelerator_keys`, and `route_new_windows` so new windows are denied or routed to the parent as link messages.
- **Position:** A `ResizeObserver` plus window resize/scale listeners on the pane's placeholder `<div>` send the CSS-pixel rect, coalesced per animation frame, to `html_content_set_bounds(label, rect)`. Rust converts the rect with the window scale factor and calls `set_position` / `set_size`. The pane does not scroll as a whole; the page scrolls inside its own webview. Layout changes such as opening the source drawer, sidebar collapse, or device-frame viewport presets re-run the observer. Device frames shrink the rect to the frame's inner box.
- **Hide on tab switch:** `webview.hide()` and the existing `ACTIVITY` message (paused media, deferred timers) replace today's inactive-iframe policy. Window minimize or occlusion sends the same message.
- **Budget:** Keep at most N live content webviews (proposed N = 3, LRU). Beyond that, destroy the oldest and keep its scroll position (`SCROLL` messages already persist it). Re-create it on activation. This replaces the per-iframe lifetime that `trackHtmlIframe` counts today.
- **Destroy:** Tab close, doc reload with a new token, or a switch to Safe mode calls `html_content_close(label)`, which closes the webview and revokes the token.
- **Reload and revision:** Today the iframe `key` (nonce or frameRevision) forces a new browsing context. The new path navigates the existing webview to a fresh token URL, or re-creates it if navigation proves to keep a stale document (the WebKit `srcdoc` caveat in `HtmlViewer.tsx` line 664).

## 5. Messaging replacing postMessage

The content webview has **no Tauri IPC by construction**, and that must stay true for registration to succeed. The two directions use different transports.

- **Parent to content:** Main JS calls the command `html_content_post(label, sessionId, msg)`. Rust validates that the label starts with `html-content-`, serializes `msg` as JSON, and runs `webview.eval("window.__vrBridge.receive(<json>)")`. JSON serialization is the only encoding, and a test must check it. The `sessionId` is checked in the bridge, as today.
- **Content to parent:** The bridge calls `fetch("viewright-bridge://localhost/<channelToken>", {method: "POST", body})`. The handler is a dedicated URI scheme registered in Rust. It:
  - maps `channelToken` to the content label, using a per-webview random token minted at creation and injected only through the initialization script;
  - caps the body size;
  - checks the message `type` against an allow-list derived from `htmlInteractiveProtocol.ts`;
  - emits a Tauri event `html-content://message` with `{label, message}` to the `main` webview only (`emit_to`).

  `HtmlDocumentBridge.tsx` subscribes once and routes the message by label to the document.
- **Trust:** Page scripts share the realm with the bridge, so they can read the channel token and forge messages. That is the same trust level as today, where page scripts can call `parent.postMessage`. The protocol is already treated as untrusted hints (`EDIT_VISUAL` is resolved against source, and `EDIT_REFUSED` carries no data). The scheme handler adds rate limiting and the type allow-list. It must never become a general IPC path: no command dispatch, no paths, no file access.
- **CSP:** `INTERACTIVE_CSP` gains `connect-src viewright-bridge:` (Windows: `http://viewright-bridge.localhost`) and nothing else. Network access stays as it is now.
- **Find request/response:** This flow already correlates by `requestId`, so its async behavior does not change.

## 6. Overlay z-order (the main UX risk)

A native child webview always paints above the main webview's DOM. Any main-webview UI that overlaps the content rect would be hidden under it. That includes toolbar popovers, menus, the zoom HUD, the mode-swap mask, back-to-top, toasts, drag-and-drop overlays, the command palette, and modal dialogs.

- **Inside the rect:** Move the zoom HUD, back-to-top, and mode-swap mask into chrome outside the rect. The mode-swap mask can be replaced by hiding the webview during the swap.
- **Overlays that can cover the pane:** Popovers, palette, dialogs, settings, and toasts use a global `overlayOpen` counter in the main UI. When it is above 0, the active content webview is hidden. Optionally, it is replaced by a captured bitmap placeholder; on macOS that is `WKWebView.takeSnapshot`, on Windows `CapturePreview`, both through a RightKit gap if needed. Without the bitmap, the pane blanks while a modal is open. That is acceptable for modals and visible for small popovers.
- **Drag-and-drop:** OS file drops onto the content webview go to that webview. Disable its drop handling (`disable_drag_drop_handler`), and forward drops through the window-level drag events that Tauri already emits to main.

This is a real behavior change versus iframes. It is the main reason Phase 1 ships behind a setting.

## 7. Focus, keyboard and shortcuts

- **Focus tracking:** Webview focus and blur arrive through Tauri `WindowEvent::Focused` per webview (macOS: first responder; Windows: `GotFocus`/`LostFocus` on the controller). Rust emits `html-content://focus {label, focused}` to main.
  - **DevTools shortcuts:** On focus, Rust calls `set_inspector_shortcut_scope(label, true)`; on blur, `false`. This replaces the hover/focus logic in `HtmlDocumentView.tsx`. Hover no longer matters, because native shortcuts only reach the focused webview.
- **App shortcuts while content is focused:** Keys go to the content webview, not to main. The bridge already intercepts Ctrl/Cmd+F (`FIND_OPEN`), undo/redo (`HISTORY`), zoom, and select-all. Add a fixed allow-list of app accelerators (new tab, close tab, tab switch, open, save, settings, quit, Cmd+K) that the bridge forwards as a new `KEY` message. Main replays each one through the existing shortcut dispatcher. Native menu accelerators on macOS keep working because the menu bar is window-level. On Windows they are handled by the shell's key handler before page JS.
- **Focus return:** Esc in the find bar and clicking chrome call `main.set_focus()`. On Windows this also requires `MoveFocus` handling on the controller, which is a known WebView2 multi-controller issue. Verify it explicitly.
- **IME, text selection, and context menu:** These stay native inside the content webview. "View source" in the context menu keeps using the `CONTEXT_TARGET` record. On Windows, the trimmed menu shows ViewRight's grafted items plus Inspect (`webview2_menu::install_context_menu` with `classify_frame`). On macOS, the WKWebView menu offers Inspect Element only for a registered content webview.

## 8. Feature-by-feature

- **Inspect-to-source** (`INSPECT_MODE`, `INSPECT_TARGET`, `INSPECT_MENU`, `CONTEXT_TARGET`, `SCROLL_TO_INSPECT`): Same messages over the new channel. Inspect-menu coordinates arrive in content-webview CSS pixels. Main adds the pane rect origin before placing its menu, and that menu must sit outside the rect or trigger the hide rule (§6). Prefer a native context menu (Tauri `Menu::popup_at` on the content webview's window) so z-order is not a problem.
- **Edit from Interactive:** Unchanged. The double-click hint opens the app-owned editor in Safe mode.
- **Find:** Same in-page engine and messages. The find bar lives in main chrome above the rect.
- **Print:** Keep `PRINT` → `PRINT_CONTENT`, which returns markup that main prints in-flow (`documentPrinting.ts`). Markup size can be multiple MB, so raise the scheme body cap for this message type only (for example 64 MB) and stream it. Native webview print (`show_print_ui` on the content webview) would print only the viewport box, which is the same problem the iframe had. Do not use it.
- **Zoom:** Keep the in-page zoom (`ZOOM` / `ZOOM_RESET`) so behavior and persisted percentages stay identical. Do not mix it with `Webview::set_zoom`.
- **Theme and live CSS:** `APPLY_THEME` and `APPLY_CSS` work unchanged over eval.
- **Links and navigation:** Link clicks are forwarded as messages, as today. Also add `on_navigation` on the webview builder that allows only the current preview token URL and site-root scheme URLs and cancels everything else. External http(s) URLs go to the app's existing external-open path. Popups are blocked or routed (`route_new_windows`).
- **Undo forwarding:** `HISTORY` works unchanged.
- **Screenshots and native QA:** `rightkit-qa` / wdio capture the window. Confirm that captures include child webviews on both OSes. macOS window capture does. For WebView2 child controllers in the same HWND tree, verify it in the Phase 1 acceptance step.

## 9. Browser QA fallback

Browser QA (`pnpm qa:browser`, `HtmlDocument.bridge-mock.ts`) has no Tauri runtime and cannot host native webviews.

- Outside Tauri, `HtmlDocumentView` selects `IframeSurface`. The selector is `isTauri()`, not a flag. The iframe Interactive path stays in the product as the non-Tauri adapter. It is not QA-only code, so the "strip QA code from release builds" rule does not apply to it.
- Both adapters implement `ContentSurface` and consume the same protocol. Browser QA keeps covering the protocol, find, inspect, print markup, editing, and chrome.
- What browser QA cannot cover moves to native QA journeys in `src-tauri/qa-e2e`: placement and resize, hide on tab switch, overlay hiding, focus and shortcut forwarding, DevTools scope, the LRU budget, Windows focus return, and screenshots.
- Add a protocol conformance test that runs the same message script against both adapters. In browser QA the native adapter is mocked at the Tauri command and event boundary.

## 10. Security

- **IPC:** `capabilities/default.json` and `print-preview.json` must keep explicit `webviews: ["main", ...]` and must never match `html-content-*` or the window `main` as a whole. Today, Tauri matches a child webview against its parent window's capabilities, so a capability that names the `main` window would grant IPC to the child. The shell's registration check enforces this; keep `build.rs` `AppManifest::commands(..)` (right-release checks it). Action: convert every capability scoped by `windows` to `webviews` scoping before Phase 1.
- **CSP:** The per-kind CSP stays in `preview_protocol.rs` (or moves to RightKit's 386b preview store). The only addition is `connect-src` for the bridge scheme.
- **Broker:** Site-root serving (`site_root.rs`, symlink rejection) is unchanged. The content webview reaches files only through the scheme handler, which checks the broker grant.
- **DevTools:**
  - Policy `ContentOnly`, with exactly one registration: `ContentWebview::new("html-content-*", "main")` plus all capability JSON and `app_acl_manifest(true)`.
  - The `content-devtools` feature is on, so release builds carry `CONTENT_ONLY_MARKER`, and right-release allow-lists it for ViewRight.
  - `main` stays `Deny` on every layer.
  - Remove ViewRight's `commands/external.rs` inspector code; the shell owns it after 386b.
  - Drop ViewRight's own `tauri = { features = ["devtools"] }` and get the feature through the shell's feature.
- **Remote debugging:** The shell's `verify_not_remote_debuggable` tripwire still runs after content webview creation.
- **Data sharing:** On macOS a child WKWebView shares the website data store with main; on Windows a child shares the WebView2 environment. The preview origin is a distinct scheme, so storage does not mix. Verify that no cookies or localStorage cross on both OSes.

## 11. Windows and macOS differences

| | macOS (WKWebView) | Windows (WebView2) |
|---|---|---|
| Child creation | NSView subview of the window's content view | Separate `CoreWebView2Controller` in the same HWND; shared environment |
| Custom scheme URL | `viewright-preview://localhost/…` | `http://viewright-preview.localhost/…` |
| Inspector open | `open_content_devtools`; 386b guard disables the element picker on the main view | Trimmed context menu Inspect plus `open_content_devtools`; keys via `set_devtools_keys` |
| Focus | First responder; reliable | `MoveFocus` / `LostFocus` quirks between controllers; needs explicit handling |
| Rounded or transparent edges | Transparent background supported | Background colour via `Webview2Env::background`; transparency limited |
| Resize jank | Low | Bounds updates can lag one frame; coalesce and hide during live resize if needed |
| Snapshot for overlay placeholder | `takeSnapshot` | `CapturePreview` |

## 12. Phased plan

**Phase 0: RightKit prerequisites (RightKit lane, not ViewRight)**
- Land 386b (shortcut scope, macOS guard, WebView2 menu and accelerator helpers).
- Add a small shell helper `content::create_child(app, window, label, url, init_script, rect)` that applies hardening and asserts registration. This keeps the pattern shared rather than per-app.
- Optional: a snapshot helper.
- Acceptance: shell tests show that a registered `html-content-*` child is inspectable and `main` is not on both OSes; registration fails when a capability matches by window; the remote-debug tripwire is clean.

**Phase 1: Native Interactive surface behind a setting (default off)**
- Add `ContentSurface` with the iframe adapter extracted verbatim.
- Add the native adapter, the create/bounds/hide/close commands, the bridge scheme, the eval sender, and the focus-to-shortcut-scope wiring.
- Convert capabilities to webview scoping.
- Acceptance:
  - Mac and Windows dev installs: open the interactive corpus fixtures. Links, hover status, find, inspect-to-source, View source, print (full height), zoom, theme, live CSS, undo forwarding, and the edit-visual hint into Safe all match the iframe path.
  - DevTools open only from the content webview. The main UI cannot be inspected by any key, menu, or command.
  - Native QA journeys pass, and screenshots include content.

**Phase 2: Layout, overlays and the tab policy**
- Add overlay hiding or placeholders, move the HUD and mask out of the rect, add the LRU budget and the activity policy, and add drag-drop forwarding.
- Acceptance: the `/legion:audit-visual` matrix shows no main-UI element hidden under content for popovers, palette, dialogs, toasts, and source drawer open or closed. Ten Interactive tabs stay within the budget, and switching restores scroll. Media pauses on hidden tabs.

**Phase 3: Keyboard parity and default on**
- Add the `KEY` forwarding allow-list, Windows focus return, and IME checks.
- Acceptance: every app shortcut works with focus in content, on both OSes. Then flip the default and update `docs/FEATURES.md`, `docs/TESTING.md`, and `docs/HTML_SECURITY_INVARIANTS.md`.

**Phase 4: Cleanup**
- Delete ViewRight's inspector code in `commands/external.rs` and the hover-based scope logic.
- Keep the iframe adapter for non-Tauri use.
- Acceptance: right-release devtools scan passes with `CONTENT_ONLY_MARKER`, and `pnpm verify` is green.

Safe mode and the CE-5 in-frame editor are not touched in any phase.

## 13. Risks

1. **Z-order regressions** (§6). This is the most visible risk. It is mitigated by hide or placeholder, and blanking is the fallback.
2. **`tauri/unstable` multi-webview APIs** may change across Tauri minor versions. Pin the version and keep the shell helper as the only call site.
3. **WebView2 multi-controller focus and accelerators.** Budget one specialist attempt; it touches OS frameworks.
4. **Forgeable bridge channel.** This is the same trust level as postMessage today. Hold the invariant that the scheme never dispatches commands or touches files.
5. **Memory.** A full webview per document is heavier than an iframe, especially as a separate WebView2 renderer process. The LRU cap bounds it.
6. **Capability scoping mistake** would grant the content webview IPC. The shell registration refuses at startup, so the build fails closed. Keep it that way.
7. **Two adapters drift.** The shared protocol conformance test catches this.
8. **Users expecting DevTools in Safe mode** will not get it. This is deliberate (§1). If it is required, escalate the sub-frame inspection mode to Adrian, because it reverses the RK3 decision.
