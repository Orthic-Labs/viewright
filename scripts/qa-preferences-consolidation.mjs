import {
  evaluate,
  evaluateJson,
  key,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE = '[data-vr-pane-state="active"]';
const SETTINGS = '[role="dialog"]';
const SETTINGS_KEY = "vr.settings.v1";

// Settings, CSS tokens, motion preferences, and focus behavior share one browser outcome path.
// This keeps positive preference coverage at the UI boundary while leaving native authority,
// account/license, and updater behavior to their dedicated tests.
export async function runPreferencesConsolidation(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  let originalSettings;
  let originalSettingsCaptured = false;

  async function route(doc) {
    await navigate(doc);
    await waitFor(cdp, `${doc} preference route`, `!!document.querySelector('${ACTIVE}')`);
  }

  async function openSettings(section) {
    if (
      !(await evaluateJson(cdp, "settings visibility", "!!document.querySelector('[role=dialog]')"))
    ) {
      if (
        await evaluateJson(
          cdp,
          "sidebar collapsed before preferences",
          "!!document.querySelector('button[aria-label^=\"Show sidebar\"]')",
        )
      )
        await ui.click('button[aria-label^="Show sidebar"]');
      await ui.click('button[aria-label="Settings"]');
      await waitFor(cdp, "settings dialog", "!!document.querySelector('[role=dialog]')");
    }
    await ui.button(section, SETTINGS);
  }

  async function closeSettings() {
    await ui.click('button[aria-label="Close settings"]');
    await waitFor(cdp, "settings closed", "!document.querySelector('[role=dialog]')");
  }

  async function ensureMarkdownLive() {
    if (
      await evaluateJson(
        cdp,
        "Markdown source visibility",
        "!!document.querySelector('button[aria-label=\"Show live editor\"]')",
      )
    )
      await ui.click('button[aria-label="Show live editor"]');
    await waitFor(
      cdp,
      "Markdown live preference surface",
      `!!document.querySelector('${ACTIVE} .vr-pm-markdown-doc')`,
    );
  }

  async function setReducedMotion(value) {
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value }],
    });
    await waitForAnimationFrames(cdp, `motion media ${value}`, 3);
  }

  try {
    originalSettings = await evaluateJson(
      cdp,
      "capture preference store",
      `localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})`,
    );
    originalSettingsCaptured = true;

    await setReducedMotion("no-preference");
    await route("txt");
    await waitFor(
      cdp,
      "text editor for preference output",
      `!!document.querySelector('${ACTIVE} .cm-editor')`,
    );

    await openSettings("Editor");
    await ui.click('button[aria-label="Word wrap off"]');
    await ui.click('button[aria-label="Format on save off"]');
    await waitFor(
      cdp,
      "editor preferences persisted",
      `(() => { const s=JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}"); return s.wordWrap===false && s.formatOnSave===false; })()`,
    );
    const editorSettings = await evaluateJson(
      cdp,
      "editor preference receipt",
      `(() => { const s=JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}"); return {wordWrap:s.wordWrap,formatOnSave:s.formatOnSave}; })()`,
    );
    await closeSettings();

    await route("md");
    await ensureMarkdownLive();
    await openSettings("Typography");
    await ui.click(`${SETTINGS} button[aria-label="L reading size (18px)"]`);
    await ui.click('input[aria-label="Reading line height"]');
    await key(cdp, "Home", "Home", 36);
    for (let i = 0; i < 13; i++) await key(cdp, "ArrowRight", "ArrowRight", 39);
    await waitFor(
      cdp,
      "typography preferences persisted",
      `(() => { const s=JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}"); return s.fontSizePx===18 && Math.abs(s.lineHeight-1.95)<0.001; })()`,
    );
    const typographySettings = await evaluateJson(
      cdp,
      "typography preference receipt",
      `(() => { const s=JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}"); return {fontSizePx:s.fontSizePx,lineHeight:s.lineHeight}; })()`,
    );
    await closeSettings();
    await waitFor(
      cdp,
      "rendered typography tokens",
      `document.documentElement.style.getPropertyValue('--doc-size')==='18px' && document.documentElement.style.getPropertyValue('--doc-leading')==='1.95'`,
    );
    const typographyRender = await evaluateJson(
      cdp,
      "rendered typography values",
      `(() => { const root=document.documentElement; const doc=document.querySelector('${ACTIVE} .vr-pm-markdown-doc'); const style=getComputedStyle(doc); return {docSize:root.style.getPropertyValue('--doc-size'),docLeading:root.style.getPropertyValue('--doc-leading'),fontSize:style.fontSize,lineHeight:style.lineHeight}; })()`,
    );
    if (
      typographyRender.fontSize !== "18px" ||
      Math.abs(Number.parseFloat(typographyRender.lineHeight) / 18 - 1.95) > 0.01
    )
      throw new Error(
        `Rendered typography did not follow settings: ${JSON.stringify(typographyRender)}`,
      );

    // A real reload proves the preference store rehydrates the provider and reapplies CSS tokens.
    await cdp.send("Page.reload", { ignoreCache: true });
    await ensureMarkdownLive();
    await waitFor(
      cdp,
      "reloaded typography tokens",
      `document.documentElement.style.getPropertyValue('--doc-size')==='18px' && document.documentElement.style.getPropertyValue('--doc-leading')==='1.95'`,
    );
    receipts.reload = await evaluateJson(
      cdp,
      "reloaded preference outcome",
      `(() => { const s=JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}"); return {fontSizePx:s.fontSizePx,lineHeight:s.lineHeight,docSize:getComputedStyle(document.querySelector('${ACTIVE} .vr-pm-markdown-doc')).fontSize}; })()`,
    );

    await openSettings("Theme");
    await ui.click('button[aria-label="Theme: Paper"]');
    await waitFor(
      cdp,
      "paper theme selected",
      `document.querySelector('button[aria-label="Theme: Paper"]')?.getAttribute('aria-pressed')==='true'`,
    );
    const paperTokens = await evaluateJson(
      cdp,
      "paper theme RGB channels",
      `(() => { const s=getComputedStyle(document.documentElement); return {paper:s.getPropertyValue('--paper-rgb').trim(),panel2:s.getPropertyValue('--panel-2-rgb').trim(),chromePaper:s.getPropertyValue('--chrome-paper-rgb').trim(),chrome2:s.getPropertyValue('--chrome-2-rgb').trim()}; })()`,
    );
    if (
      paperTokens.paper !== "33 28 24" ||
      paperTokens.panel2 !== "243 238 230" ||
      paperTokens.chromePaper !== "33 28 24" ||
      paperTokens.chrome2 !== "224 216 203"
    )
      throw new Error(`Paper theme RGB channels changed: ${JSON.stringify(paperTokens)}`);
    await ui.click('button[aria-label="Theme: Black & Grey"]');
    await ui.click('button[aria-label="Interface accent: Iris"]');
    await waitFor(
      cdp,
      "dark theme and accent persisted",
      `(() => { const s=JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}"); return s.themeId==='black-grey' && s.primaryAccentId==='iris'; })()`,
    );
    await closeSettings();
    await waitFor(cdp, "dark theme applied", `document.documentElement.dataset.theme==='dark'`);
    await waitFor(
      cdp,
      "Markdown caret surface",
      `!!document.querySelector('${ACTIVE} .vr-pm-markdown-doc[contenteditable="true"]')`,
    );
    const themeRender = await evaluateJson(
      cdp,
      "rendered theme caret and chrome",
      `(() => { const doc=document.querySelector('${ACTIVE} .vr-pm-markdown-doc[contenteditable="true"]'); const probe=document.createElement('span'); probe.style.color='var(--copper)'; document.body.append(probe); const accent=getComputedStyle(probe).color; const caret=getComputedStyle(doc).caretColor; probe.remove(); const shell=document.querySelector('.vr-chrome'); return {theme:document.documentElement.dataset.theme,accent,caret,caretMatchesAccent:caret===accent,chromeBackground:getComputedStyle(shell).backgroundColor}; })()`,
    );
    if (!themeRender.caretMatchesAccent || themeRender.caret === "rgb(0, 0, 0)")
      throw new Error(`Markdown caret did not use active accent: ${JSON.stringify(themeRender)}`);

    await setReducedMotion("no-preference");
    const normalMotion = await evaluateJson(
      cdp,
      "normal motion styles",
      `(() => { const shell=document.querySelector('.vr-chrome'); const rise=document.querySelector('.vr-rise'); const s=getComputedStyle(shell); const r=rise&&getComputedStyle(rise); return {matches:matchMedia('(prefers-reduced-motion: reduce)').matches,transition:s.transitionDuration,properties:s.transitionProperty,animation:r?.animationDuration??null}; })()`,
    );
    if (normalMotion.matches || Number.parseFloat(normalMotion.transition) < 0.19)
      throw new Error(`Normal motion styles missing: ${JSON.stringify(normalMotion)}`);
    await setReducedMotion("reduce");
    const reducedMotion = await evaluateJson(
      cdp,
      "reduced motion styles",
      `(() => { const shell=document.querySelector('.vr-chrome'); const rise=document.querySelector('.vr-rise'); const s=getComputedStyle(shell); const r=rise&&getComputedStyle(rise); return {matches:matchMedia('(prefers-reduced-motion: reduce)').matches,transition:s.transitionDuration,animation:r?.animationDuration??null}; })()`,
    );
    if (
      !reducedMotion.matches ||
      Number.parseFloat(reducedMotion.transition) > 0.011 ||
      (reducedMotion.animation && Number.parseFloat(reducedMotion.animation) > 0.011)
    )
      throw new Error(
        `Reduced motion styles were not neutralized: ${JSON.stringify(reducedMotion)}`,
      );
    receipts.editor = { status: "pass", ...editorSettings };
    receipts.typography = { status: "pass", ...typographySettings, render: typographyRender };
    receipts.theme = { status: "pass", paperTokens, ...themeRender };
    receipts.motion = { status: "pass", normal: normalMotion, reduced: reducedMotion };

    await setReducedMotion("no-preference");
    await openSettings("About");
    await evaluate(
      cdp,
      "focus settings last control",
      `(() => {
        const dialog=document.querySelector('[role="dialog"]');
        const selector='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
        const last=[...dialog.querySelectorAll(selector)].at(-1);
        last?.setAttribute('data-qa-focus-endpoint','true');
        last?.focus();
      })()`,
    );
    await key(cdp, "Tab", "Tab", 9);
    const forwardFocus = await evaluateJson(
      cdp,
      "settings forward focus boundary",
      `document.activeElement?.textContent?.trim()==='About'`,
    );
    await key(cdp, "Tab", "Tab", 9, 8);
    const backwardFocus = await evaluateJson(
      cdp,
      "settings backward focus boundary",
      `document.activeElement?.getAttribute('data-qa-focus-endpoint')==='true'`,
    );
    await evaluate(
      cdp,
      "clear settings focus endpoint marker",
      `document.querySelector('[data-qa-focus-endpoint]')?.removeAttribute('data-qa-focus-endpoint')`,
    );
    if (!forwardFocus || !backwardFocus) throw new Error("Settings focus escaped dialog");
    await closeSettings();
    const restoredFocus = await evaluateJson(
      cdp,
      "settings opener focus restoration",
      `document.activeElement?.getAttribute('aria-label')==='Settings'`,
    );
    if (!restoredFocus) throw new Error("Settings close did not restore launcher focus");
    receipts.focus = {
      status: "pass",
      forwardWrap: true,
      backwardWrap: true,
      openerRestored: true,
    };
    return { status: "pass", receipts };
  } finally {
    await cdp.send("Emulation.setEmulatedMedia", { features: [] }).catch(() => {});
    if (originalSettingsCaptured) {
      await evaluate(
        cdp,
        "restore preference store",
        `(() => { const key=${JSON.stringify(SETTINGS_KEY)}; const value=${JSON.stringify(originalSettings)}; if (value===null) localStorage.removeItem(key); else localStorage.setItem(key,value); })()`,
      ).catch(() => {});
      await cdp.send("Page.reload", { ignoreCache: true }).catch(() => {});
    }
  }
}
