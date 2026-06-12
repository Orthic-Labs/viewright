# DOCX Editor Fork — Implementation & Verification

Audience: an adversarial reviewer (Codex) signing off before the author looks. Written to be falsifiable — every claim has a reproduce command. Read the "Known limitations / NOT done" and "Adversarial self-review" sections first; they list what is *not* covered so nothing is hidden.

Repo: `github.com/adrdsouza/viewright` · App: Tauri 2 (Rust + WebView2) + React 18 + Vite 5 · Date: 2026-05-22

---

## 1. What this is

ViewRight embeds **`@eigenpal/docx-editor-react`** (ProseMirror-based OOXML editor, Apache-2.0) for round-trip `.docx` editing. Its toolbar / menus / dialogs shipped with **hardcoded white + slate colors** that ignored ViewRight's theme system, so in any theme the editor chrome rendered white ("docx all white incl bar").

Fix: **fork the editor and re-theme every surface to read CSS variables**, then supply the full variable palette computed from the active app theme. The editor *chrome* now follows light/dark. The document *paper page* stays white by design (§7.3).

---

## 2. Why external CSS overrides could not fix it (root cause)

Three prior attempts failed (overriding `.bg-white`, then `.ep-root`, then enumerating 11 utility classes). Root cause:

- The chrome used **inline literal colors** (`style={{ background: '#fff' }}`) — inline styles beat any external stylesheet rule regardless of specificity / `!important` reach on the element's own inline declaration in several cases, and are unmaintainable to chase.
- It used **arbitrary-value Tailwind classes** like `bg-[#f1f5f9]` (the toolbar pill) that a fixed enumeration of named utilities (`.bg-slate-100`, etc.) never covers.

The only correct fix is to change the colors **at source** so they reference variables. Hence the fork.

---

## 3. The fork

- Cloned to `vendor/docx-editor` (a Bun monorepo). **License: Apache-2.0** — `vendor/docx-editor/LICENSE` and per-package `LICENSE` present. Permissive; satisfies the "no GPL/AGPL" constraint. (SuperDoc, an alternative, is AGPL → rejected.)
- Four packages consumed: `react` (all themed UI/chrome), `core` (headless OOXML + ProseMirror engine — untouched), `i18n`, `agents`.
- **Re-theme = pure color-token substitution.** Hardcoded `white` / `#fff` / `#ffffff` / `bg-[#f1f5f9]` / `slate-*` → CSS vars (`var(--doc-bg)`, `bg-[var(--doc-bg-subtle)]`, etc.).
- Rebuilt with Bun (`bun run build`; tsup + tailwind per package). The shipped `dist` is token-driven.

**Reproduce the "colors only, no logic" claim:**
```bash
cd vendor/docx-editor
git diff --stat            # 46 files changed, 100 insertions(+), 100 deletions(-)
# every changed +/- line must contain a color token → this prints 0:
git diff | grep -E '^[+-]' | grep -vE '^(\+\+\+|---)' \
  | grep -vciE 'white|slate|#fff|f1f5f9|var\(--doc|doc-bg|doc-text|doc-border|doc-primary|doc-toolbar|doc-link|doc-error|doc-warning|doc-success|bg-\[|text-\[|border-\['
```
Result: 200 changed lines, **0** without a color token. No editor logic, no docx parse/serialize, no ProseMirror schema changed → save round-trip is structurally unchanged.

**Reproduce "dist is token-driven":**
```bash
css=node_modules/@eigenpal/docx-editor-react/dist/styles.css
grep -c '\.bg-white{' "$css"     # 0
grep -c 'f1f5f9' "$css"          # 0
grep -c 'doc-bg-subtle' "$css"   # >0
# only intentional dark surface remains:
grep -oE '\.bg-slate-[0-9]+\{' "$css"   # .bg-slate-900 only (deliberately dark)
```

---

## 4. How it's wired into ViewRight

- **`package.json`** → `pnpm.overrides` point all 4 `@eigenpal/*` packages at `file:./vendor/docx-editor/packages/*`. `pnpm install` swapped the npm versions for the local fork (`+4 -4`). `pnpm-lock.yaml` reflects the `file:` resolutions (grep `docx-editor` in it).
- **`src/documents/docx/eigenpalTheme.ts`** (pure module — no React/CSS imports) exports `buildEigenpalThemeCss(tokens, primary, mode)` → a CSS string declaring the full variable palette on `:root,.ep-root`.
- **`src/documents/docx/DocxPane.tsx`** injects it at runtime: `<style>{epThemeCss}</style>` inside a `.vr-docx` wrapper, recomputed from `useSettings()` on theme change. Source-order wins over the bundled stylesheet; `.ep-root` re-declaration beats the editor's own scoped vars.

---

## 5. The variable contract + regression guard (the important part)

The fork reads **two** variable sets:
1. **23 raw `--doc-*` vars** — the editor's own palette (surfaces, borders, text, accent, hover, toolbar, error/warning/success).
2. **A shadcn set consumed as `hsl(var(--x))`** — `--background`, `--popover`, `--primary`, `--destructive`, `--ring`, etc. — used by its Radix dropdowns. These require **HSL triplets**, not hex (`buildEpThemeCss` converts via `hexToHslTriplet`).

The original bug was **11 of 22 `--doc-*` vars defined**; the rest fell back to *unset* (transparent/white). There was no test.

**`src/documents/docx/eigenpalTheme.test.ts`** is the guard. It parses the *shipped fork dist* for every `var(--doc-*)` and `hsl(var(--x))` reference and asserts `buildEigenpalThemeCss` defines each. It already earned its keep: it caught **`--doc-hover`** (referenced as `var(--doc-hover, <fallback>)`, which a trailing-`)` grep missed) — a 23rd var that would otherwise have used the fork's hardcoded fallback instead of the theme. If the fork is ever re-pulled and adds a var, this fails loudly.

```bash
pnpm test    # 2 files, 11 tests pass; vendor/ excluded
```

---

## 6. Verification performed

| # | Claim | Evidence / reproduce |
|---|---|---|
| 1 | Fork re-theme is colors-only | `git -C vendor/docx-editor diff` audit → 200 lines, 0 non-color (§3) |
| 2 | `pnpm test` passes, fork's bun tests not collected | 11 pass; `vite.config.ts` `test.exclude` adds `vendor/**` |
| 3 | Full var coverage (no unset fallback) | `eigenpalTheme.test.ts` green (§5) |
| 4 | Runtime inline style/script allowances documented | `tauri.conf.json`: `style-src 'self' 'unsafe-inline'`, `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`, and `dangerousDisableAssetCspModification:["style-src","script-src"]`. The `script-src` exception is required by Interactive HTML `srcdoc` in packaged WebView2; see `docs/HTML_SECURITY_INVARIANTS.md`. |
| 5 | Chrome themes correctly (light + dark) | Browser-harness computed styles (§8): `.ep-root` bg = `#161513` (ink-copper dark), `#FBF7EF` (parchment light); `--doc-text` flips `#FAF8F4`↔`#2A2017`; of 220 descendants, 7 white = `.layout-page` paper |
| 6 | Installer builds with embedded frontend | `pnpm tauri build` → `viewright.exe` 9.16 MB (not the 4.38 MB dev-mode binary), `ViewRight_0.1.0_x64-setup.exe` ~6.4 MB |

---

## 7. Known limitations / NOT done (read this)

### 7.1 Vendor reproducibility status
This section was originally written before the Eigenpal fork was vendored. Current state: `vendor/docx-editor/` is intentionally tracked for reproducibility, without nested `.git`, `.github`, or `node_modules`. `package.json` resolves the Eigenpal packages through `file:` overrides, and `scripts/re-vendor-eigenpal.mjs` now refuses to replace the React package unless the ViewRight bridge points are present.

### 7.2 Live Tauri click-through not performed
Theming is proven via (a) the browser harness computed-style check (§8), (b) the static CSP config, and (c) the author's *prior* live test in which the `<style>` injection already rendered in-app (the bug was incomplete vars, not a blocked `<style>`). It was **not** re-verified by opening a `.docx` in the freshly installed app. Recommend that as the final manual step.

### 7.3 Document page stays white (by design, not a bug)
The 7 `.layout-page` paper sheets render white in all themes. The page background comes from `core`'s layout-painter (not the react chrome), separate from the themed vars. Theming it dark would make the docx's own black text invisible (the docx carries its own run colors). This matches Word/Docs default behavior. A future "docx reading mode" could recolor page + remap text.

### 7.4 Two Rust dead-code warnings
`persistence.rs::display_name_for_path` is still `never used`. `path_broker` now owns OS-random recent-file tokens and revocable binary stream tokens; do not delete those token paths as dead code.

### 7.5 Test files excluded from the app `tsc`
`tsconfig.json` excludes `**/*.test.ts` because `eigenpalTheme.test.ts` uses `node:` builtins the browser-targeted app build must not typecheck against. Tests still execute under vitest (esbuild, node env). Conventional Vite tradeoff; the cost is no build-time type-check of test files.

### 7.6 Minor color edge cases (low risk)
`--doc-bg-input: t.ink` is near-white in light themes (subtle input boundary, still readable). `shade()` clamps at [0,255] so no invalid output, but `--doc-primary-light` at extreme lightening could be muddy. Not observed as a problem.

---

## 8. Browser harness (reproduce the computed-style proof)

The screenshot tool was unreliable in this environment, so theming was verified by reading **computed styles** (which the preview tooling itself recommends over screenshots for color checks). The harness was removed from the tree (it required a 2.1 MB fixture that must not ship). To reproduce:

1. Create `src/DocxHarness.tsx` that imports `buildEigenpalThemeCss` from `./documents/docx/eigenpalTheme`, `DocxEditor` + `@eigenpal/docx-editor-react/styles.css`, and `THEMES`; fetches a `.docx` ArrayBuffer; renders `<div className="vr-docx"><style>{css}</style><DocxEditor documentBuffer={buf}/></div>` with theme-switch buttons.
2. Branch `main.tsx` on `?docxharness` to mount it.
3. `pnpm dev`, open `/?docxharness`, then read computed styles:
```js
const ep = document.querySelector('.ep-root');
const cs = getComputedStyle(ep);
cs.backgroundColor;                       // ink-copper → rgb(22,21,19); parchment → rgb(251,247,239)
cs.getPropertyValue('--doc-toolbar-bg');  // matches theme panel
// count effectively-white descendants:
[...ep.querySelectorAll('*')].filter(e => getComputedStyle(e).backgroundColor === 'rgb(255, 255, 255)').length; // 7, all .layout-page
```

---

## 9. Reproducibility fix (P0) — exact recipe

The fork needs ~13.5 MB committed (the 4 packages' `src` + `dist` + `package.json`; `node_modules` is 1.5 GB and excluded). The fork has its **own nested `.git`** that must be dropped first or the outer repo treats it as a submodule.

```bash
cd D:/Claude/viewright
rm -rf vendor/docx-editor/.git                       # drop nested repo → plain tracked files
# .gitignore: replace blanket `vendor/` with an allow-list
#   vendor/**/node_modules/
#   (and keep packages/*/{src,dist,package.json,LICENSE})
git add vendor/docx-editor/packages/{react,core,i18n,agents} vendor/docx-editor/LICENSE
# verify Apache-2.0 LICENSE/NOTICE are included (Apache §4 retention)
git commit -m "vendor re-themed @eigenpal docx-editor fork"
```
Then a fresh clone `pnpm install` resolves the `file:` overrides cleanly. Alternative: publish the 4 packages under a private npm scope and depend on them normally.

---

## 10. Adversarial self-review (transparent)

Ran `/review-self` (kind: code), four role cards. **Verdict: NEEDS-REVISION → resolved except documented residual risk.**

- **Lead Architect:** vendor-gitignored + uncommitted-fork-working-tree = non-durable fix (P0, §7.1). Fork = ongoing maintenance/upstream-drift burden. *Resolved-as-documented; P0 fix pending author decision.*
- **Senior Developer:** `--doc-bg-input` contrast + `shade()` extremes (low, §7.6). Vestigial `.vr-docx` wrapper (harmless). `file:` deps require pre-built `dist` to be present (it is). *Accepted.*
- **QA/Test Lead:** the original bug had no test → **added `eigenpalTheme.test.ts`** (now catches the var-coverage class, found `--doc-hover`). Save round-trip not exercised end-to-end (proxied by the colors-only diff). Live click-through not done (§7.2). *Highest-value item closed.*
- **Security/Reliability:** `style-src 'unsafe-inline'` is loosened deliberately for runtime theming. `script-src 'unsafe-inline'` and the `script-src` Tauri CSP-modification exception are also deliberate: Interactive HTML is an opaque-origin `srcdoc` iframe whose bridge must execute in packaged WebView2. Safe HTML/Markdown rendered content remains sanitized or isolated (DOMPurify on md/html; docx via ProseMirror, not raw HTML). Apache-2.0 LICENSE must be retained on vendoring (§9). *Accepted.*

---

## 11. Codex independent-verification checklist

```bash
cd D:/Claude/viewright
# 1 fork integrity (colors only)
git -C vendor/docx-editor diff --stat
git -C vendor/docx-editor diff | grep -E '^[+-]' | grep -vE '^(\+\+\+|---)' \
  | grep -vciE 'white|slate|#fff|f1f5f9|var\(--doc|doc-|bg-\[|text-\[|border-\['   # expect 0
# 2 dist token-driven
grep -c '\.bg-white{' node_modules/@eigenpal/docx-editor-react/dist/styles.css     # 0
# 3 var coverage guard + suite
pnpm test                                                                          # 11 pass
# 4 overrides + lockfile consistent
grep -A6 '"overrides"' package.json
grep 'docx-editor' pnpm-lock.yaml | head
# 5 CSP intact
python3 -c "import json;s=json.load(open('src-tauri/tauri.conf.json'))['app']['security'];print(s['csp']);print(s['dangerousDisableAssetCspModification'])"
# 6 build (needs cargo on PATH: export PATH=\"$HOME/.cargo/bin:$PATH\")
pnpm tauri build
```
