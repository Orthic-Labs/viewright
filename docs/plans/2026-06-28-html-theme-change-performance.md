> Historical (2026-06-28). Current state: docs/FEATURES.md.

# HTML Theme Change Performance Plan

Goal: changing ViewRight themes must not rebuild HTML preview iframes or rerun page scripts.

Architecture: keep the existing Safe/Interactive HTML security model, but separate "theme paint" from "document srcDoc build." HTML content, path, reload nonce, and structural edits may rebuild the iframe; theme/accent changes should update a small in-frame `<style>` node only.

Visual Plan: theme update path

```mermaid
flowchart LR
  Settings["SettingsProvider theme change"] --> RootVars["Root CSS variables update"]
  RootVars --> Safe["Safe HTML iframe"]
  RootVars --> Interactive["Interactive HTML iframe"]
  Safe --> SafeStyle["same-origin style node update"]
  Interactive --> ThemeMsg["postMessage apply-theme-css"]
  ThemeMsg --> InteractiveStyle["opaque iframe style node update"]
  Safe -. no .-> Rebuild["srcDoc rebuild"]
  Interactive -. no .-> Rebuild
```

Tech stack: React 19, TypeScript, jsdom/Vitest, existing HTML iframe bridge protocol.

## ADR

Product outcome: theme changes feel instant even with large HTML previews open; users should not see a reload, scroll reset, or script rerun when switching palettes.

Context / forced trade-offs: iframe documents cannot naturally inherit parent CSS variables. Today ViewRight bakes scrollbar and find-highlight colors into the generated iframe HTML, so theme changes are included in the build effect dependencies. That preserves styling but turns a cosmetic change into asset inlining, sanitization, and iframe reload work.

Decision: introduce a small HTML theme-style helper and update that style in-place for both Safe and Interactive previews, removing `themeKey` from iframe rebuild dependencies.

Alternatives considered:

- Remove `themeKey` from rebuild dependencies only. Rejected because Safe/Interactive scrollbar and find-highlight colors would stay stale until reload.
- Debounce theme-triggered rebuilds. Rejected because it still reruns page scripts and reloads iframes.
- Recommended: hot-apply theme CSS. It preserves styling, avoids reloads, and keeps the existing sandbox boundaries.

Riskiest assumption: updating an injected theme `<style>` is sufficient for theme-linked HTML preview paint. Smallest test: rerender/change theme and assert the iframe element is the same and `srcdoc` does not rebuild, while the in-frame style changes.

Blast radius: `src/documents/html/*` only. No Rust, persistence, release, or document IO changes.

Reversibility / rollback: revert the helper, protocol message, effect dependency changes, and tests. The old rebuild-on-theme behavior returns.

Hidden coupling: Interactive HTML is opaque-origin, so parent code must use the existing postMessage bridge. Safe HTML is same-origin and can be updated directly. The sandbox attributes must remain unchanged.

## File Map

- `src/documents/html/htmlTheme.ts`: shared helper that builds the iframe theme CSS and installs/replaces the theme `<style>` node.
- `src/documents/html/htmlInteractive.ts`: use the shared helper when initially building interactive `srcDoc`.
- `src/documents/html/htmlInteractiveProtocol.ts`: add an `apply-theme-css` parent-to-frame sender.
- `src/documents/html/htmlBridgeScript.ts`: receive the theme CSS message inside the interactive iframe and replace the theme style node.
- `src/documents/html/HtmlDocument.tsx`: remove `themeKey` from build dependencies and post theme CSS on palette changes.
- `src/documents/html/HtmlViewer.tsx`: remove `themeKey` from build dependencies and update the Safe iframe style in-place.
- `src/documents/html/HtmlViewer.test.tsx`: assert Safe theme change does not rebuild `srcDoc`.
- `src/documents/html/HtmlDocument.test.tsx`: assert Interactive theme change does not remount/rebuild iframe.

## Tasks

1. Red: add Safe-mode regression test in `HtmlViewer.test.tsx`.

```tsx
it("updates theme styles without rebuilding safe-mode srcdoc", async () => {
  const { rerender } = render(<HtmlViewer content="<p>Alpha</p>" themeKey="a" />);
  const iframe = screen.getByTitle("HTML preview") as HTMLIFrameElement;
  await waitFor(() => expect(iframe.getAttribute("srcdoc") ?? "").toContain("Alpha"));
  const srcDoc = iframe.getAttribute("srcdoc");

  rerender(<HtmlViewer content="<p>Alpha</p>" themeKey="b" />);

  await waitFor(() => expect(iframe.contentDocument?.querySelector("style[data-vr-theme-style]")).toBeTruthy());
  expect(iframe.getAttribute("srcdoc")).toBe(srcDoc);
});
```

Command: `pnpm exec vitest run src/documents/html/HtmlViewer.test.tsx --no-file-parallelism --maxWorkers=1`

Expected red output before implementation: the test fails because `themeKey` rebuilds `srcDoc`.

2. Red: add Interactive regression test in `HtmlDocument.test.tsx`.

```tsx
it("theme changes do not remount or rebuild the interactive preview", async () => {
  function ThemeHarness() {
    const { update } = useSettings();
    return (
      <>
        <button type="button" onClick={() => update({ themeId: "viewright-paper" })}>theme</button>
        <HtmlDocument {...makeProps({ view: "interactive" })} />
      </>
    );
  }

  render(
    <SettingsProvider>
      <ThemeHarness />
    </SettingsProvider>,
  );
  const before = (await screen.findByTitle("Interactive HTML preview")) as HTMLIFrameElement;
  const srcDoc = before.getAttribute("srcdoc");

  fireEvent.click(screen.getByRole("button", { name: "theme" }));

  const after = await screen.findByTitle("Interactive HTML preview");
  expect(after).toBe(before);
  expect((after as HTMLIFrameElement).getAttribute("srcdoc")).toBe(srcDoc);
});
```

Command: `pnpm exec vitest run src/documents/html/HtmlDocument.test.tsx --no-file-parallelism --maxWorkers=1`

Expected red output before implementation: the iframe `srcdoc` changes because `themeKey` is in the build dependencies.

3. Green: add `htmlTheme.ts`.

```ts
function cssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export function htmlThemeStyleCss(): string {
  const line = cssVar("--line", "#3a372f");
  const copper = cssVar("--copper", "#c46a3d");
  const paper = cssVar("--paper", "#faf8f4");
  const panel = cssVar("--panel", "#161513");
  return `
    *{scrollbar-width:thin;scrollbar-color:${line} ${panel}}
    *::-webkit-scrollbar{width:10px;height:10px}
    *::-webkit-scrollbar-track{background:${panel}}
    *::-webkit-scrollbar-thumb{background:${line};border-radius:8px;border:2px solid ${panel};background-clip:content-box}
    *::-webkit-scrollbar-thumb:hover{background:${copper};background-clip:content-box}
    *::-webkit-scrollbar-corner{background:${panel}}
    .vr-find-span{background-color:color-mix(in srgb, ${copper} 40%, transparent);border-radius:2px}
    .vr-find-span-active{background-color:${copper};color:${paper};border-radius:2px}
    ::highlight(search-match){background-color:color-mix(in srgb, ${copper} 40%, transparent)}
    ::highlight(search-match-active){background-color:${copper};color:${paper}}
  `;
}

export function htmlThemeStyleHtml(): string {
  return `<style data-vr-theme-style>${htmlThemeStyleCss()}</style>`;
}

export function applyHtmlThemeStyle(doc: Document | null | undefined, css = htmlThemeStyleCss()): void {
  if (!doc?.head) return;
  let style = doc.head.querySelector<HTMLStyleElement>("style[data-vr-theme-style]");
  if (!style) {
    style = doc.createElement("style");
    style.setAttribute("data-vr-theme-style", "");
    doc.head.appendChild(style);
  }
  style.textContent = css;
}
```

4. Green: wire Safe and Interactive previews to update style without rebuilding.

Implementation requirements:

- In `HtmlViewer.tsx`, replace inline highlight/scrollbar CSS construction with `htmlThemeStyleHtml()`.
- Remove `themeKey` from the build effect dependencies.
- Add `useEffect(() => applyHtmlThemeStyle(iframeRef.current?.contentDocument), [themeKey])`.
- In `HtmlDocument.tsx`, remove `themeKey` from the interactive build effect dependencies.
- Add `useEffect(() => postInteractiveThemeCss(iframeRef.current, sessionId, htmlThemeStyleCss()), [sessionId, themeKey])`.
- In `htmlInteractiveProtocol.ts`, add `INTERACTIVE_HTML_APPLY_THEME` and `postInteractiveThemeCss`.
- In `htmlBridgeScript.ts`, handle that message by replacing `style[data-vr-theme-style]`.

5. Refactor: remove duplicated scrollbar/find-highlight CSS builders from `HtmlViewer.tsx` and `htmlInteractive.ts`.

6. Verify focused suites.

Commands:

```powershell
pnpm exec vitest run src/documents/html/HtmlViewer.test.tsx src/documents/html/HtmlDocument.test.tsx src/documents/html/htmlInteractive.test.ts --no-file-parallelism --maxWorkers=1
pnpm run release:truth
```

Expected output: all listed tests pass; release truth still passes for ViewRight `0.1.3`.

7. Regression verify if focused suites pass.

Command:

```powershell
pnpm verify
```

Expected output: TypeScript, Vitest, regression guards, Vite build, site preflight, Rust checks, clippy, and production dependency audit pass.

## Self-Review

Spec coverage: the plan maps theme lag to iframe rebuild causes and includes Safe plus Interactive regression tests.

Placeholder scan: no task depends on an unnamed file or undefined helper.

Type consistency: helper names are consistent: `htmlThemeStyleCss`, `htmlThemeStyleHtml`, `applyHtmlThemeStyle`, `postInteractiveThemeCss`.

Visual check: the mermaid graph shows the new no-rebuild update path.

### Critical Files for Implementation

- `src/documents/html/HtmlDocument.tsx`
- `src/documents/html/HtmlViewer.tsx`
- `src/documents/html/htmlTheme.ts`
- `src/documents/html/htmlInteractiveProtocol.ts`
- `src/documents/html/htmlBridgeScript.ts`
