# ViewRight — Option A ("arm the inspect picker") — Implementation Plan for Review

> ## ⛔ OUTCOME: SPIKE DECLINED + REVERTED (2026-06-06)
> Built and tested on a real run. **It's janky — do not revive without rethinking.** Two failures observed:
> 1. **Wrong target.** Driving CDP on VR's own webview, `open_devtools()` attaches DevTools to the **app shell** (`127.0.0.1:1422/index.html` — VR's React root), not the user's page (which lives in an opaque-origin iframe). The Elements panel shows VR's DOM, not theirs.
> 2. **Sticky state.** `Overlay.setInspectMode(searchForNode)` arms the page picker, but nothing ever resets it to `none` — so the inspect overlay **stays stuck on after DevTools is closed**, intercepting hovers/clicks on the page.
>
> This is exactly the §6b "STOP" case. Reverted in the commit after `274daeb`: `arm_inspect` (Rust command + CDP helpers), the `webview2-com`/`windows` direct deps, the `armInspect` bridge fn, and the menu wiring are all removed. **"Inspect" is back to plain `openDevtools()`** (clean detached DevTools, no sticky picker). The clean dev loop = **View source** (right-click → editable source jump, disk pages) + **DevTools** (F12 / Inspect → real Chromium inspector; navigate to the iframe node). A *proper* in-page picker that selects on the user's page and jumps to editable source is the **Option B** native inspector (multi-month) — see `CDP_OPTIONS.md`. The implementation below is kept only as a record of what was tried.

**Reviewer ask:** validate this approach + code before we build. **Scope: Option A ONLY.** Option B (a native in-app inspector) is explicitly out of scope — do not propose it.

**Date:** 2026-06-05 · **Platform:** Windows-first (WebView2 / Chromium). mac/Linux = WebKit, no CDP — A degrades to "open inspector, no armed picker" there; that's acceptable.

> **Codex review incorporated 2026-06-05.** (1) Use `CallDevToolsProtocolMethod` — the Rust Win32 binding has **no** `Async` suffix (that's the .NET name). (2) **Chain** the CDP calls — issue the next only after the previous completes (MS docs: dispatched in order, may *process* out of order otherwise). (3) **F12 is unchanged** — it stays the source-drawer toggle; only the HTML context-menu *Inspect* arms the picker (browser parity: right-click Inspect picks, F12 opens DevTools). Ctrl+Shift+C for picker mode is a possible later add. (4) Prefer Wry's `WebViewExtWindows::webview()` as the most direct `ICoreWebView2` accessor. (5) The **spike is the real gate** — if app-side `setInspectMode` does not make the detached DevTools select the picked node, we do **not** ship "armed picker, no auto-select" as parity; we stop at the current F12-DevTools + View-source loop. Version pinning confirmed correct: `webview2-com 0.38.2`, `windows 0.61.3`.

---

## 1. What we're building (and why it's small)

ViewRight is a Tauri 2 + WebView2 desktop document app. Its HTML preview is a sandboxed iframe.

**Today:** "Open DevTools" (F12 / "Inspect" menu) calls Tauri's `WebviewWindow::open_devtools()` → opens the **detached** Chromium DevTools window, but lands you at `<html>`. You then hunt for your element.

**Goal of Option A:** make "Inspect" behave like a browser's right-click → Inspect — DevTools opens **and the element-picker is armed** (hover highlights, click selects the node in the Elements panel). Nothing more. No docked panel, no DOM tree we render, no source-jump for localhost. Chromium renders the entire inspector; we just *arm the picker*.

The whole feature is: fire **one** CDP method — `Overlay.setInspectMode` — at the WebView2, via its public protocol bridge.

---

## 2. THE ONE QUESTION THAT MATTERS (please weigh in)

WebView2 exposes the public CDP bridge: `ICoreWebView2::CallDevToolsProtocolMethodAsync(method, paramsJson, handler)`. No `--remote-debugging-port`, no security hole. We call it from Rust via `window.with_webview(...)` → `ICoreWebView2`.

**The crux:** CDP events route to the *client that enabled the domain*. When **we** fire `Overlay.setInspectMode` on **our** `CallDevToolsProtocolMethodAsync` channel, the resulting `Overlay.inspectNodeRequested` (the pick) is delivered to **our** channel — **not** to the separately-connected detached DevTools front-end. So the open Elements panel may **not** auto-select the picked node.

In a real browser, the DevTools front-end arms `setInspectMode` on **its own** connection and handles the pick itself — which is why selection "just works" there.

**Question for the reviewer:**
1. On WebView2, does `setInspectMode` issued via `CallDevToolsProtocolMethodAsync` drive the **already-open** DevTools Elements panel selection, or only our private channel?
2. If only our channel: is there a supported way to make the **front-end's own** inspect mode arm (so it handles selection), short of building our own UI? (e.g. a WebView2 API, a front-end-targeted CDP method, a documented host hook.)
3. If there is genuinely no clean way: which fallback (§5) is least-bad?

This is a runtime question no static review fully settles — we'll spike it — but a second opinion on (2)/(3) and on the COM/version correctness (§4) is worth a lot before we sink build time.

---

## 3. Files touched (small)

| File | Change |
|---|---|
| `src-tauri/Cargo.toml` | add `webview2-com` + `windows` deps, **pinned to wry's versions** (see §4) |
| `src-tauri/src/commands/external.rs` | new `arm_inspect(window)` command (Windows impl + non-Windows fallback to `open_devtools`) |
| `src-tauri/src/lib.rs` | register `arm_inspect` in `invoke_handler!` |
| `src/state/bridge.ts` | add `armInspect()` wrapper |
| `src/documents/html/HtmlDocument.tsx` | HTML context-menu "Inspect" item → `armInspect()` instead of `openDevtools()` |

**`useGlobalShortcuts.ts` is NOT touched** — F12 keeps its current behavior (HTML → toggle the editable source drawer; other formats → `openDevtools()`). Browser parity = right-click *Inspect* picks; F12 opens DevTools. `open_devtools` stays the plain fallback (md/pdf/non-html, non-Windows, and any `arm_inspect` rejection).

---

## 4. Intended code (pending spike — review for correctness)

### 4a. Cargo.toml — version pinning is the footgun

`with_webview()` returns `tauri::webview::PlatformWebview`; on Windows `.controller()` yields an `ICoreWebView2Controller` from **wry's** `webview2-com`/`windows` bindings. If our direct deps don't **exactly** match wry's versions, the `ICoreWebView2` types won't unify and it won't compile (or worse, mismatch). Pin to whatever `cargo tree -i webview2-com` / `-i windows` report for this tree (expected ≈ `webview2-com 0.38`, `windows 0.61` — **verify, don't trust this number**):

```toml
[target.'cfg(windows)'.dependencies]
winreg = "0.56"
webview2-com = "=0.38.2"   # MUST equal wry's; verify via `cargo tree -i webview2-com`
windows = { version = "=0.61.3", features = ["Win32_Foundation"] }  # MUST equal wry's
```

### 4b. `external.rs` — the command (chained calls, correct binding name)

```rust
/// Open DevTools AND arm the element-picker (Overlay.setInspectMode) so the next click selects the
/// node — browser-style right-click→Inspect. Windows/WebView2 only; elsewhere just opens devtools.
#[tauri::command]
pub fn arm_inspect(window: tauri::WebviewWindow) -> Result<(), String> {
    window.open_devtools(); // detached Chromium DevTools (tauri `devtools` feature, all builds)

    #[cfg(target_os = "windows")]
    window
        .with_webview(|webview| {
            // with_webview runs this on the UI/STA thread — required for WebView2 calls.
            // Resolve ICoreWebView2 via the most direct accessor that compiles against the pinned
            // bindings — the spike confirms which:
            //   A) tauri PlatformWebview:  webview.controller().CoreWebView2()
            //   B) wry WebViewExtWindows:  webview.webview()   // returns ICoreWebView2 directly
            if let Ok(core) = unsafe { webview.controller().CoreWebView2() } {
                arm_inspect_cdp(core);
            }
        })
        .map_err(|e| e.to_string())?;

    Ok(())
}

/// Chain the CDP calls: issue the NEXT only after the PREVIOUS completes. MS docs say CDP calls are
/// dispatched in order but may be *processed* out of order if not awaited — so we drive them from the
/// completion handler, not fire-and-forget. Sequence: DOM.enable → Overlay.enable → setInspectMode.
#[cfg(target_os = "windows")]
fn arm_inspect_cdp(core: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2) {
    const STEPS: &[(&str, &str)] = &[
        ("DOM.enable", "{}"),
        ("Overlay.enable", "{}"),
        (
            "Overlay.setInspectMode",
            r#"{"mode":"searchForNode","highlightConfig":{"showInfo":true,"showStyles":true,"contentColor":{"r":111,"g":168,"b":220,"a":0.66},"paddingColor":{"r":147,"g":196,"b":125,"a":0.55},"marginColor":{"r":246,"g":178,"b":107,"a":0.66}}}"#,
        ),
    ];
    fire_cdp_step(core, STEPS, 0);
}

#[cfg(target_os = "windows")]
fn fire_cdp_step(
    core: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2,
    steps: &'static [(&'static str, &'static str)],
    i: usize,
) {
    use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
    use windows::core::{HSTRING, PCWSTR};

    let Some((method, params)) = steps.get(i) else { return };
    let m = HSTRING::from(*method);
    let p = HSTRING::from(*params);
    let core_next = core.clone();
    // On completion, fire the next step in the chain.
    let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |_hr, _json| {
        fire_cdp_step(core_next.clone(), steps, i + 1);
        Ok(())
    }));
    unsafe {
        // NOTE: binding is `CallDevToolsProtocolMethod` (NO `Async` — that's the .NET name).
        let _ = core.CallDevToolsProtocolMethod(PCWSTR(m.as_ptr()), PCWSTR(p.as_ptr()), &handler);
    }
}
```

> Bits the spike confirms: exact `CallDevToolsProtocolMethodCompletedHandler::create` closure signature (expected `|hresult: HRESULT, result_json: PCWSTR| -> windows::core::Result<()>`); that `m`/`p` (`HSTRING`) only need to live until `CallDevToolsProtocolMethod` returns (WebView2 copies the param strings synchronously) — the chained-handler design keeps them in scope anyway; and which `ICoreWebView2` accessor (A vs B above) compiles against `webview2-com 0.38.2` / `windows 0.61.3`.

### 4c. `lib.rs`

Add `commands::arm_inspect,` to the `tauri::generate_handler![ ... ]` list.

### 4d. `bridge.ts`

```ts
/** Open DevTools with the element-picker armed (browser right-click→Inspect parity). Falls back to a
 *  plain devtools open on non-Windows / any rejection. */
export async function armInspect(): Promise<void> {
  if (!inTauri()) return;
  try {
    await invoke("arm_inspect");
  } catch {
    await openDevtools(); // never leave the user with nothing
  }
}
```

### 4e. `HtmlDocument.tsx` (context menu only)

- HTML context-menu "Inspect" item: `void armInspect();` (was `openDevtools()`).
- **`useGlobalShortcuts.ts` is NOT changed.** F12 keeps toggling the source drawer on HTML; `openDevtools()` for other formats stays as-is.

---

## 5. Fallbacks if §2 says "selection won't drive the open panel"

In severity order, least-bad first:

- **A1 — arm before open.** Issue `setInspectMode`, *then* `open_devtools()`. If the front-end adopts the already-armed inspect state on attach, selection works. (Cheap to try; first spike branch.)
  - **Ready-patch (apply if the test is outcome C):** in `external.rs::arm_inspect`, move `window.open_devtools();` from the top to *after* the `with_webview(...)` block, so the CDP `setInspectMode` is armed on the page before the DevTools front-end attaches. One-line reorder; no other change. Then rebuild + retest. If still C, the two-client model genuinely can't drive panel selection → STOP per §6b.
- **A2 — ~~accept "armed picker, no auto-select"~~ → REJECTED per Codex.** We do not ship a half-measure as parity. If selection doesn't work, stop (see gate below), don't dress up the armed-but-not-selecting state as "browser-like."
- **A3 — listen + highlight only.** We subscribe to `Overlay.inspectNodeRequested` on our channel and `Overlay.highlightNode` the result. Gives a persistent highlight of the picked element even if the panel doesn't select. Small; no UI.
- **A4 — native context-menu inspect (disk only).** For the disk-HTML preview (same-origin srcdoc) we currently override the context menu with VR's own. We could add a "Inspect element" item that, on click, opens devtools and uses the bridge-known selector — but selecting in the panel still hits the §2 wall, so this mostly restacks the same problem. Listed for completeness; probably skip.

**Note:** localhost already works via WebView2's **native** right-click → Inspect (the user confirmed it selects the element). Option A is really about giving the **disk** preview that same parity without losing VR's custom menu — and, secondarily, arming the picker so a single click selects.

---

## 6. Out of scope (do not propose)

- A docked/native inspector, DOM-tree panel, styles panel, live-edit UI (that's Option B — declined).
- Element → **editable source** jump for localhost (Option B differentiator — declined).
- macOS/Linux WebKit inspector backend (separate effort; A degrades gracefully there).

---

## 6b. Ship/kill gate (Codex — the real decision point)

The spike's only job is to answer §2 empirically:
- **Selection works** (app-side `setInspectMode` makes the detached DevTools select the picked node) → **ship Option A.**
- **Selection does NOT work** → **stop.** Keep the current F12-DevTools + View-source loop. Do **not** ship "armed picker, no auto-select." No half-measure.

---

## 7. Test plan

- **Rust:** unit-assert the `setInspectMode` params JSON is valid + the method-name strings; the command is a thin COM call so behavior is verified by dogfood, not unit tests.
- **Dogfood matrix (manual, via `/qa` then user):** disk HTML right-click→Inspect (picker armed? click selects?); localhost URL same; F12 on HTML vs md (md still plain devtools); non-Windows build still compiles (cfg fallback to `open_devtools`).
- **Gate:** `cargo fmt --check` + `cargo clippy` + `pnpm build` + `pnpm vitest run` green before commit.
