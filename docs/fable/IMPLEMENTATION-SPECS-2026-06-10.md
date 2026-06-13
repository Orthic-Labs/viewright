# ViewRight — Implementation Specs (gap-fillers for the audit)

*Created 2026-06-10. Updated 2026-06-13 — corrected Source Serif 4 status (kept as option, not removed); updated test count baseline. Closes the four areas [APP-AUDIT-2026-06-10.md](APP-AUDIT-2026-06-10.md) identified but did not spec: retheme, session restore, PDF polish, cross-document find. Written from source reads; identifiers are real. Each section is implementable cold in a fresh session.*

---

## 1. RETHEME TO LOCKED SPEC

**Policy:** keep all non-default theme presets as alt themes; only the two defaults (`viewright-night`, `viewright-paper`) move to the locked spec. CSS variable *names* (`--copper` etc.) are kept — only values change — to avoid a repo-wide class rename; semantics live in the theme tokens.

### A. `src/settings/themes.ts`

`viewright-night` tokens (lines 31–42) →
```ts
tokens: {
  ink: "#111722", panel: "#1A2030", panel2: "#2D3037", paper: "#F4EFE7",
  muted: "#A39A91", muted2: "#857D76", line: "#2D3037",
  primary: "#3B82F6", primaryHi: "#60A5FA", secondary: "#64B5F6",
  chrome: "#0B0F18", chrome2: "#111722", chromePaper: "#F4EFE7",
  chromeMuted: "#A39A91", chromeMuted2: "#6B6560", chromeLine: "#1E2535", chromeHover: "#1A2030",
},
```

`viewright-paper` tokens (lines 80–90) →
```ts
tokens: {
  ink: "#F7F3EC", panel: "#FFFDF8", panel2: "#EDE8DF", paper: "#211C18",
  muted: "#6E665F", muted2: "#8A837C", line: "#E2DAD1",
  primary: "#0066F1", primaryHi: "#0052C2", secondary: "#1A6ED4",
  chrome: "#1B2540", chrome2: "#243050", chromePaper: "#F7F3EC",
  chromeMuted: "#BFC9D4", chromeMuted2: "#8895A5", chromeLine: "rgba(247, 243, 236, 0.16)", chromeHover: "#253558",
},
```

*(panel/panel2/muted2/chrome values are interpolations consistent with the locked anchors — Adrian eyeballs the result; the spec anchors themselves are exact.)*

### B. `src/settings/fonts.ts` — `BUNDLED_FONTS` (lines 10–16)

New defaults first, old fonts kept as user options:
```ts
export const BUNDLED_FONTS: BundledFont[] = [
  { id: "sentient", name: "Sentient", stack: "'Sentient', Georgia, serif", kind: "serif" },
  { id: "newsreader", name: "Newsreader", stack: "'Newsreader', Georgia, serif", kind: "serif" },
  { id: "switzer", name: "Switzer", stack: "'Switzer', system-ui, sans-serif", kind: "sans" },
  { id: "inter", name: "Inter", stack: "'Inter', system-ui, sans-serif", kind: "sans" },
  { id: "geist", name: "Geist", stack: "'Geist', system-ui, sans-serif", kind: "sans" },
  { id: "spline-sans-mono", name: "Spline Sans Mono", stack: "'Spline Sans Mono', ui-monospace, monospace", kind: "mono" },
  { id: "jetbrains", name: "JetBrains Mono", stack: "'JetBrains Mono', ui-monospace, monospace", kind: "mono" },
];
```

### C. `src/settings/settings.tsx`

- `DEFAULTS.fontFamily: "source-serif"` → `"sentient"`.
- Extend the `brandDefaultMigrated` guard (lines 51–58): also migrate `fontFamily == null || "source-serif"` → `"sentient"` when `brandDefaultMigrated !== true`; set the flag. Users who explicitly chose Source Serif (flag already true) are untouched. *(Note: Source Serif 4 is **kept** in `BUNDLED_FONTS` as a user option — `src/settings/fonts.ts` retains it. It is no longer the default but remains selectable. Do not remove it.)*

### D. `src/styles/index.css`

- `@theme` block (lines 6–21): `--font-sans` → `"Switzer", system-ui, sans-serif`; `--font-serif` → `"Sentient", Georgia, serif`; `--font-mono` → `"Spline Sans Mono", ui-monospace, monospace`; `--app-font` → Switzer; `--doc-font` → Sentient.
- Replace the `@font-face` set (lines 24–58): add Sentient (normal + italic variable), Switzer (variable), Spline Sans Mono (variable); keep Newsreader/Inter/Geist/JetBrains faces for the options list. All `font-display: swap` (mono: `block`).
- `:root` fallback tokens (lines 61–104): update every value (+ `-rgb` triplets) to the new `viewright-paper` set — notably `--ink #f7f3ec / 247 243 236`, `--panel #fffdf8`, `--paper #211c18 / 33 28 24`, `--muted #6e665f`, `--line #e2dad1`, `--copper #0066f1 / 0 102 241`, `--copper-hi #0052c2`, `--accent-2 #1a6ed4`.
- The `@theme inline` Tailwind aliases keep their names; no change.

### E. Fonts to bundle → `public/fonts/`

| File | Source | License |
|---|---|---|
| `Sentient-Variable.woff2` | Added by Codex 2026-06-11 from a public webfont mirror after the prior patch referenced a missing file | Temporary: replace with the official Fontshare offline kit before public release |
| `Switzer-Variable.woff2` | Added by Codex 2026-06-11 from Fontshare CSS endpoint (`Switzer` 400 webfont; browser synthesizes other weights) | Temporary: replace with the official Fontshare variable/offline kit before public release |
| `SplineSansMono-Variable.woff2` | Added by Codex 2026-06-11 from Google Fonts CSS2 Latin variable WOFF2 | OFL |

### F. Shell fixes

- [index.html:7](../../index.html) preload: `JetBrainsMono-Variable.woff2` → `SplineSansMono-Variable.woff2`.
- [index.html:16](../../index.html) boot bg fallback `#f7f4ee` → `#f7f3ec`; spinner `#8a8070` (lines 33–34) → `#6e665f`.
- `boot.js` theme-id→bg map: `viewright-paper` → `#f7f3ec`, `viewright-night` → `#111722` (verify the map exists there before editing).
- Wordmark [Sidebar.tsx:191](../../src/app/Sidebar.tsx): `text-accent2` → `text-copper` (primary accent = blue). [SettingsPanel.tsx:419](../../src/settings/SettingsPanel.tsx) already uses `text-copper` — correct once values swap.

### G. Tests that will break

`themes.test.ts` hex assertions; SettingsPanel default-font assertions (`source-serif`→`sentient`); wordmark `text-accent2` string-contains; any `#f7f4ee` literal. Regression net: `pnpm vitest run` — **current baseline is 287/287 (57 files)** as of 2026-06-12 (the 246 baseline here was pre-remediation; `state.md` is the live source). The Fontshare offline-kit replacement (§1.E) is a tracked release gate: replace temporary `public/fonts/` mirrors with the official Sentient + Switzer variable WOFF2 downloads before public release.

---

## 2. SESSION RESTORE (file-backed tabs) ✅ done by mimo 2026-06-11; settings gap fixed by Codex 2026-06-11

**Historical traced behavior:** the session persistence and recent-token flow described here predated the `vr.session.*` namespace migration and `grantKnownFileToken` / `grant_known_file_token` rename. Verify the current flow in `useDocumentRuntimeEffects.ts`, `bridge.ts`, and `commands/dialogs.rs` before implementing against this plan.

**Decision: persist in SQLite, not localStorage** — paths live with the other persisted data, and restore reuses the one-shot `known:` token gateway instead of adding a path-accepting open command (no new security surface).

### Steps

1. **Migration** — new `session_tabs (sort_order INTEGER, path TEXT, active INTEGER)`; wire as a third `execute_batch` in `Db::init` ([persistence.rs](../../src-tauri/src/persistence.rs)) (or, better, take this moment to add the migration-version table the audit recommends).
2. **Db methods** — `save_session(&[(&str, bool)])` (DELETE-all + ordered INSERTs), `load_session() -> Vec<(String, bool)>`, `clear_session()`.
3. **Commands** — new `commands/session.rs`: `save_session` (filters each path through `broker.require_existing_file` before storing), `load_session` (maps rows through `broker.register_known_stored_path` → returns `(token, active)` pairs, silently skipping missing files), `clear_session`. Register in `lib.rs` invoke_handler + `commands/mod.rs`.
4. **Settings** — `restoreSession: boolean` (default `true`) in the Settings interface + DEFAULTS; toggle row in SettingsPanel matching existing toggle patterns. ✅ fixed by Codex 2026-06-11
5. **Bridge** — `saveSession(tabs: Array<[string, boolean]>)`, `loadSession()`, `clearSession()` with the standard `inTauri()` guards.
6. **Persist effect** — extend the existing effect: keep untitled→localStorage behavior; when `settings.restoreSession`, also `void saveSession(openDocs.filter(d => !isUntitled(d.path)).map(d => [d.path, d.path === activePath]))`. Thread `settings` into `RuntimeEffectsDeps`. ✅ fixed by Codex 2026-06-11; `restoreSession:false` clears the SQLite session and skips file-backed saves.
7. **Restore effect** — after the untitled restore block: `loadSession()` → for each `(token, active)`: `grantKnownFileToken(token)` (null = missing → count for toast) → `open(path)` (reuses all existing load/view-state/recents logic) → `activate(sessionActive)`. Toast `"N session file(s) not found"` via the existing toast system. Hydration flag ordering unchanged. ✅ fixed by Codex 2026-06-11 for the opt-out path.

### Tests

Rust: ordered save/load round-trip, save-replaces-previous, clear, empty-DB. TS added/updated by Codex: SettingsPanel persists `restoreSession:false`; App bridge mocks cover session save/load/clear; full app suite passes. Native dogfood status 2026-06-11: current release exe/installer builds with `pnpm build:exe`; real local Markdown/PDF fixtures persisted to `session_tabs`, no-arg relaunch restored the file-backed session with the PDF active, and screenshot evidence is at `.cache/dogfood/native-relaunch-session.png`. Remaining deleted-file/opt-out/opt-back-in relaunch variants are deeper regression scenarios, not open implementation blockers for the fable app-polish batch.

---

## 3. PDF POLISH (audit correction: chrome already exists)

Source pass disproved the audit's P0: zoom −/+/fit-width/fit-page ([PdfToolbar.tsx:74–79](../../src/documents/pdf/PdfToolbar.tsx), `applyFit` + ResizeObserver [PdfViewer.tsx:181–209](../../src/documents/pdf/PdfViewer.tsx)), page-jump with shake validation ([PdfViewer.tsx:381–393](../../src/documents/pdf/PdfViewer.tsx), [PdfToolbar.tsx:57–71](../../src/documents/pdf/PdfToolbar.tsx)), outline panel ([PdfOutline.tsx](../../src/documents/pdf/PdfOutline.tsx), `getOutline()` PdfViewer.tsx:151, `goToDest` 367–379), and password prompt (`task.onPassword` PdfViewer.tsx:124–140 + [PdfPasswordPrompt.tsx](../../src/documents/pdf/PdfPasswordPrompt.tsx)) are all shipped.

**Only two real gaps:**

1. **Keyboard zoom inside the PDF pane** — extend the existing keydown effect ([PdfViewer.tsx:409–422](../../src/documents/pdf/PdfViewer.tsx)): `Ctrl/Cmd + =/+` → `zoom(0.15)`, `Ctrl/Cmd + -` → `zoom(-0.15)`, `Ctrl/Cmd + 0` → `setFitMode("width")`; add `zoom`/`setFitMode` to the dep array. ✅ done by mimo 2026-06-11; ✅ fixed by Codex 2026-06-11 to scope the listener to the active PDF pane only.
2. **Editable zoom-% input** — replace the static `%` span ([PdfToolbar.tsx:75](../../src/documents/pdf/PdfToolbar.tsx)) with a number input; new `scaleDraft` state + `commitScaleDraft` in PdfViewer (clamp to `ZOOM_MIN/ZOOM_MAX` from [pdfShared.ts:6–7](../../src/documents/pdf/pdfShared.ts), commit on Enter/blur); three new PdfToolbar props (`scaleDraft`, `onScaleDraftChange`, `onCommitScaleDraft`). ✅ done by mimo 2026-06-11

---

## 4. CROSS-DOCUMENT FIND ✅ done by mimo 2026-06-11; navigation bugs fixed by Codex 2026-06-11

**Leverage point:** `useSearchController`'s `providers` ref already maps every warm tab's path → `SearchProvider` ([useSearchController.tsx:16–33](../../src/app/useSearchController.tsx)); warm = everything except docx/image (`WARMABLE`, [App.tsx:124–125](../../src/app/App.tsx)).

### Design
- **Protocol extension** ([types.ts:160–171](../../src/documents/types.ts)): optional `seek?(matchIndex: number): void` on `SearchProvider`. Implement in `usePdfSearch` (`setActiveIdx` clamp), markdown provider, html bridge (`{type:"vr:seek", index}` postMessage + handler in [htmlBridgeScript.ts](../../src/documents/html/htmlBridgeScript.ts)); docx = no-op.
- **New `src/app/useCrossDocSearch.ts`** — `buildCrossDocProvider(providers, openDocs, activate)` returns a synthetic `SearchProvider`: `find` fans out across providers in tab order building a flat `CrossDocMatch[] {path, displayName, docIndex, matchIndexWithinDoc, globalIndex}`; `next`/`prev` wrap modulo total and `_navigateTo` = `activate(path)` + `provider.seek(matchIndexWithinDoc)` (keep-alive tabs mean no remount, seek lands immediately); `close()` closes all sub-providers. `canReplace: false`.
- **Controller** — add `scope: "current" | "all"` state; `effectiveProvider = scope === "all" && providers.size >= 2 ? buildCrossDocProvider(...) : searchProvider`; `useSearchController` gains `openDocs` + `activate` params (call site [App.tsx:92](../../src/app/App.tsx)). ✅ fixed by Codex 2026-06-11 so the all-tabs provider includes the active tab and scope toggling does not close the FindBar.
- **FindBar** — `scope`/`onScopeChange` props + an `all` toggle button (`aria-pressed`); existing `X / Y` counter works unchanged for aggregate totals; `skippedTabs?: string[]` footnote for cold docx tabs ("N DOCX tabs not searched — open to include"). Result-list panel is v2; the tab highlight makes cross-tab jumps visible.

### Tests
Aggregate count = sum across 3 PDFs; next past last match of tab 1 activates tab 2 and seeks 0; docx in pool → footnote + excluded count; scope toggle back to `current` resets and closes sub-providers; single-doc find regression on tab switch; `seek(0)` idempotent; zero-match doc skipped in navigation; unit test for `buildCrossDocProvider` with mocked providers. ✅ Codex added regression coverage for active-tab inclusion and fallback navigation when providers do not implement `seek()`.
