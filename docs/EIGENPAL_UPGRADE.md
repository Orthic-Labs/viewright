# DOCX editor upgrades

ViewRight's DOCX editor is `@rightkit/docx-editor`, a RightKit package (awaiting publication). The
EigenPal upstream code it wraps is vendored inside RightKit at
`rightkit/packages/docx-editor/src/upstream/eigenpal-docx-editor-react/`. Its `UPSTREAM.md` records the pinned
upstream version and the ViewRight bridge changes.

This repository no longer vendors the editor. `vendor/docx-editor/`, the re-vendor script and the currency
script are gone. Upgrades happen in RightKit, then the app takes the published `@rightkit/docx-editor`.

## Standing decision

The app stays on the matched 1.9.0 EigenPal set. The successor namespace (`@docx-editor.dev/*`, evaluated
2026-10-17) is not adopted. A move needs a facade that keeps the host seams (`renderToolbar`,
`onEditorViewReady`, `disableFindReplaceShortcuts`, `showOutline`, the host toolbar context), removes raw
ProseMirror coupling from find, and passes DOCX fidelity, bundle, offline build and native checks.
