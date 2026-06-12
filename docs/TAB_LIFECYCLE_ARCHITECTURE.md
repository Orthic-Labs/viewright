# ViewRight — Tab Lifecycle & Scroll Persistence Architecture (v2)

Status: IMPLEMENTED architecture note. Earlier proposal details remain below as history.
Diagnostics moved to its own deliverable: `docs/DIAGNOSTICS_SURFACE.md`.

## Problem & hard requirement

Earlier builds mounted only the active document; switching tabs unmounted the old viewer and remounted
the target. For HTML this rebuilt the sandboxed iframe (re-ran scripts, scroll -> top) and for every
format risked losing reader position. Per Adrian: *a reader is useless if scroll isn't maintained.*

The current implementation is intentionally keep-alive first: each open document gets a stable
`tabKey`, App renders all open panes, inactive panes are hidden with `visibility:hidden`, and global
viewer handlers are gated by an explicit `active` prop. This preserves scroll/editor/iframe state during
normal tab switches while still letting active-only registrations (menu/save/find) remain scoped.

## IMPLEMENTED (2026-06-12): all-open-tab keep-alive + active-scoped handlers

- **All open tabs stay MOUNTED** → switching does not rebuild iframes, source editors, PDF viewers, image
  state, or DOCX surfaces. Panes use a stable `doc.tabKey` rather than `doc.path`, so image sibling paging
  can replace the document path without remounting the whole pane.
- App renders one scroll pane per mounted tab (`hidden` inactive); only the active pane owns the shared
  scroll ref + wheel handlers. Per-doc wiring (view/text/html-session/callbacks); save/menu/pdf
  registrations gated to the active pane.
- **Find providers are path-scoped** (`useSearchController.registerSearchProvider(path, provider)`); the
  live provider is the active tab's, re-selected on switch — no remount needed. Tested.
- **Inactive panes do not own app-wide shortcuts/events.** HTML reload/toggle-source/select-all and image
  Delete/Arrow sibling paging handlers return early unless their pane is active.
- Deferred: memory-pressure dogfood and any future heavy-tab cap. The implementation currently favors
  preserving reader state over offloading.

## Precedent — how the closest tools do it (researched 2026-06)

- **Obsidian** (closest peer — md reader/editor): **deferred views** (since 1.7.2) — a tab is not rendered
  until first made visible, then it stays loaded. I.e. **lazy-load, then keep in memory**; no aggressive
  offload of visited tabs.
- **VS Code:** splits by cost. **Text editors** keep their model in memory with scroll/cursor preserved
  per tab, always (text is cheap). **Webviews/iframes** (≈ our HTML interactive preview, PDF, DOCX) are
  **destroyed when hidden and their scroll persisted + restored** (`getState`/`setState`); holding them
  in memory (`retainContextWhenHidden`) is documented as "high memory overhead, use sparingly."

**Takeaway:** keep the cheap stuff mounted (native scroll); for the expensive iframe/PDF use
**persist-scroll-and-restore (= Phase 1)** rather than holding it in memory. The elaborate LRU + time
eviction below is NOT what these tools do and is deferred until real memory pressure is observed.

## Decision (simplified, precedent-backed): persist-scroll first; keep cheap tabs mounted; defer LRU

1. **Phase 1 — durable per-tab scroll (persist + restore), default-on.** Guarantees scroll is restored on
   tab return for every format, even when the viewer was unmounted. **Primary mechanism for the heavy
   iframe/PDF/DOCX** (the VS Code webview pattern). Low risk — keeps the current mount-one model.
2. **Keep cheap tabs mounted + lazy-load.** text / md / html-source are cheap → mount on first view and
   keep mounted (Obsidian/VS-Code-text), so switching among them never rebuilds. Requires path-scoped
   Find providers (multiple cheap viewers mounted).
3. **Optional, off by default — keep the last 1–2 HEAVY tabs "warm"** (= `retainContextWhenHidden`), only
   if instant heavy-tab switching is wanted. NOT a general LRU/eviction subsystem.
4. **Deferred until real memory pressure:** the full LRU cache + time-based eviction + K_heavy gauge
   (documented below for completeness) — only build it if a heavy-tab memory problem is actually seen.

## (Deferred) ship in 3 phases — the original LRU design, kept for reference only

The two concerns (scroll loss vs refresh) are **decoupled**. Scroll persistence does NOT require keeping
tabs mounted. So we ship the safe, high-value layer first and gate the risky one behind a flag.

| Phase | Delivers | Risk | Flag |
|---|---|---|---|
| **1. Durable view-state** | Scroll ALWAYS restored on tab switch (and app restart for file-backed), every format, even offloaded tabs. **Satisfies the hard requirement on its own.** Keeps the current mount-one model → zero memory/search-provider change. | Low | none (default on) |
| **2. LRU keep-alive** | No refresh when switching among the K warmest tabs (instant, iframe/scroll/animation preserved). | Med | `settings.tabKeepAlive` (default ON after bake) |
| **3. Time eviction + tuning** | Idle warm tabs offload after T to cap memory; expose K/T. | Low | `settings.tabKeepAlive*` |

Phase 1 alone fixes Adrian's stated blocker. Phases 2–3 are pure latency/refresh polish and can bake
behind a flag without risking the reader's core promise.

---

## Phase 1 — Durable per-tab view state (the non-negotiable)

- App-level `viewStateStore: Ref<Map<path, ViewStateV1>>` (ref so writes don't re-render) + a debounced
  persist mirror. **Versioned schema** (see "Schema evolution") so format changes never break old data.
- `ViewStateV1 = { v: 1; scrollTop?: number; html?: { scrollY: number; activePage?: string }; pdf?: {...};
  source?: { scrollTop: number; anchor?: number } }`.
- Each viewer reports scroll up via `onViewState(path, partial)` (debounced ~150 ms, rAF-coalesced).
  HTML already reports `scrollY` from the iframe bridge — **lift that ref out of `HtmlDocument` into the
  store** (today it's component-local and dies on unmount; that is the bug).
- File-backed docs ALSO persist to DB `view_meta` (already partially wired) → scroll survives app restart.
- On (re)mount each viewer reads its initial state from the store and restores scroll on first paint
  (the existing `initialViewState` prop pattern, extended to HTML).
- **This alone restores scroll for the current mount-one model — no keep-alive, no search-provider change.**

### Phase-1 scope precision (don't re-implement what exists)

- **txt/source** already round-trips scroll/selection via `initialViewState` + `onViewStateChange`
  (`TxtEditor`). **pdf** already persists page/zoom/fit via `onPdfViewState`. Phase 1 only ADDS:
  (a) lift HTML `scrollY` from `HtmlDocument` into the store, and (b) capture the md-preview OUTER scroll
  (`#vr-main-content` `onContentScroll`) per path. Reuse the existing wiring for txt/pdf — do not rebuild it.
- **`scrollYRef` coupling (Risk Inversion P1):** `HtmlDocument.scrollYRef` is ALSO used for its
  live-rebuild restore (CSS hot-apply + source-edit rebuilds). The store becomes the single source of
  truth; the local ref mirrors it, so live-rebuild restore keeps working unchanged.
- **Phase-1 tests:** store round-trips a ViewState; `HtmlDocument` restores `scrollY` from
  `initialViewState` on mount; switching away+back lands within ±8 px (per format).

### HTML scroll-restore timing (P0 — the #1 real-world failure mode)

Restoring `scrollY` on a FRESHLY-rebuilt iframe (tab switch back, or live rebuild) races content layout:
the document re-runs scripts and its height grows asynchronously, so a single rAF `scrollTo` lands at the
top or short. The restore must:
- **Retry until the document height stabilizes** (poll `scrollHeight` across a bounded number of frames —
  reuse the existing `watchDocumentSwap` cap pattern, ~120 frames max — and stop once two successive
  measurements match or the target is reachable).
- **Clamp the target** to `[0, scrollHeight - clientHeight]`; if still unresolved after the cap, fall back
  to top (never throw, never land mid-air).
- This logic lives in the iframe bridge's restore path (it already injects a rAF `scrollTo`; upgrade it to
  the stabilize-then-restore loop).

### Phase-1 success metrics & instrumentation (was: "no metrics")

- `telemetry.event("tab.restore", { format, restored: boolean, dyMs })` on every activation: did we have
  a stored scroll and did the viewer land within ±8 px of it. Target: **restore rate ≥ 99%** across
  formats over a dogfly session. A miss logs the format + reason.
- Manual acceptance: open a long md/html/pdf, scroll to middle, switch away + back → lands within a few px.

---

## Phase 2 — LRU keep-alive mount cache (behind `tabKeepAlive`)

- `mountedPaths`: the K most-recently-*activated* paths, always including `activePath`. K default 4;
  **heavy formats (pdf/docx) use a separate `K_heavy = 2`** counted independently so PDF.js/DOCX workers
  can't pile up.
- Render the mounted set, hiding inactive panes with `visibility:hidden` plus `pointer-events:none` so
  React **preserves** state (DOM, iframe, scroll) without triggering WebView2's `srcdoc` reload behavior
  on `display:none` → visible transitions. Switching among warm tabs never remounts → no refresh.
- Activating a path outside `mountedPaths` adds it (LRU-evict least-recently-active beyond K/K_heavy); it
  remounts once and restores scroll from Phase 1's store.

### Phase-2 search/Find provider rework (the jury's #1 correctness risk)

Today: only the active tab is mounted → only it registers a provider; unmount tears it down. With >1
mounted we make registration **path-scoped and active-selected**, so Find never depends on remount:

- `registerSearchProvider(path, provider | null)` → App holds `Map<path, SearchProvider>`.
- Each mounted viewer registers its OWN path's provider on mount, passes `null`/unregisters on unmount
  (unchanged lifecycle, just keyed by path).
- The LIVE provider that `FindBar`/Ctrl+F uses = `providers.get(activePath)`, recomputed on active change
  (a `useMemo`/effect on `activePath`), NOT on remount.
- `findBar` + `onRequestFind` are passed only to the pane where `path === activePath`.

**Test matrix (was: "vague 'unit test Ctrl+F'"):** for each of {md, html, pdf, docx, txt}:
1. Ctrl+F works on a freshly-opened tab.
2. Switch to a second warm tab, Ctrl+F works there; switch back, Ctrl+F still works (no remount).
3. Re-activate an OFFLOADED tab → it remounts, restores scroll, Ctrl+F works.
4. Close the active warm tab → provider falls back to the new active; Find still works.

### Phase-2 per-tab scroll container

The single `#vr-main-content` becomes per-`TabPane`: each mounted doc owns its own scroll context (so
outer-scroll formats — md preview — scroll independently). Shared chrome (Toolbar, DocActionBar, FindBar,
zoom HUD, encoding notice) stays bound to the active doc.

---

## Phase 3 — Time eviction + memory monitoring (the jury's "silent failure" risk)

- A mounted-but-inactive pane idle > T (default 5 min, via `lastActiveAt` per path) is dropped from
  `mountedPaths` and offloaded; its ViewState persists, so re-activation remounts + restores.
- **Memory monitoring (was: "no monitoring / silent failure"):** maintain a live gauge of mounted heavy
  viewers; on every mount/evict emit `telemetry.event("tab.mounted", { warm, heavy, evicted })`. If
  `heavy > K_heavy` ever (should be impossible), log a loud `telemetry.error`. Optionally surface the
  warm/heavy count in Settings → Diagnostics.
- K, K_heavy, T exposed as advanced settings; defaults chosen so a typical session never offloads mid-use.

---

## Schema evolution (was: "ViewState changes break persisted scroll")

- `ViewStateV1` carries `v: 1`. The store reader **ignores entries whose `v` it doesn't understand**
  (treat as "no saved scroll" → land at top, never crash) and writes only the current version.
- DB `view_meta` is already an opaque JSON string owned by the renderer; bumping `v` is backward-safe
  because unknown shapes are ignored, not parsed strictly.
- A `migrate(old) → ViewStateV1 | null` hook is the single place future versions add upgrades.

## Rollout & reversibility

- Phase 1 ships default-on (no flag) — it only ADDS restore behavior to the existing model.
- Phase 2 ships behind `settings.tabKeepAlive` (default OFF during bake). Turning it off instantly
  reverts to mount-one (Phase 1 scroll still works).
- Phase 3 only changes eviction timing; safe to tune live.

### Phase-2 flip runbook (go/no-go to enable `tabKeepAlive` by default)

Enable only when ALL hold over a real dogfood session:
1. The 4×5 Find test matrix is green.
2. `tab.restore` rate ≥ 99% across formats (Phase-1 metric).
3. The mounted-heavy gauge NEVER breaches `K_heavy` (no `tab.mounted` breach error logged).
4. No new `telemetry.error` entries attributable to keep-alive over the session.
If any fails, keep the flag OFF and fix; mount-one + Phase-1 scroll remain the shipped behavior.

## Full risk table

| Risk | Mitigation |
|---|---|
| Search-provider regression | Path-scoped provider map + active selection; the 4×5 test matrix above. |
| Memory growth with heavy tabs | `K_heavy=2` independent cap + time eviction + a mounted-heavy gauge that logs on breach. |
| Multiple scroll containers vs one | Per-TabPane scroll; verify md-preview find placement + zoom HUD still target active. |
| Persisted scroll data breaks on schema change | `v`-tagged ViewState; unknown version ignored, never throws. |
| Big-bang regression | 3 phases, Phase 2 flag-gated, each independently revertible. |
| Offloaded heavy HTML re-runs intro animation on return | Accepted: scroll IS restored (the promise); only long-idle offloaded pages re-animate. Warm tabs never do. |
