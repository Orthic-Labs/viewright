import { evaluateJson, key, waitFor } from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE = '[data-vr-pane-state="active"]';
const SETTINGS = '[role="dialog"]';

// #353: Markdown reading width, size and spacing apply live to the open tab, persist across a
// reload, follow-Typography clears them, and the Markdown source is never changed.
export async function runMarkdownReading(cdp, navigate) {
  const ui = workflowActions(cdp);
  const stored = () =>
    `(() => { const s=JSON.parse(localStorage.getItem(${JSON.stringify("vr.settings.v1")})||"{}"); return s; })()`;
  const rootVar = (name) => `document.documentElement.style.getPropertyValue('${name}')`;
  const logical = `window.__viewrightQaMarkdown?.snapshot?.()?.logicalSource ?? null`;

  await navigate("md");
  await waitFor(cdp, "markdown live surface", `!!document.querySelector('${ACTIVE} .vr-pm-markdown-doc')`);
  const sourceBefore = await evaluateJson(cdp, "source before", logical);
  const baseline = await evaluateJson(
    cdp,
    "baseline typography",
    `(() => { const s=getComputedStyle(document.querySelector('${ACTIVE} .vr-pm-markdown-doc')); return {size:s.fontSize,pad:s.paddingLeft}; })()`,
  );

  await ui.click('button[aria-label="Settings"]');
  await waitFor(cdp, "settings dialog", "!!document.querySelector('[role=dialog]')");
  await ui.button("Typography", SETTINGS);

  // Size to the maximum (28px) and spacing to the minimum with the keyboard.
  await ui.click(`${SETTINGS} input[aria-label="Markdown font size"]`);
  await key(cdp, "End", "End", 35);
  await ui.click(`${SETTINGS} input[aria-label="Markdown line spacing"]`);
  await key(cdp, "Home", "Home", 36);
  await ui.click(`${SETTINGS} input[aria-label="Markdown reading width"]`);
  await key(cdp, "Home", "Home", 36);
  await waitFor(
    cdp,
    "markdown reading settings persisted",
    `(() => { const s=${stored()}; return s.markdownFontSizePx===28 && Math.abs(s.markdownLineHeight-1.2)<0.001 && s.markdownReadingWidthPx===480; })()`,
  );
  await ui.click('button[aria-label="Close settings"]');
  await waitFor(cdp, "settings closed", "!document.querySelector('[role=dialog]')");

  await waitFor(
    cdp,
    "live variables and computed size",
    `${rootVar("--md-size")}==='28px' && ${rootVar("--md-measure")}==='480px' && getComputedStyle(document.querySelector('${ACTIVE} .vr-pm-markdown-doc')).fontSize==='28px'`,
  );
  const live = await evaluateJson(
    cdp,
    "live geometry",
    `(() => { const el=document.querySelector('${ACTIVE} .vr-pm-markdown-doc'); const s=getComputedStyle(el); return {size:s.fontSize,pad:Number.parseFloat(s.paddingLeft),width:el.getBoundingClientRect().width}; })()`,
  );
  if (!(live.pad > Number.parseFloat(baseline.pad) || live.width <= 480 + 2 * 64))
    throw new Error(`Reading width did not narrow the column: ${JSON.stringify({ baseline, live })}`);

  if ((await evaluateJson(cdp, "source after", logical)) !== sourceBefore)
    throw new Error("Changing reading settings altered the Markdown source");

  // Persists across a real reload.
  await cdp.send("Page.reload", { ignoreCache: true });
  await waitFor(
    cdp,
    "reloaded reading variables",
    `!!document.querySelector('${ACTIVE} .vr-pm-markdown-doc') && ${rootVar("--md-size")}==='28px'`,
  );

  // Follow Typography clears the override and the variable.
  await ui.click('button[aria-label="Settings"]');
  await ui.button("Typography", SETTINGS);
  await ui.click(`${SETTINGS} button[aria-label="Markdown font size: follow Typography"]`);
  await waitFor(
    cdp,
    "override cleared",
    `${rootVar("--md-size")}==='' && ${stored()}.markdownFontSizePx == null`,
  );
  await ui.click('button[aria-label="Close settings"]');
  return { baseline, live };
}
