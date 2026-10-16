# EigenPal vendoring — currency tracking & upgrade procedure

ViewRight's DOCX editor is `@eigenpal/docx-editor-*`, **vendored** at a pinned `1.9.0` version under
`vendor/docx-editor/packages/{core,react,i18n,agents}` and wired in via `pnpm.overrides`
(`file:./vendor/...`) in [`package.json`](../package.json). The React adapter carries a small
ViewRight bridge patch (`DocxHostToolbarContext`, `renderToolbar`, `onEditorViewReady`,
`disableFindReplaceShortcuts`, `showOutline`) so the host app owns toolbar, find, outline, and save
behavior. This doc is the answer to "how do we not fall behind, and how do we upgrade safely."

## Mental model (read this first)

- **Only `core` matters for Word compatibility.** It holds the OOXML parser/serializer, layout
  engine, and ProseMirror schema. `react` is the adapter we drive; `i18n`/`agents` are noise for us
  (`agents` is never imported, `i18n` only transitively).
- **EigenPal versions every package in lockstep** — a release bumps all packages to the same number.
  So we adopt the **matched set**, never `core` alone. This also means there's no version-skew risk:
  the prebuilt `react` dist always matches its `core`.
- **The npm tarballs ship prebuilt `dist/`.** Adopting an upstream fix starts by re-pulling the matched
  tarballs, **not rebuilding from source**. The ViewRight React bridge must then be preserved or
  re-applied before the vendored tree is accepted.
- **Vendoring is a developer-build-time property.** End users get a compiled Tauri app with EigenPal
  baked into the JS bundle; they never install or update EigenPal. Every EigenPal change reaches
  users only through an app release you ship. The reason to vendor is a reproducible/offline *dev
  build*, not anything user-facing.

## How we detect "we're behind"

The `pnpm.overrides → file:` pin **blinds Dependabot/Renovate** (they track registry ranges, but the
override masks the registry). So detection is custom:

| Where | What runs | Effect |
|---|---|---|
| **On-demand** | [`check-eigenpal-currency.mjs`](../scripts/check-eigenpal-currency.mjs) | Compares vendored legacy `core` + `react` against npm `latest`, and reports the official successor namespace. It never changes the vendor. |

Detection is scripted; **adoption is a deliberate human action.** We never auto-bump the OOXML
engine the app ships.

Run it yourself anytime:

```bash
node scripts/check-eigenpal-currency.mjs          # human summary
node scripts/check-eigenpal-currency.mjs --json   # machine JSON
node scripts/check-eigenpal-currency.mjs --check   # exit 1 if behind (gating)
```

The registry successor is now `@docx-editor.dev/core` + `@docx-editor.dev/react`, currently
`2.7.0` (checked 2026-08-21). Core and React are Apache-2.0; `@docx-editor.dev/pro` and
`@docx-editor.dev/editor-api` are separately commercial/evaluation products. The script reports successor
versions for migration planning, but `--check` gates only the legacy vendored line.

We retain the matched vendored `1.9.0` set for now. A successor migration is allowed only after
the public facade preserves ViewRight's host seams, raw ProseMirror coupling is removed, and
fidelity, bundle, offline-build, and native acceptance evidence is green. Do not migrate merely
because a newer namespace exists.

## How we upgrade (the matched-set re-vendor)

```bash
# 1. See the plan (changes nothing)
node scripts/re-vendor-eigenpal.mjs <version>            # or: latest

# 2. Adopt the matched set (replaces vendor/docx-editor/packages/*)
node scripts/re-vendor-eigenpal.mjs <version> --apply

# 3. Relink + verify
pnpm install        # refresh the file: links + lockfile
pnpm test           # guard tests below must stay green

# 4. Human gate — do NOT skip
#    - read vendor/docx-editor/packages/core/CHANGELOG.md for parser/serializer/layout changes
#    - open a real Word doc in the app: confirm round-trip, tables/images/headers, and find
```

The re-vendor script pulls every package into staging via `npm pack`, verifies prebuilt `dist/` plus
required ViewRight React bridge surface, then replaces the matched set transactionally. Validation
failure leaves current vendor untouched; replacement failure rolls back every package. If bridge
validation fails, port the bridge patch onto new adapter first, then rerun script or update overlay
process.

## Guard tests (the safety net that makes upgrades cheap)

[`src/documents/docx/vendor-upgrade-guard.test.ts`](../src/documents/docx/vendor-upgrade-guard.test.ts)
fails loud on the only two ways a bump silently breaks us:

1. **Dropped/renamed public props.** Our integration depends on `renderToolbar`,
   `onEditorViewReady`, `disableFindReplaceShortcuts`, `showOutline`. They're optional props, so a
   removal wouldn't trip the type checker — the test asserts they survive a bump.
2. **Un-deduped ProseMirror.** `docxFind.ts` attaches a plugin to the vendor editor's live view and
   relies on **one shared** `prosemirror-view/-state/-model` instance. If a bump pins a version
   outside ViewRight's range, pnpm installs a second copy and find decorations silently no-op. The
   test asserts a single resolved version of each in `pnpm-lock.yaml`.

[`docx-adapter-boundary.test.ts`](../src/documents/docx/docx-adapter-boundary.test.ts) additionally
asserts the vendor's default toolbar stays out of the active adapter and ViewRight's toolbar/open
flow stays ours.

## The standing decision

Keep the **vendored** model (reproducible/offline dev builds, license-pinned) **plus** the detection
+ re-vendor mechanism above — rather than switching to a registry `^1.x` dependency. The registry
path would make fixes land on `pnpm update` but forfeits offline-reproducible builds, which is the
reason ViewRight vendors in the first place. With detection automated and adoption one command +
guard-tested, the vendored model now has the upgrade adoptability the registry path was wanted for,
without the trade-off.

## Successor evaluation (2026-10-17)

`@docx-editor.dev/{core,react,i18n}` 2.31.0 (Apache-2.0) is the same upstream (`github.com/eigenpal/docx-editor`) renamed; `@eigenpal/*` is frozen at 1.9.0 and `react` is deprecated. `agents` is a placeholder; ViewRight doesn't use it.

Decision: not now. The jump is a major version; ViewRight's host seams (`DocxHostToolbarContext`, `renderToolbar`, `onEditorViewReady`, `disableFindReplaceShortcuts`, `showOutline`) come from the vendored React bridge (`vendor/docx-editor/packages/react/src/viewright.ts`) and their presence in 2.31.0 is unverified; `docxFind.ts` still couples to raw ProseMirror.

Gates for a migration branch: facade in `src/documents/docx/eigenpalReact.ts` importing from the package with all five seams; raw ProseMirror removed from `docxFind.ts`; `pnpm verify:docx-fidelity` and `pnpm verify:vendor` green on 2.31.0; DOCX journeys (open/edit/save/round-trip, toolbar, find/replace, outline, fonts) green; bundle-size evidence; offline build and native smoke. First cheap step: pack `@docx-editor.dev/react@2.31.0` and diff its exports against `viewright.ts`. `scripts/re-vendor-eigenpal.mjs` and `scripts/check-eigenpal-currency.mjs` still use the `@eigenpal/*` names.
