> Historical (2026-06-24). Current state: docs/FEATURES.md.

# Plan — App and Website Design Polish Layer

**Goal:** Make ViewRight feel more trustworthy, readable, and release-ready across the desktop app and website without a redesign rewrite.

**Architecture:** Keep the existing Tauri/React app shell and static `site/` architecture. Add a thin polish layer: one canonical design context file, focused app shell refinements, shared public-site styling, product-proof screenshots, and small guard tests so the same problems do not drift back.

**Visual Plan:** "Document first, proof second." The app keeps its quiet local-workbench shell; the website stops sounding like a generic SaaS page and shows verified product surfaces earlier.

**Tech Stack:** React 19, Tailwind CSS tokens in `src/styles/index.css`, static HTML/CSS in `site/`, existing QA screenshots, Vitest, `site/preflight.mjs` (planned, not implemented — see correction below), Impeccable detector, `pnpm verify`.

## Evidence

- **Correction (2026-07-05):** `pnpm preflight:site` does not exist in this tree — there is no such script in `package.json` and `site/` contains only `README.md` (no `site/preflight.mjs`). The claim below that it "was failing on 25 claim/link issues" and "is now green" describes a planned gate, not a real one that ran; treat every `pnpm preflight:site` reference in this plan as an unimplemented task, not a passed check.
- Impeccable context required root `PRODUCT.md`; it now exists and sets the default register to `product`.
- Current visual evidence shows a real narrow-viewport app problem: the sidebar/content composition can push the empty state off-screen in a 390px capture.
- Detector results over `src site`: 42 warnings. Useful user-facing themes: 8 side-accent callouts, 12 em-dash-heavy pages, 11 single-font blog pages, 3 aphoristic-copy pages. False positives / low-value items: test fixture `<img>`, optional bundled fonts, and intentional missing-image fallback code.

## Visual Map

```mermaid
flowchart TD
  A["Current tokens and UI primitives"] --> B["PRODUCT.md + DESIGN.md"]
  B --> C["App polish layer"]
  B --> D["Website polish layer"]
  C --> C1["Responsive shell"]
  C --> C2["A11y/action primitives"]
  C --> C3["Document callout language"]
  D --> D1["Shared site CSS"]
  D --> D2["Product-proof screenshots"]
  D --> D3["Blog typography/copy pass"]
  C1 --> E["QA screenshots + focused tests"]
  D1 --> E
  E --> F["pnpm verify"]
```

## Existing Surface Map

| Area | Current owner | Notes |
|---|---|---|
| App tokens | `src/styles/index.css` | Good token base: Sentient, Switzer, Spline Sans Mono, blue accent. Keep it. |
| App shell | `src/app/App.tsx`, `Sidebar.tsx`, `Toolbar.tsx`, `DocActionBar.tsx`, `chrome.tsx` | Shell is already decomposed enough for polish; no rewrite. |
| Format chrome | `src/documents/*`, `src/documents/toolbarPrimitives.tsx` | Mixed toolbar button styles; improve through primitives, not per-format one-offs. |
| Marketing site | `site/assets/site.css`, `site/index.html`, `site/*/index.html` | Subpages use shared CSS; homepage still carries large inline CSS. |
| Blog | `site/blog/blog.css`, `site/blog/*/index.html` | Separate visual system, Google Fonts, copy cadence debt. |
| Gates | `site/preflight.mjs` (NOT IMPLEMENTED — planned only, no file exists), `scripts/check-regression-guards.mjs`, `pnpm verify` | Add only guards that prevent proven drift. |

## Options

### Option A — Big Redesign

Rework the app chrome, site homepage, subpages, and blog into a new visual system.

Rejected. Too much blast radius before release. It risks destabilizing app workflows that are already valuable.

### Option B — Polish Layer Over Existing System

Capture the current design rules, fix the worst responsive/accessibility/copy issues, and reuse existing tokens.

Recommended. It improves trust and finish while staying small enough to verify.

### Option C — Website First, App Later

Only polish the public site and defer app UI until native dogfood.

Rejected as incomplete. The site needs proof screenshots, and those screenshots expose app polish gaps that should be fixed first.

## ADR Decision

**Product outcome:** Users should trust ViewRight faster: the app should feel like a polished local document workbench, and the site should show current product proof without overclaiming. Success signal: no mobile/desktop overflow in app/site screenshots, site preflight stays clean, detector warnings are reduced or intentionally ignored, and `pnpm verify` passes.

**Context / forced trade-offs:** The product is close to release but still has native dogfood gaps. A full redesign would hide more risk than it removes. The app already has a real token system and focused components; the website has useful static pages but inconsistent homepage/blog styling.

**Decision:** Build a thin design polish layer on top of the existing app and static site, starting with responsive shell and public-proof surfaces.

**Alternatives considered:** Full redesign rejected for blast radius; website-only rejected because proof assets depend on app polish; dependency-driven design system rejected because the current CSS/Tailwind primitives are enough.

**Riskiest assumption:** The narrow-viewport app issue is still reproducible in current code and not only an old screenshot artifact. Smallest validation: run `pnpm qa:shot -- --viewport=390x844` or equivalent Playwright capture on `/?qa=1`, then assert the empty-state primary actions are visible and not horizontally clipped.

**Blast radius:** App shell layout, toolbar primitives, markdown/site callout CSS, homepage CSS, blog CSS/copy. No Rust/file-authority changes.

**Reversibility / rollback:** Each task is isolated. Revert app shell polish without touching site; revert site CSS/copy without touching app. Keep screenshots as evidence, not runtime dependencies.

**Hidden coupling:** `src/styles/index.css` tokens are shared by Tailwind theme variables; site fonts mirror public fonts; preflight scans `docs`, `README`, `state.md`, `AGENTS.md`, and `CLAUDE.md`, so public-claim wording can fail the site gate.

## Task 0 — Capture Current Design System

**Files:**
- Create `DESIGN.md`

**Red:** Run Impeccable context:
```powershell
node D:\Claude\tools\skills\impeccable\scripts\context.mjs --target D:\Claude\viewright
```
Expected before this task: `designPath` is `null`.

**Green:** Add `DESIGN.md` using current tokens only:
```markdown
# Design

## System

ViewRight is a restrained local document workbench. The document is visually primary; app chrome is quiet, compact, and consistent.

## Typography

- App UI: Switzer
- Document/default reading: Sentient
- Technical labels and compact controls: Spline Sans Mono

## Color

- Light reader surface: `#F7F3EC`
- App chrome: `#1B2540` / `#111722`
- Ink: `#211C18`
- Accent: `#0066F1` light, `#3B82F6` dark
- Danger: `#B3402A`

## Components

- Sidebars, titlebars, bottom bars, and document toolbars use compact chrome.
- Repeated actions use existing button primitives before local one-offs.
- Cards are for repeated objects and panels, not page sections.

## Motion

Use short state motion only: 80-280ms pop, toast, and control feedback. Reduced motion must preserve function.

## Accessibility

Visible focus, keyboard access, semantic buttons, labeled icon controls, WCAG AA contrast, and no horizontal overflow at desktop/tablet/mobile widths.
```

**Verify:** Re-run the context command. Expected: `designPath` resolves to `DESIGN.md`.

## Task 1 — App Responsive Shell Proof and Fix

**Files:**
- Modify `src/app/Sidebar.tsx`
- Modify `src/app/chrome.tsx` only if the empty state needs a width adjustment
- Add or update `src/app/Sidebar.test.tsx`
- Add a screenshot command note to `state.md` only after verification

**Red:** Add a compact shell regression test in `src/app/Sidebar.test.tsx`:
```tsx
it("starts collapsed on compact viewports", () => {
  window.localStorage.clear();
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("max-width: 640px"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));

  render(<Sidebar {...baseProps()} />);

  expect(screen.getByLabelText("Expand sidebar")).toBeInTheDocument();
});
```

Expected red if current code or test helpers do not expose the compact state cleanly.

**Green:** Keep the implementation minimal. If the screenshot confirms the current shell still overflows, make compact mode force the rail:
```ts
const collapsed = compact || !open;
```

and ensure the aside width uses `SIDEBAR_COLLAPSE_WIDTH` when `collapsed` is true.

If the current implementation already does this and the screenshot was stale, do not change production code. Keep only the regression test and screenshot evidence.

**Verify:**
```powershell
pnpm exec vitest run src/app/Sidebar.test.tsx --no-file-parallelism --maxWorkers=1
pnpm qa:shot -- --viewport=390x844
```
Expected: compact screenshot shows the rail plus fully visible empty-state actions.

## Task 2 — App A11y Primitive Sweep

**Files:**
- Modify `src/app/Toolbar.tsx`
- Modify `src/app/FindBar.tsx`
- Modify `src/app/chrome.tsx`
- Modify `src/documents/toolbarPrimitives.tsx`
- Modify affected tests only when assertions depend on markup

**Red:** Run:
```powershell
pnpm lint
```
Expected now: many button/svg/a11y diagnostics.

**Green:** Fix only shared/leaf primitives first:
```tsx
<button type="button" ...>
```

Apply this to buttons in `Toolbar`, `FindBar`, modal chrome, dropdown primitives, and reusable toolbar controls. For decorative SVGs, use:
```tsx
<svg aria-hidden="true" focusable="false" ...>
```

For icon-only controls, keep the existing `aria-label` and `title`; do not add visible explanatory text.

**Verify:**
```powershell
pnpm lint
pnpm exec vitest run src/app/Toolbar.test.tsx src/app/FindBar.test.tsx src/app/Sidebar.test.tsx --no-file-parallelism --maxWorkers=1
```
Expected: lint count materially drops. Do not chase all 342 diagnostics in one pass unless they are in touched shared primitives.

## Task 3 — Replace Side-Stripe Callout Styling

**Files:**
- Modify `src/documents/markdown/components/index.tsx`
- Modify `src/documents/markdown/exportMarkdown.ts`
- Modify `src/documents/mdx/mdxBridgeScript.ts`
- Modify `site/assets/site.css`
- Modify `site/blog/blog.css`
- Modify `site/index.html`

**Red:** Detector currently reports 8 `side-tab` warnings.
```powershell
node D:\Claude\tools\skills\impeccable\scripts\detect.mjs --json src site
```

**Green:** Replace thick one-sided accents with full-border/tint treatments. Example for markdown callouts:
```tsx
<div className={`my-4 rounded-lg border bg-panel p-4 ${CALLOUT_TINT[data.type] ?? "border-line"}`}>
```

For exported HTML:
```css
blockquote {
  margin: 1.2em 0;
  padding: 1em;
  border: 1px solid #c9bfa9;
  border-radius: 8px;
  background: #f7f3ec;
  color: #4a4438;
}
```

For site/blog callouts, use the same full border and background tint. Keep meaning; remove the side stripe.

**Verify:**
```powershell
node D:\Claude\tools\skills\impeccable\scripts\detect.mjs --json src site
pnpm exec vitest run src/documents/markdown/renderNodes.test.tsx src/documents/markdown/exportMarkdown.test.tsx --no-file-parallelism --maxWorkers=1
pnpm preflight:site  # NOT IMPLEMENTED as of 2026-07-05 — no such script exists; build it or drop this line
```
Expected: `side-tab` warnings are gone or limited to intentional structural borders, and site preflight remains green (once the gate is actually built).

## Task 4 — Website Proof-Led Homepage

**Files:**
- Modify `site/index.html`
- Prefer reusing `site/assets/site.css`; move only reusable rules there
- Add screenshots under `site/assets/` only from verified app captures

**Red:** Take current homepage screenshots:
```powershell
pnpm dev
# Playwright or existing QA shot path: capture / at 1440x900 and 390x844
```
Expected current issues: inline homepage CSS, CTA language not aligned with downloads/newsletter, and product proof buried below the fold.

**Green:** Keep static HTML. Replace generic demo emphasis with verified product screenshots:
```html
<picture class="product-proof">
  <source srcset="/assets/app-shell-desktop.webp" media="(min-width: 700px)">
  <img src="/assets/app-shell-mobile.webp" alt="ViewRight showing a local document workspace with sidebar, document surface, and format controls">
</picture>
```

Hero copy should stay claim-safe:
```html
<h1>One local workspace for the documents already on your machine.</h1>
<p>Open and edit Markdown, TXT, HTML, DOCX, and images. Read PDFs. No account, no cloud upload, no format theatre.</p>
```

Use existing download links; do not invent release claims.

**Verify:**
```powershell
pnpm preflight:site  # NOT IMPLEMENTED as of 2026-07-05 — no such script exists; build it or drop this line
node scripts/check-site-fonts.mjs
```
Expected: no public-claim drift, all images resolve, no horizontal mobile overflow.

## Task 5 — Website Blog Typography and Copy Cadence

**Files:**
- Modify `site/blog/blog.css`
- Modify `site/blog/*/index.html` only for high-impact copy cadence

**Red:** Detector currently reports 11 `single-font`, 12 `em-dash-overuse`, and 3 `aphoristic-cadence` warnings across blog pages.

**Green:** First fix the system issue:
```css
@import url("/assets/fonts.css");

body {
  font-family: "Switzer", system-ui, sans-serif;
}

h1,
h2,
h3,
.brand {
  font-family: "Sentient", Georgia, serif;
}

.eyebrow,
.post-meta,
.crumbs {
  font-family: "Spline Sans Mono", ui-monospace, monospace;
}
```

Then make one copy pass per blog page only where the detector flags cadence. Replace repeated em-dash constructions with periods, colons, or shorter sentences. Do not change factual claims without checking docs.

**Verify:**
```powershell
node D:\Claude\tools\skills\impeccable\scripts\detect.mjs --json site/blog
pnpm preflight:site  # NOT IMPLEMENTED as of 2026-07-05 — no such script exists; build it or drop this line
```
Expected: blog `single-font` warnings are gone; cadence warnings materially reduced.

## Task 6 — Site/App Design Guards

**Files:**
- Modify `scripts/check-regression-guards.mjs`
- Add small fixture tests only if the guard logic gets non-trivial

**Red:** Add a guard that fails if:
- `site/preflight.mjs` stops scanning public claim drift (NOTE: this script does not exist yet as of
  2026-07-05 — this guard task depends on Task 1-5's `preflight:site` gate actually being built first)
- `site/blog/blog.css` returns to Google Fonts
- `site/index.html` reintroduces stale app-availability CTA wording
- app compact shell test is missing

**Green:** Minimal guard examples:
```js
mustContain("site/blog/blog.css", '@import url("/assets/fonts.css")');
mustNotContain("site/blog/blog.css", "fonts.googleapis.com");
mustNotContain("site/index.html", "stale app-availability CTA label");
mustContain("src/app/Sidebar.test.tsx", "starts collapsed on compact viewports");
```

Use the existing guard helper style; do not create a new guard framework.

**Verify:**
```powershell
pnpm verify:guards
```

## Task 7 — Final Verification

Run the focused checks first:
```powershell
pnpm preflight:site  # NOT IMPLEMENTED as of 2026-07-05 — no such script exists; build it or drop this line
pnpm exec vitest run src/app/Sidebar.test.tsx src/app/Toolbar.test.tsx src/documents/markdown/renderNodes.test.tsx --no-file-parallelism --maxWorkers=1
node D:\Claude\tools\skills\impeccable\scripts\detect.mjs --json src site
```

Then run the canonical gate:
```powershell
pnpm verify
```

Expected:
- TypeScript clean
- Tests green
- Regression guards green
- Vite build green
- site preflight green
- Rust fmt/check/test/clippy green
- prod audit clean

## Non-goals

- No new CSS framework or component library.
- No app-shell rewrite.
- No new pricing, checkout, or release claims.
- No installer rebuild unless explicitly requested.
- No dependency updates as part of polish unless a security gate requires it.

## Self-review

- **Spec coverage:** Covers app, website, blog, proof assets, detector warnings, and verification.
- **Placeholder scan:** No TBDs; tasks include exact files, snippets, and commands.
- **Type consistency:** Existing React/static-site stack only.
- **Visual check:** Diagram shows the polish layer as a thin layer over current tokens, not a redesign fork.

### Critical Files for Implementation

- `src/app/Sidebar.tsx`
- `src/app/chrome.tsx`
- `src/documents/markdown/components/index.tsx`
- `site/assets/site.css`
- `site/index.html`
- `site/blog/blog.css`
- `scripts/check-regression-guards.mjs`
