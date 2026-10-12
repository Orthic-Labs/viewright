> Historical (2026-06-28). Current state: docs/FEATURES.md.

# SettingsPanel Audit Decomposition

Generated: 2026-06-28

## Goal

Remove `src/settings/SettingsPanel.tsx` from the audit decomposition findings by extracting existing section components and shared controls without changing Settings UI behavior.

## Architecture

`SettingsPanel.tsx` currently mixes three responsibilities: modal shell/focus trap, section routing, and every settings section implementation. This slice keeps the shell and routing in `SettingsPanel.tsx`, moves presentational controls to `SettingsPanelControls.tsx`, and moves each existing section component into `src/settings/sections/`. No runtime state model, settings schema, update-license flow, or UI copy changes are in scope.

## Visual Plan

```mermaid
flowchart LR
  A["SettingsPanel shell: modal, nav, focus trap"] --> B["ThemeSection"]
  A --> C["TypographySection"]
  A --> D["EditorSection"]
  A --> E["PrivacySection"]
  A --> F["UpdatesSection"]
  A --> G["DiagnosticsSection"]
  A --> H["AboutSection"]
  B --> I["SettingsPanelControls"]
  C --> I
  D --> I
  E --> I
```

## Tech Stack

React 19, TypeScript, Vitest/jsdom, Biome, existing audit `collect-facts`.

## ADR Decision

Decision statement: extract private SettingsPanel section/control components into sibling modules, leaving the public `SettingsPanel` export and all behavior unchanged.

### Product Outcome

Users should see no Settings UI change. The audit should stop flagging `src/settings/SettingsPanel.tsx` as oversized, and focused SettingsPanel tests must continue to pass.

### Context / Forced Trade-Offs

- Current latest audit facts before this ADR: `.audit/2026-06-28T07-43-54-071Z/facts.json`.
- `src/settings/SettingsPanel.tsx` is 914 LOC and appears in `facts.decomposition.oversized`.
- `src/settings/SettingsPanel.test.tsx` is already below threshold and has 20 passing tests.
- The repo intentionally has no GitHub Actions; this slice does not address the missing-CI audit finding.
- This is a pure module extraction, not code splitting or lazy loading. Dynamic import was rejected because the Settings dialog is small, synchronous, and stateful; adding chunk boundaries would not reduce maintenance risk more than ordinary modules.

### Seam Analysis

Current public export surface:

- `SettingsPanel.tsx` exports exactly `SettingsPanel`.
- `SectionId`, `SECTION_TITLES`, `NavItem`, section components, controls, and helper functions are private.

Dependency graph:

- `SettingsPanel.tsx` imports section components only.
- `sections/ThemeSection.tsx` imports `useSettings`, `THEMES`, `themeById`, and shared controls.
- `sections/TypographySection.tsx` imports `useSettings`, `BUNDLED_FONTS`, `FONT_SIZES`, and shared controls.
- `sections/EditorSection.tsx` imports `useSettings` and shared controls.
- `sections/PrivacySection.tsx` imports `useSettings` and shared controls.
- `sections/DiagnosticsSection.tsx` imports diagnostics APIs and `Section`.
- `sections/UpdatesSection.tsx` imports update-license APIs, `openExternal`, and `Section`.
- `sections/AboutSection.tsx` imports `APP_VERSION` and `Section`.
- `SettingsPanelControls.tsx` imports only React types and theme data needed by swatches.

Circular-import rule:

- allowed: `SettingsPanel.tsx -> sections/* -> SettingsPanelControls.tsx`
- forbidden: `sections/* -> SettingsPanel.tsx`
- forbidden: `SettingsPanelControls.tsx -> sections/*`

### Alternatives Considered

- Big-bang decompose all remaining files: rejected for merge and regression risk.
- Keep sections inline and suppress the audit: rejected because the user asked for actual audit-fix progress.
- Dynamic imports/code splitting: rejected because this is not a load-time problem; it would add async UI edges without improving audit ownership.

### Riskiest Assumption

Moving private section/control declarations without rewriting them preserves behavior.

Smallest validation:

```powershell
pnpm exec vitest run src/settings/SettingsPanel.test.tsx --no-file-parallelism --maxWorkers=1 --reporter=dot
pnpm exec tsc --noEmit --pretty false
pnpm lint
node D:/Claude/tools/skills/audit/collect-facts.mjs D:/Claude/viewright
```

### Metrics

- Target file removed from oversized list: `src/settings/SettingsPanel.tsx`.
- No new oversized file under `src/settings/`.
- Zero new TypeScript errors.
- Zero new Biome lint findings.
- `SettingsPanel.test.tsx`: 20/20 tests pass.

### Blast Radius

Files:

- `src/settings/SettingsPanel.tsx`
- `src/settings/SettingsPanelControls.tsx`
- `src/settings/sections/ThemeSection.tsx`
- `src/settings/sections/TypographySection.tsx`
- `src/settings/sections/EditorSection.tsx`
- `src/settings/sections/PrivacySection.tsx`
- `src/settings/sections/DiagnosticsSection.tsx`
- `src/settings/sections/UpdatesSection.tsx`
- `src/settings/sections/AboutSection.tsx`

No persisted settings schema or license storage behavior changes.

### Reversibility / Rollback

Rollback is mechanical: move the extracted private declarations back into `SettingsPanel.tsx`, delete the new modules, and restore imports. If focused tests fail twice after targeted import/type fixes, revert this slice and record `SettingsPanel.tsx` OPEN.

## Implementation Plan

1. Extract shared controls:
   - create `SettingsPanelControls.tsx`
   - move `Section`, `Segmented`, `ThemeSwatch`, `ColorField`, `Chip`
   - run `pnpm exec tsc --noEmit --pretty false`
2. Extract simple sections:
   - `AboutSection`
   - `EditorSection`
   - `PrivacySection`
   - run `pnpm exec tsc --noEmit --pretty false`
3. Extract settings/update sections:
   - `ThemeSection`
   - `TypographySection`
   - `DiagnosticsSection`
   - `UpdatesSection`
   - run `pnpm exec tsc --noEmit --pretty false`
4. Run full slice verification:

```powershell
pnpm exec vitest run src/settings/SettingsPanel.test.tsx --no-file-parallelism --maxWorkers=1 --reporter=dot
pnpm exec tsc --noEmit --pretty false
pnpm lint
node D:/Claude/tools/skills/audit/collect-facts.mjs D:/Claude/viewright
```

5. Check the audit target:

```powershell
$factsPath = "<latest .audit facts.json>"
$facts = Get-Content -Raw $factsPath | ConvertFrom-Json
$oversized = @($facts.decomposition.oversized | ForEach-Object file)
if ($oversized -contains "src/settings/SettingsPanel.tsx") { throw "SettingsPanel still oversized" }
if ($oversized -match "^src/settings/") { throw "A new settings file is oversized" }
```

6. Record residual evidence:
   - latest facts path
   - focused test command result
   - note whether manual/browser Settings smoke was performed; if not, do not claim visual QA.

## Self-Review

- Spec coverage: one target file, exact metric, exact tests, exact rollback.
- Placeholder scan: no TBDs or unspecified code changes.
- Type consistency: module names match file map.
- Visual check: visual shows only the approved extraction.

### Critical Files for Implementation

- `src/settings/SettingsPanel.tsx`
- `src/settings/SettingsPanelControls.tsx`
- `src/settings/sections/UpdatesSection.tsx`
- `src/settings/sections/ThemeSection.tsx`
- `src/settings/SettingsPanel.test.tsx`

## Continuation ADR — Remaining Audit Decomposition

Decision statement: continue the audit cleanup with narrow, ownership-preserving extractions that keep state and behavior in the current owning module, verified after each slice.

### Product Outcome

The product should behave the same while deterministic audit decomposition findings drop. Success is a latest audit facts file with no oversized files left, plus focused tests and type/lint checks for each touched area.

### Alternatives Considered

- Highest-LOC-first refactors: rejected as the default because central app state files carry more regression risk.
- Audit threshold changes or suppressions: rejected because the user asked for a clean audit, not a weaker audit.
- Low-risk leaf extractions first: selected because image/PDF/script/test boundaries can be split without changing public behavior.

### Current File Map

- `src/documents/image/ImageViewer.tsx`: keep image edit state, history, sibling navigation, and event handlers.
- `src/documents/image/ImageViewerShell.tsx`: render the toolbar/stage composition and derive presentational filter/transform strings.
- `src/documents/image/ImageViewerToolbar.tsx`: unchanged toolbar controls.
- `src/documents/image/ImageViewerStage.tsx`: unchanged stage interaction surface.

### Verification

```powershell
pnpm exec tsc --noEmit --pretty false
pnpm lint
pnpm exec vitest run src/documents/image/ImageViewer.test.tsx src/documents/image/ImageViewerToolbar.test.tsx --no-file-parallelism --maxWorkers=1 --reporter=dot
node D:/Claude/tools/skills/audit/collect-facts.mjs D:/Claude/viewright
```

### Critical Files for Implementation

- `src/documents/image/ImageViewer.tsx`
- `src/documents/image/ImageViewerShell.tsx`
- `src/documents/image/ImageViewerStage.tsx`
- `src/documents/image/ImageViewerToolbar.tsx`

## Continuation ADR — TXT And Markdown Editor Decomposition

Decision statement: split the two largest editor files by real ownership seams while preserving their public imports and behavior.

### Completed Splits

TXT source editor:

- `src/documents/txt/TxtEditor.tsx`: render shell and public re-exports.
- `src/documents/txt/sourceFormatting.ts`: source formatting, diagnostics, and exported toolbar helpers.
- `src/documents/txt/sourceTheme.ts`: CodeMirror highlight style and ViewRight theme.
- `src/documents/txt/sourceExtensions.ts`: CodeMirror language, gutter, paste, diagnostics, search-highlight, wrap, and keymap extensions.
- `src/documents/txt/SourceEditorToolbar.tsx`: source toolbar UI.
- `src/documents/txt/sourceEditorTypes.ts`: shared editor/link state types.
- `src/documents/txt/useSourceSearch.ts`: source find/replace provider behavior.
- `src/documents/txt/useTextEditorCommands.ts`: formatting, link, heading, fold, and line-jump commands.
- `src/documents/txt/useCodeMirrorSourceEditor.ts`: CodeMirror mount/reconfigure lifecycle.

Markdown hybrid editor:

- `src/documents/markdown/MarkdownHybridEditor.tsx`: ProseMirror lifecycle shell and search provider.
- `src/documents/markdown/markdownHybridSchema.ts`: ProseMirror schema.
- `src/documents/markdown/markdownHybridMarkdown.ts`: Markdown-to-ProseMirror conversion, serialization, outline, and paste parsing.
- `src/documents/markdown/MarkdownProtectedBlock.tsx`: protected raw-block rendering and node view.
- `src/documents/markdown/markdownHybridDom.ts`: left-edge selection, whole-document paste replacement, and DOM search mappings.

### Verification Evidence

```powershell
pnpm exec tsc --noEmit --pretty false
pnpm exec vitest run src/documents/txt/TxtEditor.test.tsx src/documents/txt/toolbar.test.ts src/documents/txt/sourceSearch.test.tsx src/documents/txt/CodeMirrorSourceEditor.test.tsx --no-file-parallelism --maxWorkers=1 --reporter=dot
pnpm exec vitest run src/documents/markdown/MarkdownHybridEditor.test.tsx src/documents/markdown/MarkdownHybridEditor.behavior.test.tsx --no-file-parallelism --maxWorkers=1 --reporter=dot
pnpm test
node D:/Claude/tools/skills/audit/collect-facts.mjs D:/Claude/viewright
node D:/Claude/tools/skills/audit/audit-verify.mjs --facts D:/Claude/viewright/.audit/2026-06-28T15-23-30-343Z/facts.json
```

Latest deterministic audit facts: `.audit/2026-06-28T15-23-30-343Z/facts.json`.

Result: decomposition findings dropped from 8 to 6. Remaining oversized files are `src/app/Sidebar.tsx`,
`src/app/App.test.tsx`, `src/app/Sidebar.test.tsx`, `src/app/useDocuments.ts`, `src/app/App.tsx`, and
`src/documents/html/HtmlDocument.tsx`.
