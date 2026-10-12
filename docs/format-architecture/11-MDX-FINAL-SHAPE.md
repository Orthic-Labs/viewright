> Historical (2026-08-21). Current state: docs/FEATURES.md.

# ViewRight MDX — Final Shape

**Status:** final implementation authority for MDX
**Date:** 2026-08-21
**Master status:** `10-FULL-FORMAT-CODE-VS-PLAN-GAP-AUDIT.md`
**Primary owners:** `src/documents/mdx/` and the app document/session owner

This document closes MDX-1 from master 10. Master 10 remains status authority; this file fixes
the missing MDX contract and does not reopen Markdown’s PM editor or the HTML architecture.

## 1. Final decision and ownership

MDX is a local source-plus-preview format, not Markdown rich editing with JSX added. The source
text owned by the document/session layer is canonical. The compiled bundle, iframe DOM, runtime
errors, and find state are projections or transient runtime state; none may become save authority.

```text
document/session text
        ↓
MdxSplitPane — source drawer, layout, active find provider
        ↓
MdxPreviewFrame — compile, sandbox iframe, postMessage bridge
        ↓
opaque MDX preview
```

`MdxSplitPane` owns the split/source UX. `MdxPreviewFrame` owns compilation, iframe lifecycle,
preview messaging, compile/runtime error presentation, links, find, and print. The app owns save,
document identity, and revocation of grants recorded for the document. MDX never mounts executable
document code in the app’s React tree and never uses the Markdown ProseMirror model.

## 2. Security boundary

The preview is an opaque-origin iframe with:

```text
sandbox="allow-scripts allow-modals"
```

`allow-same-origin` is forbidden. The frame receives compiler-produced modules through a
session-scoped `postMessage` protocol. Every inbound message is accepted only from the current
iframe window and matching session id.

Compilation happens in the parent, but execution happens only in the frame. The frame CSP permits
the inline bridge, the contained compiled module graph, inline styles, and data images/fonts; it
does not grant network, forms, or a base URI. Imports are relative, readable, supported-extension
files contained below the MDX entry folder. Bare, remote, absolute, escaped-root, oversized, and
unsupported imports fail closed. Local link grants are brokered by the app and revoked by the
document owner on close. External links go through the existing URL/open-external routing.

No MDX capability may add same-origin access, an unrestricted import path, a network fetch path, or
direct access to Tauri/app globals.

## 3. Source and preview behavior

The source drawer is lazy and remains verbatim. The preview iframe remains mounted while the live
MDX pane switches between preview and source, so a source toggle does not recreate the runtime.
Source changes debounce into parent-side compilation; successful bundles are posted to the current
frame. Compile errors render in the parent tree. Runtime errors are surfaced by the guarded bridge.

Find, links, runtime errors, height notifications, and print requests use the session-scoped
`postMessage` protocol. The active find provider is the source editor when the drawer is open and
the preview provider otherwise. Print requests serialize preview content through the parent print
path; they do not call print against the fixed iframe viewport.

There is no MDX rich-edit toolbar, whole-document PM surface, or in-place JSX block editor. The
empty MDX toolbar row was removed; find chrome appears only when a real find surface is active.

## 4. Resource and inactive-runtime policy

The MDX iframe is an explicitly declared heavy runtime:

```text
ResourceKind:   mdx-iframe
DocumentFormat: mdx
owner:          documentPath
mount policy:   intrinsically heavy
```

`MdxPreviewFrame` acquires one census handle for its `documentPath` and releases it on path change
or unmount. Release is idempotent. `App` includes MDX in `formatByPath`; the tab policy retains
the intrinsic heavy cost even after a shelled pane has released its live resources. This prevents
a shelled MDX tab from re-entering the live window as an ordinary-cost tab.

Current inactive policy is resource-bounded MRU:

- active and previous-active panes stay live;
- recent panes compete for `LIVE_TAB_LIMIT`, with MDX weighted as heavy;
- protected/pinned state is never evicted by the window;
- shelling an MDX pane unmounts its iframe and stops its runtime;
- remount recompiles current canonical source and recreates the preview;
- dirty MDX is not granted the generic dirty-shell escape hatch (`dirtyPaneMayShell` remains false).

While mounted, MDX runtime work is allowed; no hidden timer/audio/network suspension contract is
claimed. Close must release iframe resources and all document-owned import grants.

## 5. Acceptance matrix

| Requirement | Current proof | Gate |
|---|---|---|
| Source/session state remains canonical; no PM merge | source ownership and split-pane wiring | automated + source review |
| Executable MDX stays outside app React tree | router boundary + iframe mount | automated + installed |
| Opaque sandbox; no `allow-same-origin` | `MdxSplitPane`/frame tests | installed native gate |
| CSP/import containment and fail-closed errors | compiler/resolver/protocol tests | installed native gate |
| Guarded find, links, runtime errors, and print | protocol/frame tests | installed native gate |
| Preview survives source toggle; source find takes ownership | split-pane tests | PASS |
| Empty toolbar row is absent | split-pane regression test | PASS |
| `mdx-iframe` census acquire/release and heavy attribution | census/frame tests | PASS |
| MDX remains intrinsically heavy after shelling | mixed-tab mount-policy stress test | PASS |
| Close revokes grants and releases runtime | app teardown + lifecycle coverage | installed native gate |
| Active/inactive remount behavior is acceptable | deterministic policy tests | installed native gate |

Native acceptance must cover Mac and Windows installed WebViews: opaque-origin behavior, contained
imports, escaped-root rejection, runtime errors, find, links, print, grant cleanup, and resource
release. Unit/jsdom evidence alone cannot close this gate.

## 6. Explicit exclusions

Do not add:

- MDX into Markdown’s ProseMirror editor or canonical model;
- arbitrary local/remote imports, same-origin privileges, forms, or network access;
- a second global editor/session/draft registry;
- an MDX toolbar populated only to preserve chrome space;
- native MDX execution or a native renderer without a separately approved capability requirement;
- background-runtime suspension heuristics beyond the shared mount policy;
- broad MDX feature expansion before the acceptance matrix and native gate are complete.
