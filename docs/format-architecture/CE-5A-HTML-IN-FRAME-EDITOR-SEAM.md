> Historical (2026-08-23). Current state: docs/FEATURES.md.

# CE-5A — HTML in-frame editor focus & lifecycle seam

**Date:** 2026-08-23
**Supersedes:** `HtmlSafeBlockEditor` parent-window `fixed` overlay placement
**Baseline:** `14-CONTINUOUS-RICH-EDITING-AMENDMENT.md` §§6.2.2, 6.3, 6.4, 6.5

This note is the required design gate *before* the CE-5 in-flow spike. It records
the ownership, focus, lifecycle, and teardown contract for mounting one transient
ProseMirror editor inside the Safe iframe's document flow. It is approximately a
page, not a new architecture book.

---

## 1. Security boundary (unchanged)

- **Safe preview:** `sandbox="allow-same-origin"`, NO `allow-scripts`, DOMPurify
  sanitized, strict CSP. Parent may read `iframe.contentDocument` and mount DOM.
  This is exactly what the in-frame editor host needs — no sandbox weakening.
- **Interactive preview:** `allow-scripts`, NO `allow-same-origin`, opaque origin,
  read-only. Editing transitions to Safe mode first.
- Never add `allow-same-origin` to Interactive to simplify editor control.

## 2. Ownership

**Parent React owns:** canonical HTML source, page revision, `BlockDraft`
identity/state, active target identity, `HtmlMutationPlan` commit/inverse history,
authoring-toolbar presentation, properties/prompt presentation.

**Safe-iframe editor controller owns:** one `EditorView`, the iframe DOM host,
iframe-local focus/selection, local PM draft history, selection/formatting snapshot
publication, destroy/restore of the edited target DOM.

Use a narrow imperative controller (the existing `HtmlSafeBlockEditorHandle`
pattern, extended for frame-side mount/destroy). Do **not** use a React portal for
the core editing surface.

## 3. Focus & selection transfer

- Pointer interaction inside the iframe → the iframe `EditorView` owns focus.
- Parent toolbar `mousedown` → `preventDefault` (the existing `toolbarPrimitives`
  `focusSafe` contract), never stealing the iframe PM selection.
- Toolbar command → dispatch against the frame `EditorView`, restore focus.
- Keyboard shortcut inside the iframe → reaches the same command/draft authority.
- Selection change inside the iframe → publishes compact formatting state upward
  for the parent toolbar (already the `onToolbarStateChange` seam).

Must be tested in Chromium browser QA, macOS WKWebView, and Windows WebView2.
Same-origin access does NOT imply identical focus behavior across WebViews.

## 4. iframe generations

- Safe iframe document generation changes → destroy the old EditorView/controller
  before or during handoff; a stale controller must never dispatch into a
  replacement document.
- While a block draft is active, ordinary draft typing must NOT rebuild the safe
  iframe.
- On Done: serialize draft → destroy/hand off editor → commit canonical source once
  → rebuild/reconcile safe iframe from the new canonical revision.
- On Cancel: destroy editor → restore original target or rebuild unchanged
  canonical safe frame → zero canonical writes.
- On page navigation / source replacement / theme change: decide explicitly
  whether the active session survives or is resolved before the generation changes.
  No implicit stale-editor survival.

## 5. CSS

Editor styles must exist inside the iframe document. Install minimal ViewRight
editor CSS through the existing safe-frame styling/theme path or an explicit
parent-injected `<style>` owned by the editor controller. Never rely on
parent-document CSS selectors crossing the iframe boundary.

## 6. Done / Cancel handoff

- Cancel: discard `BlockDraft`, restore the original target, zero source writes,
  zero global history entries.
- Done: serialize the current PM fragment, resolve the target against the current
  canonical revision, plan the smallest safe `HtmlMutationPlan`, commit once,
  record one inverse/global history entry, then rebuild/reconcile the safe preview
  and destroy the transient editor. No pre-commit canonical write.

## 7. Mount technique (CE-5 spike decides)

Choose Option A (`new EditorView({ mount: targetElement })`) or Option B (same-tag
in-flow replacement host preserving authored attributes) from browser fixtures,
not by theory. Same acceptance either way:
same DOM slot, authored styles preserved, selection, IME, clipboard,
growth/reflow moves following content, tag rename live before Done, Cancel
restores original DOM/source, Done creates one bounded mutation/history entry,
interactive scripted mode remains read-only.

## 8. Removals gated on this spike passing (CE-6)

`geometry`/`liveGeometry` props, `fixed` overlay positioning, parent coordinate
translation for editing, editor viewport clamping, the geometry ResizeObserver
loop, and target-occlusion workarounds are removed only after the in-flow path
passes with tests. Bridge behavior needed for target identity, links, scroll, and
non-editor concerns is retained.