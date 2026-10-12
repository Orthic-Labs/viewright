> Historical (2026-07-16). Current state: PENDING.md.

# ViewRight — Pre-Launch Pressure Test

**Date:** 2026-07-16
**Scope:** Performance, Security, Lifecycle, Feature Set, Design/UX
**Method:** Static read-only audit of `src/` (React/TS) and `src-tauri/src/` (Rust), cross-checked
against `docs/FEATURES.md`, `docs/ARCHITECTURE.md`, and `state.md`. High-severity claims
were re-verified by direct source reads.

**Verdict:** The app is unusually well-architected for a local-first Tauri app — the capability-broker
pattern is real, the HTML sandbox is two-tiered and correct, classic vuln classes (command injection,
path traversal, unsafe deserialization) are absent, and the documented feature matrix matches the
code. **However, there are 3 release-blocking correctness bugs (all in lifecycle) and a cluster of
medium issues that should be fixed or explicitly accepted before going live today.**

Severity scale: **BLOCKER** (broken core behavior on a normal path) > **HIGH** > **MEDIUM** > **LOW**.

---

## 1. Lifecycle — BLOCKERS

### 1.1 [BLOCKER] File-backed session restore is silently broken (token vs path mismatch)
- **`src-tauri/src/persistence.rs:250`** — `save_session` stores `(&str, bool)` as `(path, active)` into `session_tabs(path TEXT, …)`.
- **`src-tauri/src/persistence.rs:261`** — `load_session` returns `Vec<(String, bool)>` = `(path, active)`.
- **`src/app/useDocumentRuntimeEffects.ts:147`** — destructures the tuple as `[token, active]` and calls `await grantKnownFileToken(token)` with the **path string**.
- `grant_known_file_token` looks the argument up in the `known_tokens` map. That map is keyed by
  opaque one-shot tokens minted at *recent-list* time, **not** by path. So the lookup fails for every
  entry → `restored: null` → `fileMissing++` → toast "N session file(s) not found".
- **Effect:** With "Restore session" ON, every previously-open file tab fails to come back after a
  relaunch. This is the headline session-restore feature and it appears to be a no-op on a normal path.
- **Fix:** Either store/return the actual known-file token (minted at save time), or change the
  restore path to re-grant by path via the broker. Add a test that saves a session, relaunches the
  in-memory broker, and asserts `loadSession` + `grantKnownFileToken` resolves.

### 1.2 [BLOCKER] PDF fully reloads on every view-state commit (effect dep array bug)
- **`src/documents/pdf/usePdfDocumentLoader.ts:153`** — dependency array is:
  ```ts
  [url, slotRefs.current.clear, setScale, visibleRef.current.clear, setRotation,
   setFitMode, setCurrent, restoredRef, reportReadyRef, pdfRef,
   renderedRef.current.forEach, initialView?.scale, renderedRef.current.clear,
   initialView?.rotation, initialView?.fit]
  ```
- The effect body calls `slotRefs.current.clear()`, `renderedRef.current.clear()`,
  `visibleRef.current.clear()` and destroys the pdf.js doc on **every** re-run.
- `slotRefs.current.clear` / `renderedRef.current.forEach` / `renderedRef.current.clear` are
  *function references* evaluated at render — unstable and meaningless as deps.
- `initialView?.scale/rotation/fit` is a **new object each render** whenever view state is committed
  upward (debounced `onViewState` feedback). So scrolling/zoom/rotate that reports state back causes
  the **entire PDF to tear down and re-fetch** on every commit → visible reload flash + wasted WASM.
- **Fix:** Freeze `initialView` (or destructure only the primitive fields), remove the ref-method
  identities from the deps, and guard the teardown so it only runs on real `url` change.

### 1.3 [HIGH] Multi-file "Open with" from Explorer only opens the first file
- **`src-tauri/src/app_lifecycle.rs:16`** — `argv.into_iter().skip(1).find(|a| !a.starts_with('-'))`
  handles only the **first** non-flag argument. NSIS / OS "Open with" can pass several paths.
- **Effect:** Selecting 5 files → only 1 tab opens. Real, common desktop workflow.
- **Fix:** Iterate all `!starts_with('-')` args, grant + emit each (batch into one `open-files` event).

---

## 2. Lifecycle — MEDIUM / LOW

| ID | Sev | Location | Issue |
|----|-----|----------|-------|
| 2.1 | MED | `src-tauri/src/setup_recovery.rs:134` (`load_setup_recovery`) | One deleted file in the upgrade snapshot makes the whole command error → recovery skipped for **all** docs. Should skip-and-continue per entry. |
| 2.2 | MED | `src/app/useDocumentRuntimeEffects.ts:71` + `useDocumentLoader.ts:91` | File-backed **txt** drafts are pruned at launch and only restored inside `open()`. Ungraceful shutdown (crash/force-kill/OS updater) loses txt unsaved edits. Notepad-style close-guard doesn't cover kill. |
| 2.3 | MED | `src/state/updateLicense.ts:125` (`deviceIdReadyPromise`) | A rejected (timeout) device-id promise is cached permanently; all future activation/check calls fail until reload. No reset on failure. |
| 2.4 | LOW | `src-tauri/src/path_broker.rs:14` (`WRITE_TARGET_RING_CAP=8`) | Save-as/duplicate on a target written 9+ ops ago is denied (`BrokerDenied`) → lost save. |
| 2.5 | LOW | `src-tauri/src/commands/document_io.rs:67,84` | `record_write_target` error swallowed (`let _ =`). Successful save not entered in re-grant ring → later save-as denied. |
| 2.6 | LOW | `src-tauri/src/documents.rs` `write_binary_with_backup` | Orphaned `.vr-bak-<oldpid>` dotfiles accumulate in the working dir after a crash (pid-scoped name). |
| 2.7 | LOW | `src/app/useReadyShow.ts:74` + `tauri.conf.json` (`visible:false`) | Window stays hidden forever if the installer's second-instance `restore-setup` launch never fires (no timeout fallback to force-show). |
| 2.8 | LOW | `src-tauri/src/documents.rs:30-36` | `.expect()` on `shared/document_formats.tsv` parse → hard crash if the TSV drifts. |
| 2.9 | LOW | `src-tauri/src/persistence.rs:view_state()` | `.unwrap_or_default()` on any error masks real read failures → silent view-state reset. |
| 2.10 | LOW | `src-tauri/src/persistence.rs:open()` | Corrupt DB silently falls back to in-memory → recents/pins/session don't persist for the whole session (only an `eprintln`). Data-loss trap on a flaky mount. |

---

## 3. Security — MEDIUM / LOW (architecture is sound; see notes)

### 3.1 [MEDIUM] `open_linked_document(from: None)` grants read authority to ANY existing file
- **`src-tauri/src/commands/dialogs.rs:151-175`** — when `from` is absent, the command skips the
  authority check and calls `broker.grant_existing_file_path(target)` directly. Justified by UX
  (Open-URL dialog / clipboard paste = same trust as native open dialog), but it is a
  **renderer-reachable arbitrary-read-grant primitive**.
- **Coupling risk:** its safety depends *entirely* on the interactive HTML sandbox never reaching
  IPC. If that sandbox regresses (any `allow-same-origin` slip), a malicious opened HTML file can
  invoke `open_linked_document(from: null, target: "C:\\Users\\...\\.ssh\\id_rsa")` and read it via a
  stream token.
- **Action:** Treat "interactive iframe cannot reach `window.__TAURI__`" as a hard invariant. Add a
  regression test that asserts the interactive preview **cannot** invoke `open_linked_document`.

### 3.2 [MEDIUM] Interactive HTML CSP `connect-src http: https:` allows content exfiltration
- **`src/documents/html/htmlInteractive.ts:140`** — an opened (possibly malicious) HTML file in
  interactive mode can POST its own contents (or session data) to any host. Opaque origin stops it
  reading *other* origins' cookies, but `connect-src` is open. For a "local-first, no telemetry" app
  this is a real exfil channel.
- **Action:** Consider gating interactive mode's network egress, or warn the user when opening
  untrusted HTML interactively. Safe mode already pins `default-src 'none'`.

### 3.3 [MEDIUM] License activation token can land in `localStorage`
- **`src/state/updateLicense.ts:156-178`** — `sdkStorage.get/set` fall back to **renderer-readable
  `localStorage`** whenever the keyring write/read fails or in browser/QA builds. The `activationToken`
  is Bearer auth for the update API. A page script in the webview can read it.
- **Action:** Make the localStorage fallback write only a non-credential marker, never the token; or
  scope it so it cannot contain `activationToken`/`signedToken`.

### 3.4 [LOW] `open_devtools` exposed and enabled in release builds
- **`src-tauri/src/commands/external.rs:24`** + `lib.rs` handler — devtools available in shipped
  builds. A compromised main webview could open it and inspect stream tokens / keyring-derived state.
  Unusual for a local-first shipped app; remove from release capabilities.

### 3.5 [LOW] Path broker symlink TOCTOU not pinned
- **`src-tauri/src/path_broker.rs:73-79`** — `grant_normalized` stores the path without re-canonicalizing
  at use; a symlink swap between grant and read is theoretically possible (single-user local-first →
  low severity). Sibling-image listing is correctly symlink-guarded; the core read path is not pinned.

**Verified ABSENT:** command injection (all fs ops are library calls; `mspaint`/`explorer` use
arg-passing, not a shell), path traversal in read/write (canonicalize + broker set-membership),
unsafe deserialization (only `serde_json`/`JSON.parse` at OS-keyring trust level). License raw key
never flows on update checks (only `activationToken`/`signedToken` as Bearer). Good separation.

---

## 4. Performance — MEDIUM / LOW

| ID | Sev | Location | Issue |
|----|-----|----------|-------|
| 4.1 | HIGH-class | `src/app/App.tsx:240` + `DocumentRouterTable.tsx:93` | **All N open tabs stay mounted forever** with no cap/LRU eviction. N large PDFs/markdowns = N heavy subtrees resident. Biggest memory surface. (`renderedPaths` lazy-first-render helps launch but never evicts.) |
| 4.2 | MED | `src/documents/pdf/PdfViewer.tsx:294-310` | No hysteresis between page mount/unmount at the 150% `IntersectionObserver` boundary → render/cancel churn on fast scroll (wasted CPU/jank). |
| 4.3 | MED | `src/documents/image/FabricTextOverlay.tsx:36` + `nativeImageEdit.ts:130-152` | 24MP+ Fabric canvas + up to 3 decoded bitmaps resident during export; `wrapText`/`measureText` run synchronously on the main thread (no OffscreenCanvas/worker). Blocks UI on large exports. |
| 4.4 | MED | `src/documents/image/FabricTextOverlay.tsx:23-30,88` | Per-pointer-move `object:moving` → React state commit; no `requestAnimationFrame` throttle while dragging a text box. |
| 4.5 | MED | `src/documents/markdown/MarkdownEditor.tsx` (dispatchTransaction) | `pmDocToMarkdown` serializes the **entire doc** to markdown on every keystroke (un-debounced). Per-keystroke main-thread cost on large docs. |
| 4.6 | MED | `src/documents/markdown/MermaidBlock.tsx:92-128,47-56` | Serial render queue re-`initialize`s + re-renders every diagram on theme toggle; editing a diagram re-renders fully each change (no debounce on `[code, theme]`). |
| 4.7 | MED | `src/documents/markdown/MarkdownView.tsx:30-44` | Full `parseToTree`+`buildBlocks`+footnotes+slugs on every 150ms debounced change, main-thread, no web-worker. |
| 4.8 | MED | `src-tauri/src/lib.rs:175-200` (`webview_idle`) | Suspend only on `Focused(false)`/`Resized`; a window occluded/backgrounded-but-visible (not minimized, not unfocused) never suspends → renderer stays awake. |
| 4.9 | LOW | `src-tauri/src/webview_idle.rs:77-83` | `TrySuspend` failure only `eprintln`s — no retry/backoff. |
| 4.10 | LOW-MED | `src/app/useDocumentTabs.ts:60-66` | `editsRef[path]` text buffers may persist after close if the close path skips `writeEdits` delete (full file contents held in memory). |

**Strengths:** PDF thumbnails properly windowed; pdf.js worker/WASM lazy; Shiki LRU-bounded (64);
image export has a 50MP hard cap; suspend generation-guard prevents stale suspends; Fabric canvas
disposed on unmount; `renderedPaths`/`boundRegisterRef`/`htmlPropsCacheRef`/`mdxGrantsRef` all evicted
on tab close.

---

## 5. Feature Set — PASS (matches docs)

Verified against `docs/FEATURES.md`. **No stubbed or broken features found.** Every "Built" claim is
backed by working code:

- **Find/Replace:** cross-document search (`useCrossDocSearch.ts`), match-case/whole-word toggles,
  replace in source (CodeMirror) + DOCX (ProseMirror `docxFind.ts`) — all present and wired.
- **Markdown export:** HTML + plain text (`exportMarkdown.ts`) in command palette.
- **Image editing:** crop/rotate/flip/adjust/resize/text overlay/export all implemented end-to-end.
- **DOCX:** save/save-as write real DOCX bytes; read-only extracted-text fallback present.
- **PDF:** password prompt, print, thumbnails, outline — all present.
- **MDX:** sandboxed preview renders components live (not a markdown fallback); editing source-owned
  as documented.
- **Command palette + shortcut help:** present and consistent.

**Minor notes (not doc gaps):** MDX in-preview reload affordance intentionally unwired; document
reading font is hardcoded to Sentient (no UI to change it); DOCX remains experimental for complex
real-world Word files (documented caveat, not a bug).

---

## 6. Design / UX / Accessibility — MEDIUM / LOW

### 6.1 [MEDIUM] MDX preview ignores dark mode (hardcoded light palette)
- **`src/documents/mdx/MdxPreviewFrame.tsx:85-99`** — static `<style>` with literal hex
  (e.g. `color:#2d2923`, `background:#eee8da`). On "ViewRight Night"/"Ink & Copper" it is a glaring
  white panel inside a dark app. Contrast with `HtmlViewer.tsx:191` which calls `applyHtmlThemeStyle`
  on `themeKey` change.
- **Fix:** Re-apply theme tokens like the HTML preview, or swap to `var(--doc-*)` tokens.

### 6.2 [MEDIUM] Live/Web URL preview is hard white
- **`src/documents/web/LivePreviewPane.tsx:30,58`** — `bg-white` on the iframe and device-frame
  chrome. Cross-origin page itself is out of app control (acceptable), but the device-frame backdrop
  should be themed (`bg-panel`), not always white.

### 6.3 [LOW] FindBar has no `aria-live`
- **`src/app/FindBar.tsx`** — match count `N / M` updates are not announced; screen-reader users
  won't hear results change. Add `role="status"` / `aria-live="polite"` to the count.

### 6.4 [LOW] Image text-overlay default white
- **`src/documents/image/ImageViewer.tsx:207`** — default `color:"#ffffff"` on the text overlay is
  invisible on light photos and is not theme/auto-contrast aware.

### 6.5 [LOW] Toast danger color ignores dark theme
- **`src/app/ToastViewport.tsx:9,20`** — `#b3402a` literal (light danger) is used even on the 4 dark
  presets (`danger: #E05050`). Visible but inconsistent.

### 6.6 [LOW] No shell-level ErrorBoundary
- `DocumentRouter` wraps each pane (good — no blank panes), but there is no top-level boundary around
  `<App>`. A shell throw (e.g. missing settings context) would blank the WebView2. Low risk but cheap
  to add.

### 6.7 [LOW] PDF error text uses `text-red-700` literal
- **`src/documents/pdf/PdfViewerBody.tsx:98`** — ignores `--danger` token (cosmetic inconsistency
  with the rest of the app).

**Strengths:** skip link, shared focus trap restoring focus, `role="dialog"`/`aria-modal` modals,
focus-visible rings, `prefers-reduced-motion` handling, `aria-live` toasts with `role="alert"` on
errors, per-pane themed error surfaces, thoughtful DOCX blank-render fallback, fully offline bundled
fonts (no CDN). Layout (sidebar collapse, empty state, viewport-safe menus) is consistent.

---

## 7. Prioritized Pre-Launch Checklist

**Must fix before going live today (blockers / high):**
1. **1.1** Fix session-restore token/path mismatch (feature is currently broken).
2. **1.2** Fix PDF `usePdfDocumentLoader` effect deps (full reload on every zoom/scroll commit).
3. **1.3** Handle all files in `on_second_instance` (multi-file Open with).

**Should fix (medium):**
4. 2.1 skip-and-continue in upgrade recovery (one dead file nukes all recovery).
5. 2.2 / 2.3 txt draft loss on ungraceful shutdown; deviceId promise poison-on-timeout.
6. 3.1 / 3.2 lock down `open_linked_document(from:None)` + interactive CSP egress (add a regression
   test that the interactive iframe cannot reach IPC).
7. 3.3 stop storing the activation token in `localStorage`.
8. 4.1 add a tab eviction/LRU cap for keep-alive panes.
9. 6.1 theme the MDX preview (dark-mode white-flash).

**Nice to have (low):**
10. 3.4 remove `open_devtools` from release capabilities.
11. 4.3–4.7 main-thread heavy work (image export, markdown serialize, mermaid) — offload/throttle.
12. 6.3–6.7 a11y/theme polish (FindBar aria-live, overlay color, shell ErrorBoundary).

---

## 8. What's Genuinely Solid (don't regress)

- Capability-broker file authority (no generic "grant any path" command; purpose-scoped grants).
- Two-tier HTML sandbox: safe mode (`allow-same-origin` + DOMPurify + `default-src 'none'`) and
  interactive mode (opaque origin via `sandbox="allow-scripts"` without `allow-same-origin`).
- No command injection, path traversal, or unsafe deserialization in the Rust/TS boundary.
- License raw key isolated from update checks; keyring-backed token storage.
- Crash-safe atomic saves (`temp + sync_all + rename + .vr-bak`).
- Documented feature matrix matches the implementation — no vaporware.
- Robust per-pane error surfaces + fallbacks (DOCX blank-render, PDF password, network last-known-good).
- Offline-only bundled fonts; themed chrome; strong a11y scaffolding.
