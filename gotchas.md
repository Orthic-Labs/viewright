# Gotchas

## Native window resize

- Wry owns WebView2 controller & `WRY_WEBVIEW` child-host geometry. Do not add controller `SetBounds`, child `SetWindowPos`, public `set_size`, or delayed resize retries on top of Wry's `WM_SIZE` handler.
- Delayed retries make maximize/minimize feel slow & create competing geometry writers without fixing compositor ownership.
- Keep only one inactive document paint-warm. Warming every open Markdown/HTML pane makes resize settlement reflow every document & can block titlebar IPC for seconds.
- Do not call WebView2 `TrySuspend` while its controller remains visible. WebView2 requires `IsVisible=false`; invalid suspend/resume traffic can starve normal resize work.
- Set `WEBVIEW2_DEFAULT_BACKGROUND_COLOR` before controller creation to prevent white native pixels during first/transition frames. Runtime background updates do not replace this startup setting.
- `IsZoomed` proves only top-level HWND state. It does not prove child WebView geometry or visible pixels.
- `PrintWindow` forces off-screen rendering & can hide stale DWM composition. Use desktop capture for visible acceptance.
- Maximize acceptance must compare native client size, WebView bounds & `innerWidth * devicePixelRatio`, then inspect real screen edges at 150% DPI.
- Tauri background strings must be hex. Convert computed CSS `rgb(...)`/`rgba(...)` values to RGBA tuples before `setBackgroundColor`.
- A passing harness must first fail against a known stale-bounds build; otherwise its oracle is unproven.
- Build guards may redirect Cargo output. Install only path reported by completed build, then compare its hash with installed EXE.
- JS viewport, Win32 rectangles & desktop capture may run under different DPI-awareness contexts. Compare raw controller/host bounds before multiplying by DPR.

## Markdown paste

- Commit `50e7afa9` replaced plain-text paste with regex-only HTML conversion. Clipboard tags carrying attributes (`<p dir=...>`, headings, lists, tables) bypassed exact-tag regexes & were inserted as raw HTML.
- Prefer clipboard plain text only when it contains actual Markdown syntax; multiline text alone is not proof of Markdown.
- Parse rich clipboard HTML as DOM. Never use tag regexes as an HTML-to-Markdown parser.
- Test complete clipboard documents with `html/body`, fragment comments, attributes, nested formatting, lists & tables—not only exact `<p>` fixtures.
- ProseMirror block source ranges describe the parsed snapshot & can become stale after a local edit. Validate each local patch against the editor's full serialization; otherwise an add-then-delete can look reverted while the core remains dirty.
