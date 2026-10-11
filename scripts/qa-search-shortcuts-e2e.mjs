import { createServer } from "node:http";
import {
  evaluateJson,
  key,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE = '[data-vr-pane-state="active"]';
const SOURCE = `${ACTIVE} .cm-content`;
const MD_READY = `${ACTIVE} .cm-editor, ${ACTIVE} .ProseMirror`;
const HTML_READY = `${ACTIVE} iframe[title="Interactive HTML preview"]`;
const FIND = '[role="search"][aria-label="Find in document"]';
const FIND_INPUT = '[aria-label="Find text"]';
const HELP = '[role="dialog"][aria-label="Keyboard shortcuts"]';
const SETTINGS_KEY = "vr.settings.v1";
const CTRL = 2;
const SHIFT = 8;
const ALT = 1;
const META = 4;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function check(condition, message) {
  if (!condition) throw new Error(message);
}

// Shared page-side probes. Every journey re-installs the keydown recorder after navigation so the
// recorder runs after the application's own window listener and sees its final defaultPrevented.
async function installRecorder(cdp) {
  await evaluateJson(
    cdp,
    "install keydown recorder",
    `(() => { window.__qaKeys = []; window.addEventListener('keydown', (e) => window.__qaKeys.push({ key: e.key, code: e.code, prevented: e.defaultPrevented })); return true; })()`,
  );
}
const lastKey = (cdp) =>
  evaluateJson(cdp, "last recorded keydown", `window.__qaKeys[window.__qaKeys.length - 1] ?? null`);
const tabPaths = (cdp) =>
  evaluateJson(
    cdp,
    "open tab paths",
    `[...document.querySelectorAll('[data-vr-tab-path]')].map((el) => el.dataset.vrTabPath)`,
  );
const activeTab = (cdp) =>
  evaluateJson(
    cdp,
    "active tab",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath ?? null`,
  );
const setting = (cdp, name) =>
  evaluateJson(
    cdp,
    `setting ${name}`,
    `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || "{}")[${JSON.stringify(name)}]`,
  );
const toastTexts = (cdp) =>
  evaluateJson(
    cdp,
    "toast rows",
    `[...document.querySelectorAll('.vr-toast-row:not(.vr-toast-exit)')].map((el) => el.textContent.trim())`,
  );
const sidebarState = (cdp) =>
  evaluateJson(
    cdp,
    "sidebar state",
    `document.querySelector('[data-vr-sidebar]')?.getAttribute('data-vr-sidebar') ?? null`,
  );
const editorText = (cdp) =>
  evaluateJson(
    cdp,
    "active editor text",
    `[...document.querySelectorAll(${JSON.stringify(`${SOURCE} .cm-line`)})].map((el) => el.textContent).join("\\n")`,
  );
async function findStatus(cdp) {
  return evaluateJson(
    cdp,
    "find status",
    `document.querySelector(${JSON.stringify(`${FIND} [role="status"]`)})?.textContent ?? null`,
  );
}
async function statusIs(cdp, text) {
  try {
    await waitFor(
      cdp,
      `find status ${text}`,
      `document.querySelector(${JSON.stringify(`${FIND} [role="status"]`)})?.textContent === ${JSON.stringify(text)}`,
    );
  } catch (error) {
    const state = await evaluateJson(
      cdp,
      "find diagnostics",
      `({ status: document.querySelector(${JSON.stringify(`${FIND} [role="status"]`)})?.textContent ?? null, tab: document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath ?? null, marks: document.querySelectorAll('.cm-vr-searchMatch').length })`,
    );
    throw new Error(`${error.message}; ${JSON.stringify(state)}`);
  }
}
async function closeFindIfOpen(cdp) {
  if (await evaluateJson(cdp, "find open?", `!!document.querySelector(${JSON.stringify(FIND)})`)) {
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(cdp, "find closed", `!document.querySelector(${JSON.stringify(FIND)})`);
  }
}
// Open tabs and unsaved edits persist across navigations through session restore. When a previous
// scenario left any behind, close every tab (discarding edits) and reload, so tab counts, dirty
// state and all-tabs search never depend on run order.
async function ready(cdp, navigate, doc, selector) {
  await navigate(doc);
  await waitFor(cdp, `${doc} first load`, `!!document.querySelector('[data-vr-tab-path]')`);
  const stale = await evaluateJson(
    cdp,
    "restored session state",
    `({ tabs: document.querySelectorAll('[data-vr-tab-path]').length, dirty: !!document.querySelector('[data-vr-tab-dirty-indicator]') })`,
  );
  if (stale.tabs > 1 || stale.dirty) {
    const ui = workflowActions(cdp);
    for (let guard = 0; guard < 12; guard += 1) {
      const remaining = await tabPaths(cdp);
      if (remaining.length === 0) break;
      await ui.shortcut("w");
      await waitFor(
        cdp,
        "tab closed or chooser shown",
        `document.querySelectorAll('[data-vr-tab-path]').length < ${remaining.length} || !!document.querySelector('[role="alertdialog"][aria-label="Save changes?"]')`,
      );
      if (
        await evaluateJson(
          cdp,
          "save chooser?",
          `!!document.querySelector('[role="alertdialog"][aria-label="Save changes?"]')`,
        )
      ) {
        await ui.button("Don't save", '[role="alertdialog"][aria-label="Save changes?"]');
        await waitFor(
          cdp,
          "discarded tab closed",
          `document.querySelectorAll('[data-vr-tab-path]').length < ${remaining.length}`,
        );
      }
    }
    await evaluateJson(
      cdp,
      "forget restored session",
      `(() => { for (const name of Object.keys(localStorage)) if (name.startsWith('vr.session.')) localStorage.removeItem(name); return true; })()`,
    );
    await resetQaDisk(cdp);
    await navigate(doc);
  }
  await waitFor(cdp, `${doc} ready`, `!!document.querySelector(${JSON.stringify(selector)})`);
  await installRecorder(cdp);
}

async function ctrlWheel(cdp, selector, deltaY) {
  const point = await evaluateJson(
    cdp,
    "wheel target",
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 200), y: r.top + Math.min(r.height / 2, 40) }; })()`,
  );
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseWheel",
    x: point.x,
    y: point.y,
    deltaX: 0,
    deltaY,
    modifiers: CTRL,
  });
}

// Replace the QA disk entry behind an open document, the way an external editor changes the file.
async function writeExternalDisk(cdp, fileName, transform) {
  return evaluateJson(
    cdp,
    "external disk write",
    `(() => { const k = Object.keys(sessionStorage).find((name) => name.includes('quality:') && name.endsWith(${JSON.stringify(fileName)})); if (!k) return null; const entry = JSON.parse(sessionStorage.getItem(k)); entry.content = (${transform.toString()})(entry.content); sessionStorage.setItem(k, JSON.stringify(entry)); return entry.content; })()`,
  );
}

// Journeys write QA-disk entries (saves and simulated external edits). Drop them afterwards so the
// next journey in the same browser profile re-seeds the pristine fixture.
async function resetQaDisk(cdp) {
  await evaluateJson(
    cdp,
    "reset QA disk entries",
    `(() => { for (const name of Object.keys(sessionStorage)) if (name.startsWith('viewright.qa.text-disk:')) sessionStorage.removeItem(name); return true; })()`,
  );
}

// useGlobalShortcuts: every global shortcut routed to its observable app outcome.
export async function runGlobalShortcutsE2E(cdp, navigate) {
  try {
    const ui = workflowActions(cdp);
    const receipts = {};

    // Find: opens for a searchable viewer before its provider settles, F3 opens then steps.
    await ready(cdp, navigate, "md", MD_READY);
    await ui.shortcut("f");
    await waitFor(
      cdp,
      "Ctrl+F opens Find on Markdown",
      `!!document.querySelector(${JSON.stringify(FIND)})`,
    );
    await closeFindIfOpen(cdp);
    await ready(cdp, navigate, "html", HTML_READY);
    await ui.shortcut("f");
    await waitFor(
      cdp,
      "Ctrl+F opens Find on HTML",
      `!!document.querySelector(${JSON.stringify(FIND)})`,
    );
    const findFocus = await evaluateJson(
      cdp,
      "find input focused after Ctrl+F",
      `document.activeElement?.getAttribute('aria-label')`,
    );
    check(findFocus === "Find text", `Ctrl+F did not focus the query field: ${findFocus}`);
    await closeFindIfOpen(cdp);
    receipts.findOpensBeforeProvider = { md: true, html: true };

    await ready(cdp, navigate, "txt", SOURCE);
    await key(cdp, "F3", "F3", 114);
    await waitFor(
      cdp,
      "F3 opens Find when closed",
      `!!document.querySelector(${JSON.stringify(FIND)})`,
    );
    await ui.replace(FIND_INPUT, "should");
    await statusIs(cdp, "Match 1 of 2");
    await key(cdp, "F3", "F3", 114);
    await statusIs(cdp, "Match 2 of 2");
    await key(cdp, "F3", "F3", 114, SHIFT);
    await statusIs(cdp, "Match 1 of 2");
    check(
      (await evaluateJson(
        cdp,
        "F3 did not reopen second bar",
        `document.querySelectorAll(${JSON.stringify(FIND)}).length`,
      )) === 1,
      "F3 with Find open opened a second bar",
    );
    receipts.f3 = { opens: true, next: "Match 2 of 2", previous: "Match 1 of 2" };
    await closeFindIfOpen(cdp);

    // Inspect accelerators are consumed by the shell on both HTML and non-HTML documents.
    const inspect = [];
    for (const doc of ["html", "md"]) {
      await ready(cdp, navigate, doc, doc === "html" ? HTML_READY : MD_READY);
      for (const [label, name, code, vk, mods] of [
        ["mac inspect", "^", "KeyI", 73, META | ALT],
        ["windows inspect", "I", "KeyI", 73, CTRL | SHIFT],
        ["F12", "F12", "F12", 123, 0],
      ]) {
        await key(cdp, name, code, vk, mods);
        await waitFor(
          cdp,
          `${doc} ${label} recorded`,
          `window.__qaKeys.some((e) => e.code === ${JSON.stringify(code)})`,
        );
        const recorded = await evaluateJson(
          cdp,
          `${label} prevented`,
          `window.__qaKeys.filter((e) => e.code === ${JSON.stringify(code)}).every((e) => e.prevented)`,
        );
        check(recorded, `${doc} ${label} was not consumed by the shell`);
        inspect.push(`${doc}:${label}`);
      }
      check(
        await evaluateJson(
          cdp,
          "app survives inspect keys",
          `!!document.querySelector('.vr-app-root')`,
        ),
        "Inspect shortcut broke the shell",
      );
    }
    receipts.inspectConsumed = inspect;

    // Sidebar and zoom.
    await ready(cdp, navigate, "txt", SOURCE);
    const sidebarBefore = await sidebarState(cdp);
    await ui.shortcut("e");
    await waitFor(
      cdp,
      "Ctrl+E flips the sidebar",
      `document.querySelector('[data-vr-sidebar]')?.getAttribute('data-vr-sidebar') !== ${JSON.stringify(sidebarBefore)}`,
    );
    await ui.shortcut("e");
    await waitFor(
      cdp,
      "Ctrl+E restores the sidebar",
      `document.querySelector('[data-vr-sidebar]')?.getAttribute('data-vr-sidebar') === ${JSON.stringify(sidebarBefore)}`,
    );
    await ctrlWheel(cdp, SOURCE, -120);
    await ctrlWheel(cdp, SOURCE, -120);
    await waitFor(
      cdp,
      "Ctrl+wheel zoom persisted",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || "{}").fontSizePx === 18`,
    );
    await ui.shortcut("0");
    await waitFor(
      cdp,
      "Ctrl+0 resets zoom",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || "{}").fontSizePx === 16`,
    );
    receipts.sidebarAndZoom = { sidebarBefore, zoomReset: 16 };

    // Distraction-free does not open Find.
    await ui.shortcut("f", CTRL | SHIFT);
    await waitFor(
      cdp,
      "distraction-free hides the sidebar",
      `!document.querySelector('[data-vr-sidebar]')`,
    );
    check(
      !(await evaluateJson(
        cdp,
        "find stays closed",
        `!!document.querySelector(${JSON.stringify(FIND)})`,
      )),
      "Ctrl+Shift+F opened Find",
    );
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(
      cdp,
      "Escape leaves distraction-free",
      `!!document.querySelector('[data-vr-sidebar]')`,
    );
    receipts.distractionFree = { findOpened: false };

    // Refresh: HTML rebuilds from disk, other disk docs re-read from disk, shell never reloads.
    await ready(cdp, navigate, "html", HTML_READY);
    await evaluateJson(cdp, "mark shell", `(window.__qaShell = 1, true)`);
    await writeExternalDisk(cdp, "local-preview.html", (c) =>
      c.replace("Local HTML preview", "Disk edit one"),
    );
    await ui.shortcut("r");
    await waitFor(
      cdp,
      "Ctrl+R rebuilds the HTML preview from disk",
      `[...document.querySelectorAll('${ACTIVE} iframe')].some((f) => (f.srcdoc || '').includes('Disk edit one'))`,
    );
    check((await lastKey(cdp)).prevented, "Ctrl+R was not default-prevented on HTML");
    await writeExternalDisk(cdp, "local-preview.html", (c) =>
      c.replace("Disk edit one", "Disk edit two"),
    );
    await key(cdp, "F5", "F5", 116);
    await waitFor(
      cdp,
      "F5 rebuilds the HTML preview from disk",
      `[...document.querySelectorAll('${ACTIVE} iframe')].some((f) => (f.srcdoc || '').includes('Disk edit two'))`,
    );
    check((await lastKey(cdp)).prevented, "F5 was not default-prevented on HTML");
    check(
      await evaluateJson(cdp, "shell survived refresh", `window.__qaShell === 1`),
      "Refresh reloaded the app shell",
    );
    receipts.htmlRefresh = { ctrlR: "Disk edit one", f5: "Disk edit two", shellReloaded: false };

    await ready(cdp, navigate, "txt", SOURCE);
    await writeExternalDisk(cdp, "scratch.txt", () => "Changed on disk by another program");
    await ui.shortcut("r");
    await waitFor(
      cdp,
      "Ctrl+R re-reads a text document from disk",
      `${JSON.stringify("Changed on disk by another program")} === [...document.querySelectorAll(${JSON.stringify(`${SOURCE} .cm-line`)})].map((el) => el.textContent).join("\\n")`,
    );
    check((await lastKey(cdp)).prevented, "Ctrl+R was not default-prevented on text");
    receipts.diskRefresh = { content: "Changed on disk by another program" };

    // Clipboard: outside a field it opens the clipboard (QA browser clipboard is empty, so the
    // observable outcome is the empty-clipboard notice); inside a field the editor keeps its own paste.
    await ready(cdp, navigate, "txt", SOURCE);
    await key(cdp, "v", "KeyV", 86, CTRL | SHIFT);
    await waitFor(
      cdp,
      "Ctrl+Shift+V reaches clipboard open",
      `document.querySelectorAll('.vr-toast-row').length === 1`,
    );
    check(
      (await toastTexts(cdp))[0].startsWith("Nothing on the clipboard to open"),
      "Ctrl+Shift+V gave wrong notice",
    );
    await ui.click('.vr-toast-row:not(.vr-toast-exit) button[aria-label="Dismiss notification"]');
    await waitFor(cdp, "clipboard notice dismissed", `!document.querySelector('.vr-toast-row')`);
    await key(cdp, "v", "KeyV", 86, CTRL);
    await waitFor(
      cdp,
      "Ctrl+V reaches clipboard open",
      `document.querySelectorAll('.vr-toast-row').length === 1`,
    );
    await ui.click('.vr-toast-row:not(.vr-toast-exit) button[aria-label="Dismiss notification"]');
    await waitFor(
      cdp,
      "second clipboard notice dismissed",
      `!document.querySelector('.vr-toast-row')`,
    );
    await ui.click(SOURCE);
    await key(cdp, "v", "KeyV", 86, CTRL | SHIFT);
    await key(cdp, "v", "KeyV", 86, CTRL);
    await sleep(500);
    check(
      (await toastTexts(cdp)).length === 0,
      "Paste inside the editor was hijacked by clipboard open",
    );
    receipts.clipboard = { outsideField: "notice", insideEditor: "left alone" };

    // Bare keys: Alt+Z word wrap and ? help outside fields only.
    const wrapBefore = await setting(cdp, "wordWrap");
    await evaluateJson(cdp, "blur editor", `(document.activeElement?.blur?.(), true)`);
    await key(cdp, "z", "KeyZ", 90, ALT);
    await waitFor(
      cdp,
      "Alt+Z toggles word wrap",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || "{}").wordWrap === ${JSON.stringify(!wrapBefore)}`,
    );
    await key(cdp, "z", "KeyZ", 90, ALT);
    await waitFor(
      cdp,
      "Alt+Z restores word wrap",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}) || "{}").wordWrap === ${JSON.stringify(wrapBefore)}`,
    );
    await evaluateJson(cdp, "blur editor", `(document.activeElement?.blur?.(), true)`);
    await key(cdp, "?", "Slash", 191, SHIFT);
    await waitFor(
      cdp,
      "? opens keyboard help",
      `!!document.querySelector(${JSON.stringify(HELP)})`,
    );
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(cdp, "help closes", `!document.querySelector(${JSON.stringify(HELP)})`);
    await ui.click(SOURCE);
    const wrapInField = await setting(cdp, "wordWrap");
    await key(cdp, "?", "Slash", 191, SHIFT);
    await key(cdp, "z", "KeyZ", 90, ALT);
    await sleep(500);
    check(
      !(await evaluateJson(
        cdp,
        "help stays closed in editor",
        `!!document.querySelector(${JSON.stringify(HELP)})`,
      )),
      "? opened help while typing in the editor",
    );
    check(
      (await setting(cdp, "wordWrap")) === wrapInField,
      "Alt+Z toggled wrap while typing in the editor",
    );
    receipts.bareKeys = { wordWrapToggled: true, helpOpened: true, ignoredInEditor: true };

    // One keydown listener: a single Ctrl+N after all the rerenders above adds exactly one tab.
    const before = (await tabPaths(cdp)).length;
    await ui.shortcut("n");
    await waitFor(
      cdp,
      "Ctrl+N adds a tab",
      `document.querySelectorAll('[data-vr-tab-path]').length === ${before + 1}`,
    );
    await sleep(500);
    check((await tabPaths(cdp)).length === before + 1, "Ctrl+N created more than one tab");
    receipts.singleListener = { tabsBefore: before, tabsAfter: before + 1 };
    return receipts;
  } finally {
    await resetQaDisk(cdp);
  }
}

// useGlobalShortcuts: Ctrl+R on a localhost preview re-requests the page and never reloads the shell.
export async function runWebRefreshShortcutE2E(cdp, navigate) {
  const ui = workflowActions(cdp);
  let hits = 0;
  const server = createServer((request, response) => {
    if (new URL(request.url ?? "/", "http://127.0.0.1").pathname !== "/live.html") {
      response.writeHead(404).end();
      return;
    }
    hits += 1;
    response.writeHead(200, {
      "cache-control": "no-store",
      "content-type": "text/html; charset=utf-8",
    });
    response.end(`<!doctype html><title>live</title><h1>Request ${hits}</h1>`);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const { port } = server.address();
    await ready(cdp, navigate, "txt", SOURCE);
    if (
      await evaluateJson(
        cdp,
        "sidebar collapsed?",
        `!!document.querySelector('aside button[aria-label^="Show sidebar"]')`,
      )
    ) {
      await ui.click('aside button[aria-label^="Show sidebar"]');
      await waitFor(
        cdp,
        "sidebar expanded",
        `!!document.querySelector('aside[data-vr-sidebar="expanded"] button[title="New document"]')`,
      );
    }
    await ui.button("New", "aside");
    await waitFor(cdp, "New menu", `!!document.querySelector('[role="menu"]')`);
    await ui.button("Open URL…");
    await ui.replace(
      'input[placeholder^="e.g. localhost:5173"]',
      `http://127.0.0.1:${port}/live.html`,
    );
    await ui.button("Open", '[role="dialog"][aria-label="Open URL"]');
    await waitFor(
      cdp,
      "live preview frame mounted",
      `!!document.querySelector('${ACTIVE} iframe[title="Live URL preview"]')`,
    );
    for (let i = 0; i < 100 && hits < 1; i += 1) await sleep(100);
    check(hits >= 1, "Live preview never requested the page");
    const tabsBefore = await tabPaths(cdp);
    await evaluateJson(cdp, "mark shell", `(window.__qaShell = 1, true)`);
    await installRecorder(cdp);
    const requestsBefore = hits;
    await ui.shortcut("r");
    for (let i = 0; i < 100 && hits <= requestsBefore; i += 1) await sleep(100);
    check(hits > requestsBefore, "Ctrl+R did not re-request the live preview");
    check((await lastKey(cdp)).prevented, "Ctrl+R was not default-prevented on the web preview");
    check(
      await evaluateJson(cdp, "shell survived", `window.__qaShell === 1`),
      "Ctrl+R reloaded the app shell",
    );
    check(
      JSON.stringify(await tabPaths(cdp)) === JSON.stringify(tabsBefore),
      "Ctrl+R changed the open tabs",
    );
    return { requestsBefore, requestsAfter: hits, tabs: tabsBefore.length };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const REPLACE_ROW = "[data-vr-find-replace-row]";
const SHOW_RAW_MD = 'button[aria-label="Show raw Markdown source"]';
const SHOW_LIVE_MD = 'button[aria-label="Show live editor"]';
const HTML_TOGGLE = 'button[aria-label="Toggle source"]';
const SHOW_MDX_SOURCE = 'button[aria-label="Show MDX source"]';
const SHOW_MDX_PREVIEW = 'button[aria-label="Show MDX preview"]';
const MDX_PREVIEW = 'iframe[title="MDX preview"]';
const findBarCount = (cdp) =>
  evaluateJson(cdp, "find bar count", `document.querySelectorAll(${JSON.stringify(FIND)}).length`);
const markCount = (cdp) =>
  evaluateJson(
    cdp,
    "match highlight count",
    `document.querySelectorAll('${ACTIVE} .cm-vr-searchMatch').length`,
  );

// useSearchController + FindBar + useCloseFindOnSurfaceChange: bar placement, modes, focus, status
// announcements, early availability, document-driven refresh, and closing on surface switches.
export async function runFindBarE2E(cdp, navigate) {
  try {
    const ui = workflowActions(cdp);
    const receipts = {};

    // Placement: toolbar-owned for HTML and Markdown, floating for TXT, always a single bar.
    await ready(cdp, navigate, "html", HTML_READY);
    await ui.shortcut("f");
    await waitFor(cdp, "HTML Find bar", `!!document.querySelector(${JSON.stringify(FIND)})`);
    const htmlBar = await evaluateJson(
      cdp,
      "HTML find placement",
      `(() => { const bar = document.querySelector(${JSON.stringify(FIND)}); return { count: document.querySelectorAll(${JSON.stringify(FIND)}).length, placement: bar.getAttribute('data-vr-find-placement'), inToolbar: !!bar.closest('[data-vr-toolbar-find]') }; })()`,
    );
    check(
      htmlBar.count === 1 && htmlBar.placement === "toolbar" && htmlBar.inToolbar,
      `HTML bar placement ${JSON.stringify(htmlBar)}`,
    );
    await ready(cdp, navigate, "md", MD_READY);
    await ui.shortcut("f");
    await waitFor(cdp, "Markdown Find bar", `!!document.querySelector(${JSON.stringify(FIND)})`);
    const mdPlacement = await evaluateJson(
      cdp,
      "Markdown find placement",
      `document.querySelector(${JSON.stringify(FIND)}).getAttribute('data-vr-find-placement')`,
    );
    check(
      mdPlacement === "toolbar" && (await findBarCount(cdp)) === 1,
      "Markdown bar is not the single toolbar bar",
    );

    await ready(cdp, navigate, "txt", SOURCE);
    const original = await editorText(cdp);
    await ui.shortcut("f");
    await waitFor(cdp, "TXT Find bar", `!!document.querySelector(${JSON.stringify(FIND)})`);
    const txtBar = await evaluateJson(
      cdp,
      "TXT find placement",
      `({ floating: document.querySelectorAll('[data-vr-find-placement="floating"]').length, toolbar: document.querySelectorAll('[data-vr-find-placement="toolbar"]').length, replaceRow: !!document.querySelector(${JSON.stringify(REPLACE_ROW)}) })`,
    );
    check(
      txtBar.floating === 1 && txtBar.toolbar === 0 && !txtBar.replaceRow,
      `TXT bar placement ${JSON.stringify(txtBar)}`,
    );
    receipts.placement = { html: "toolbar", md: "toolbar", txt: "floating", singleBar: true };

    // Focus on open: typing lands in the query field, not the document.
    check(
      (await evaluateJson(
        cdp,
        "focused control",
        `document.activeElement?.getAttribute('aria-label')`,
      )) === "Find text",
      "Find query was not focused on open",
    );
    await cdp.send("Input.insertText", { text: "should" });
    await statusIs(cdp, "Match 1 of 2");
    check((await editorText(cdp)) === original, "Typing after Ctrl+F leaked into the document");
    const live = await evaluateJson(
      cdp,
      "live region",
      `(() => { const el = document.querySelector(${JSON.stringify(`${FIND} [role="status"]`)}); return { text: el.textContent, live: el.getAttribute('aria-live') }; })()`,
    );
    check(
      live.live === "polite" && live.text === "Match 1 of 2",
      `Live region ${JSON.stringify(live)}`,
    );
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(cdp, "Escape closes find", `!document.querySelector(${JSON.stringify(FIND)})`);
    await ui.shortcut("f");
    await waitFor(cdp, "Find reopens", `!!document.querySelector(${JSON.stringify(FIND)})`);
    const reopened = await evaluateJson(
      cdp,
      "reopened find",
      `({ value: document.querySelector(${JSON.stringify(FIND_INPUT)}).value, focused: document.activeElement?.getAttribute('aria-label') })`,
    );
    check(
      reopened.value === "" && reopened.focused === "Find text",
      `Reopened find ${JSON.stringify(reopened)}`,
    );
    await cdp.send("Input.insertText", { text: "still" });
    await statusIs(cdp, "Match 1 of 1");
    receipts.focusAndStatus = {
      focusedOnOpen: true,
      leaked: false,
      live: "polite",
      reopenedEmptyAndFocused: true,
    };

    // Find vs Replace mode inside one card.
    await ui.shortcut("h");
    await waitFor(
      cdp,
      "Ctrl+H shows replace in the same card",
      `!!document.querySelector(${JSON.stringify(`${FIND} ${REPLACE_ROW}`)})`,
    );
    check((await findBarCount(cdp)) === 1, "Replace mode opened a second bar");
    await ui.click('button[title="Close find"]');
    await waitFor(cdp, "Done closes find", `!document.querySelector(${JSON.stringify(FIND)})`);
    await ui.shortcut("f");
    await waitFor(
      cdp,
      "Find mode reopens without replace",
      `!!document.querySelector(${JSON.stringify(FIND)}) && !document.querySelector(${JSON.stringify(REPLACE_ROW)})`,
    );
    await closeFindIfOpen(cdp);
    receipts.modes = { replaceInSameCard: true, findModeHasNoReplaceRow: true };

    // Early availability: MDX opens; a format with no find surface does not.
    await ready(cdp, navigate, "mdx", `${ACTIVE}`);
    await ui.shortcut("f");
    await waitFor(cdp, "MDX Find bar", `!!document.querySelector(${JSON.stringify(FIND)})`);
    await closeFindIfOpen(cdp);
    await ready(cdp, navigate, "image", `${ACTIVE}`);
    await ui.shortcut("f");
    await sleep(600);
    check((await findBarCount(cdp)) === 0, "Find opened on a format with no find surface");
    receipts.availability = { mdx: true, image: "no bar" };

    // Document-driven refresh: external disk change re-runs the open query without any bar action.
    await ready(cdp, navigate, "md", MD_READY);
    await ui.click(SHOW_RAW_MD);
    await waitFor(cdp, "Markdown source", `!!document.querySelector(${JSON.stringify(SOURCE)})`);
    await ui.replace(SOURCE, "alpha alpha");
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "saved",
      `window.__viewrightQaText.read(document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath).content === "alpha alpha"`,
    );
    await ui.shortcut("f");
    await waitFor(cdp, "source Find bar", `!!document.querySelector(${JSON.stringify(FIND)})`);
    await ui.replace(FIND_INPUT, "alpha");
    await statusIs(cdp, "Match 1 of 2");
    await writeExternalDisk(cdp, "source-notes.md", () => "alpha alpha alpha alpha");
    await ui.shortcut("r");
    await statusIs(cdp, "Match 1 of 4");
    check((await markCount(cdp)) === 4, "Highlights did not follow the refreshed count");
    receipts.documentDrivenRefresh = {
      before: "Match 1 of 2",
      after: "Match 1 of 4",
      highlights: 4,
    };

    // Surface switch closes find in both directions, an unrelated re-render does not, and a closed bar stays closed.
    await ui.click(SHOW_LIVE_MD);
    await waitFor(
      cdp,
      "live editor",
      `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
    );
    await ui.click(SHOW_RAW_MD);
    await waitFor(cdp, "source again", `!!document.querySelector(${JSON.stringify(SOURCE)})`);
    check((await findBarCount(cdp)) === 0, "Surface switch with find closed opened a bar");
    await ui.shortcut("f");
    await waitFor(
      cdp,
      "Find open for rerender check",
      `!!document.querySelector(${JSON.stringify(FIND)})`,
    );
    await ui.replace(FIND_INPUT, "alpha");
    await statusIs(cdp, "Match 1 of 4");
    await key(cdp, "F3", "F3", 114);
    await statusIs(cdp, "Match 2 of 4");
    await ui.shortcut("e");
    await ui.shortcut("e");
    await sleep(500);
    check(
      (await findBarCount(cdp)) === 1 && (await findStatus(cdp)) === "Match 2 of 4",
      "Unrelated re-render closed or reset Find",
    );
    await ui.click(SHOW_LIVE_MD);
    await waitFor(
      cdp,
      "Find closes source -> live",
      `!document.querySelector(${JSON.stringify(FIND)})`,
    );
    await ui.shortcut("f");
    await waitFor(
      cdp,
      "Find open on live editor",
      `!!document.querySelector(${JSON.stringify(FIND)})`,
    );
    await ui.click(SHOW_RAW_MD);
    await waitFor(
      cdp,
      "Find closes live -> source",
      `!document.querySelector(${JSON.stringify(FIND)})`,
    );
    receipts.markdownSurface = { bothDirections: true, unrelatedRerenderKeepsFind: true };

    await ready(cdp, navigate, "html", HTML_READY);
    await ui.shortcut("f");
    await waitFor(cdp, "HTML Find open", `!!document.querySelector(${JSON.stringify(FIND)})`);
    await ui.click(HTML_TOGGLE);
    await waitFor(
      cdp,
      "HTML source -> Find closes",
      `!document.querySelector(${JSON.stringify(FIND)}) && !!document.querySelector(${JSON.stringify(SOURCE)})`,
    );
    await ui.shortcut("f");
    await waitFor(
      cdp,
      "HTML source Find open",
      `!!document.querySelector(${JSON.stringify(FIND)})`,
    );
    await ui.click(HTML_TOGGLE);
    await waitFor(
      cdp,
      "HTML preview -> Find closes",
      `!document.querySelector(${JSON.stringify(FIND)})`,
    );
    receipts.htmlSurface = { bothDirections: true };

    await ready(cdp, navigate, "mdx", `${ACTIVE} ${MDX_PREVIEW}`);
    await ui.shortcut("f");
    await waitFor(cdp, "MDX Find open", `!!document.querySelector(${JSON.stringify(FIND)})`);
    await ui.click(SHOW_MDX_SOURCE);
    await waitFor(
      cdp,
      "MDX source -> Find closes",
      `!document.querySelector(${JSON.stringify(FIND)}) && !!document.querySelector(${JSON.stringify(SOURCE)})`,
    );
    await ui.shortcut("f");
    await waitFor(cdp, "MDX source Find open", `!!document.querySelector(${JSON.stringify(FIND)})`);
    await ui.click(SHOW_MDX_PREVIEW);
    await waitFor(
      cdp,
      "MDX preview -> Find closes",
      `!document.querySelector(${JSON.stringify(FIND)})`,
    );
    receipts.mdxSurface = { bothDirections: true };
    return receipts;
  } finally {
    await resetQaDisk(cdp);
  }
}

const SCOPE_ONE = 'button[aria-label="Search this tab only"]';
const SCOPE_ALL = 'button[aria-label="Searching all tabs"]';
const allMarks = (cdp) =>
  evaluateJson(
    cdp,
    "all-pane highlights",
    `document.querySelectorAll('.cm-vr-searchMatch').length`,
  );

// useSearchController + useCrossDocSearch: the live provider follows the active tab, and the scope
// toggle searches every open tab in tab order, stepping across tabs and wrapping.
export async function runFindAcrossTabsE2E(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  await ready(cdp, navigate, "txt", SOURCE);
  const first = await activeTab(cdp);
  await ui.replace(SOURCE, "needle one\nhay");
  await ui.shortcut("n");
  await waitFor(
    cdp,
    "second tab active",
    `document.querySelectorAll('[data-vr-tab-path]').length === 2 && document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath !== ${JSON.stringify(first)}`,
  );
  const second = await activeTab(cdp);
  await waitFor(cdp, "second editor", `!!document.querySelector(${JSON.stringify(SOURCE)})`);
  await ui.replace(SOURCE, "needle two\nneedle three\nneedle four");
  const tabLabel = (path) => `[data-vr-tab-path=${JSON.stringify(path)}]`;

  // Live provider follows the active tab.
  await ui.shortcut("f");
  await waitFor(cdp, "Find on second tab", `!!document.querySelector(${JSON.stringify(FIND)})`);
  await ui.replace(FIND_INPUT, "needle");
  await statusIs(cdp, "Match 1 of 3");
  await ui.click(tabLabel(first));
  await waitFor(
    cdp,
    "first tab active",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath === ${JSON.stringify(first)}`,
  );
  await statusIs(cdp, "Match 1 of 1");
  await ui.click(tabLabel(second));
  await statusIs(cdp, "Match 1 of 3");
  receipts.followsActiveTab = { second: "Match 1 of 3", first: "Match 1 of 1" };

  // All-tabs scope aggregates the current tab too (active = second tab).
  await ui.click(SCOPE_ONE);
  await waitFor(cdp, "all-tabs scope", `!!document.querySelector(${JSON.stringify(SCOPE_ALL)})`);
  await statusIs(cdp, "Match 1 of 4");
  check((await activeTab(cdp)) === first, "All-tabs find did not start on the first matching tab");
  receipts.aggregate = { total: "Match 1 of 4", startsOn: "first tab" };

  // No match and empty query produce zero results without activating or highlighting anything.
  await ui.replace(FIND_INPUT, "absent-term");
  await statusIs(cdp, "No matches");
  await waitFor(
    cdp,
    "no highlights",
    `document.querySelectorAll('.cm-vr-searchMatch').length === 0`,
  );
  await ui.replace(FIND_INPUT, "");
  await statusIs(cdp, "No search results");
  check((await allMarks(cdp)) === 0, "Empty query left highlights");
  receipts.zeroResults = { noMatch: "No matches", empty: "No search results" };

  // Closing find clears highlights in every tab.
  await ui.replace(FIND_INPUT, "needle");
  await statusIs(cdp, "Match 1 of 4");
  await waitFor(
    cdp,
    "highlights exist",
    `document.querySelectorAll('.cm-vr-searchMatch').length > 0`,
  );
  await ui.click('button[title="Close find"]');
  await waitFor(cdp, "find closed", `!document.querySelector(${JSON.stringify(FIND)})`);
  await waitFor(
    cdp,
    "highlights cleared in every tab",
    `document.querySelectorAll('.cm-vr-searchMatch').length === 0`,
  );
  for (const path of [first, second]) {
    await ui.click(tabLabel(path));
    await waitFor(
      cdp,
      "tab active",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath === ${JSON.stringify(path)}`,
    );
    check((await allMarks(cdp)) === 0, `Highlights remained in ${path}`);
  }
  receipts.closeClears = true;
  return receipts;
}

// DEFECT PROBE (expected to fail until fixed): in all-tabs scope, Next/Previous must move across tab
// boundaries and stay there. Today useSearchController rebuilds the cross-doc provider when the
// activation changes activePath, which re-runs find and snaps back to match 1 of the first tab.
export async function runFindAcrossTabsSteppingE2E(cdp, navigate) {
  const ui = workflowActions(cdp);
  await ready(cdp, navigate, "txt", SOURCE);
  const first = await activeTab(cdp);
  await ui.replace(SOURCE, "needle one\nhay");
  await ui.shortcut("n");
  await waitFor(
    cdp,
    "second tab active",
    `document.querySelectorAll('[data-vr-tab-path]').length === 2 && document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath !== ${JSON.stringify(first)}`,
  );
  const second = await activeTab(cdp);
  await waitFor(cdp, "second editor", `!!document.querySelector(${JSON.stringify(SOURCE)})`);
  await ui.replace(SOURCE, "needle two\nneedle three\nneedle four");
  await ui.shortcut("f");
  await waitFor(cdp, "Find on second tab", `!!document.querySelector(${JSON.stringify(FIND)})`);
  await ui.replace(FIND_INPUT, "needle");
  await ui.click(SCOPE_ONE);
  await statusIs(cdp, "Match 1 of 4");
  // Next/Previous cross tab boundaries in tab order, wrap, and keep one active tab.
  const steps = [];
  for (const [action, status, tab] of [
    ["next", "Match 2 of 4", second],
    ["next", "Match 3 of 4", second],
    ["next", "Match 4 of 4", second],
    ["next", "Match 1 of 4", first],
    ["prev", "Match 4 of 4", second],
    ["prev", "Match 3 of 4", second],
  ]) {
    await ui.click(`button[aria-label="${action === "next" ? "Next match" : "Previous match"}"]`);
    await statusIs(cdp, status);
    await waitFor(
      cdp,
      `${status} tab`,
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath === ${JSON.stringify(tab)}`,
    );
    steps.push(`${action}:${status}`);
  }

  return { steps };
}

const PALETTE = '[role="dialog"][aria-label="Command palette"]';
const PALETTE_INPUT = 'input[aria-label="Search files and commands"]';
const PALETTE_OPTIONS = `${PALETTE} [role="option"]`;
const DISMISS = '.vr-toast-row:not(.vr-toast-exit) button[aria-label="Dismiss notification"]';

async function openPalette(cdp) {
  await waitFor(cdp, "app mounted", `!!document.querySelector('.vr-app-root')`);
  await key(cdp, "p", "KeyP", 80, CTRL | SHIFT);
  await waitFor(cdp, "palette open", `!!document.querySelector(${JSON.stringify(PALETTE)})`);
}
async function paletteSearch(ui, text) {
  await ui.replace(PALETTE_INPUT, text);
}
async function closePalette(cdp) {
  await key(cdp, "Escape", "Escape", 27);
  await waitFor(cdp, "palette closed", `!document.querySelector(${JSON.stringify(PALETTE)})`);
}
async function paletteHas(cdp, ui, query, label, expected) {
  await paletteSearch(ui, query);
  await waitFor(
    cdp,
    `palette ${expected ? "offers" : "omits"} ${label}`,
    `[...document.querySelectorAll(${JSON.stringify(PALETTE_OPTIONS)})].some((el) => el.textContent.includes(${JSON.stringify(label)})) === ${expected}`,
  );
}

// useCommandPalette + ToastViewport + useFocusTrap: capability-aware commands, toast lifecycle and
// layout, and dialog focus containment, all through the real shell.
export async function runPaletteToastsFocusE2E(cdp, navigate) {
  try {
    const ui = workflowActions(cdp);
    const receipts = {};

    // Palette: icons, Open URL, keyboard shortcuts, Reopen closed tab.
    await ready(cdp, navigate, "txt", SOURCE);
    await openPalette(cdp);
    const icons = await evaluateJson(
      cdp,
      "palette icons",
      `(() => { const rows = [...document.querySelectorAll(${JSON.stringify(PALETTE_OPTIONS)})]; return { rows: rows.length, withIcon: rows.filter((el) => !!el.querySelector('svg')).length }; })()`,
    );
    check(
      icons.rows > 0 && icons.rows === icons.withIcon,
      `Palette icons ${JSON.stringify(icons)}`,
    );
    await paletteHas(cdp, ui, "open url", "Open URL", true);
    await paletteHas(cdp, ui, "reopen closed", "Reopen closed tab", true);
    await paletteHas(cdp, ui, "keyboard shortcuts", "Keyboard shortcuts", true);
    await paletteHas(cdp, ui, "copy document contents", "Copy document contents", true);
    await paletteHas(cdp, ui, "export", "Export as HTML", false);
    await closePalette(cdp);
    receipts.paletteBasics = { rows: icons.rows, everyRowHasIcon: true };

    // Reopen closed tab runs: close the clean document, then restore it from the palette.
    const txtPath = await activeTab(cdp);
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "document closed",
      `![...document.querySelectorAll('[data-vr-tab-path]')].some((el) => el.dataset.vrTabPath === ${JSON.stringify(txtPath)})`,
    );
    await openPalette(cdp);
    await paletteSearch(ui, "reopen closed");
    await key(cdp, "Enter", "Enter", 13);
    await waitFor(
      cdp,
      "tab reopened",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath === ${JSON.stringify(txtPath)}`,
    );
    receipts.reopenClosed = { restored: txtPath };

    // A command runs once: a second Enter in the same instant, while the palette is closing, is dropped.
    const tabsBefore = await evaluateJson(
      cdp,
      "tabs before",
      `document.querySelectorAll('[data-vr-tab-path]').length`,
    );
    await waitFor(cdp, "palette closed", `!document.querySelector(${JSON.stringify(PALETTE)})`);
    await openPalette(cdp);
    await paletteHas(cdp, ui, "new text document", "New text document", true);
    await evaluateJson(
      cdp,
      "double Enter",
      `(() => {
        const input = document.querySelector(${JSON.stringify(PALETTE_INPUT)});
        for (let i = 0; i < 2; i += 1)
          input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,cancelable:true}));
        return true;
      })()`,
    );
    await waitFor(cdp, "palette closed", `!document.querySelector(${JSON.stringify(PALETTE)})`);
    await waitFor(
      cdp,
      "new document opened",
      `document.querySelectorAll('[data-vr-tab-path]').length > ${tabsBefore}`,
    );
    await waitForAnimationFrames(cdp, "double run settle", 10);
    const tabsAfter = await evaluateJson(
      cdp,
      "tabs after",
      `document.querySelectorAll('[data-vr-tab-path]').length`,
    );
    if (tabsAfter !== tabsBefore + 1)
      throw new Error(
        `palette double Enter opened ${tabsAfter - tabsBefore} documents, expected 1`,
      );
    receipts.paletteRunsOnce = { opened: tabsAfter - tabsBefore };

    // Capabilities by format.
    await ready(cdp, navigate, "md", MD_READY);
    await openPalette(cdp);
    await paletteHas(cdp, ui, "copy document contents", "Copy document contents", true);
    await paletteHas(cdp, ui, "export", "Export as HTML", true);
    await paletteHas(cdp, ui, "export", "Export as plain text", true);
    await closePalette(cdp);
    await ready(cdp, navigate, "mdx", `${ACTIVE}`);
    await openPalette(cdp);
    await paletteHas(cdp, ui, "export", "Export as HTML", true);
    await closePalette(cdp);
    await ready(cdp, navigate, "image", `${ACTIVE}`);
    await openPalette(cdp);
    await paletteHas(cdp, ui, "copy document contents", "Copy document contents", false);
    await paletteHas(cdp, ui, "export", "Export as HTML", false);
    await closePalette(cdp);
    await ready(cdp, navigate, "txt", SOURCE);
    await ui.button("New", "aside");
    await ui.button("New DOCX");
    await waitFor(
      cdp,
      "DOCX editor mounted",
      `!!document.querySelector('${ACTIVE} .paged-editor__pages') && !!document.querySelector('button[title="Insert table"]')`,
      15_000,
    );
    await openPalette(cdp);
    await paletteHas(cdp, ui, "save as", "Save As", true);
    await paletteHas(cdp, ui, "print", "Print", true);
    await paletteHas(cdp, ui, "copy document contents", "Copy document contents", false);
    await closePalette(cdp);
    receipts.paletteCapabilities = {
      txt: "copy, no export",
      md: "copy + exports",
      mdx: "exports",
      image: "neither",
      docx: "Save As + Print, no copy",
    };

    // Toasts: success toast dismisses on click, error toast is an alert, info toast expires, stack stays compact.
    await ready(cdp, navigate, "txt", SOURCE);
    await ui.replace(SOURCE, "Toast lifecycle QA");
    await ui.shortcut("s");
    await waitFor(cdp, "saved toast", `!!document.querySelector(${JSON.stringify(DISMISS)})`);
    const saved = (await toastTexts(cdp))[0];
    check(saved.length > 0, "Saved toast had no text");
    await ui.click(DISMISS);
    await waitFor(cdp, "saved toast dismissed", `!document.querySelector('.vr-toast-row')`);

    await evaluateJson(
      cdp,
      "deny clipboard writes",
      `(Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: () => Promise.reject(new Error('denied')) }), true)`,
    );
    await openPalette(cdp);
    await paletteSearch(ui, "copy document contents");
    await key(cdp, "Enter", "Enter", 13);
    await waitFor(
      cdp,
      "error toast is an alert",
      `(() => { const el = document.querySelector('[role="alert"]'); return !!el && el.textContent.includes("Couldn't copy to clipboard"); })()`,
    );
    const live = await evaluateJson(
      cdp,
      "toast live region",
      `document.querySelector('[role="alert"]').closest('[aria-live]')?.getAttribute('aria-live') ?? null`,
    );
    check(live === "polite", `Toast viewport live region ${live}`);
    await ui.click(DISMISS);
    await waitFor(cdp, "error toast dismissed", `!document.querySelector('.vr-toast-row')`);

    await key(cdp, "v", "KeyV", 86, CTRL);
    await waitFor(cdp, "info toast", `document.querySelectorAll('.vr-toast-row').length === 1`);
    const shownAt = Date.now();
    await waitFor(
      cdp,
      "info toast auto-dismisses",
      `document.querySelectorAll('.vr-toast-row').length === 0`,
      8_000,
    );
    const lifetime = Date.now() - shownAt;
    check(lifetime >= 2_000 && lifetime <= 6_000, `Info toast lifetime ${lifetime}ms`);
    receipts.toasts = { saved, errorAlert: true, polite: true, infoLifetimeMs: lifetime };

    await ready(cdp, navigate, "md", MD_READY);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 400,
      height: 320,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await waitForAnimationFrames(cdp, "narrow viewport settled", 4);
    try {
      for (let i = 0; i < 4; i += 1) await key(cdp, "v", "KeyV", 86, CTRL);
      await waitFor(cdp, "toast stack", `document.querySelectorAll('.vr-toast-row').length >= 3`);
      const layout = await evaluateJson(
        cdp,
        "toast layout",
        `(() => { const row = document.querySelector('.vr-toast-row'); const viewport = row.closest('[aria-live]'); const r = viewport.getBoundingClientRect(); const cs = getComputedStyle(viewport); return { innerWidth, innerHeight, width: r.width, height: r.height, left: r.left, right: r.right, overflowY: cs.overflowY, rowHeight: row.getBoundingClientRect().height }; })()`,
      );
      check(
        layout.width <= 384.5 && layout.width <= layout.innerWidth - 31 && layout.width < 384,
        `Toast width ${JSON.stringify(layout)}`,
      );
      check(
        layout.height <= layout.innerHeight - 31 && layout.overflowY === "auto",
        `Toast height ${JSON.stringify(layout)}`,
      );
      check(
        layout.left >= 0 && layout.right <= layout.innerWidth,
        `Toast off-screen ${JSON.stringify(layout)}`,
      );
      check(Math.abs(layout.rowHeight - 40) < 1, `Toast row height ${JSON.stringify(layout)}`);
      receipts.toastLayout = layout;
    } finally {
      await cdp.send("Emulation.clearDeviceMetricsOverride");
      await waitForAnimationFrames(cdp, "viewport restored", 4);
    }

    // Focus trap: the shortcut help dialog contains Tab in both directions and returns focus to the opener.
    await waitFor(
      cdp,
      "toasts cleared",
      `document.querySelectorAll('.vr-toast-row').length === 0`,
      10_000,
    );
    await ready(cdp, navigate, "txt", SOURCE);
    await evaluateJson(
      cdp,
      "focus outside opener",
      `(document.querySelector('button[aria-label="Settings"], button[aria-label^="Show sidebar"], aside button')?.focus(), document.activeElement?.tagName)`,
    );
    const opener = await evaluateJson(
      cdp,
      "opener identity",
      `(document.activeElement.setAttribute('data-qa-opener', '1'), true)`,
    );
    check(opener, "No opener to focus");
    await key(cdp, "?", "Slash", 191, SHIFT);
    await waitFor(cdp, "help dialog", `!!document.querySelector(${JSON.stringify(HELP)})`);
    const firstFocused = await evaluateJson(
      cdp,
      "first control focused",
      `(() => { const d = document.querySelector(${JSON.stringify(HELP)}); const items = [...d.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]; return items.length > 1 && document.activeElement === items[0]; })()`,
    );
    check(firstFocused, "Dialog did not focus its first control");
    await evaluateJson(
      cdp,
      "focus last control",
      `(() => { const d = document.querySelector(${JSON.stringify(HELP)}); const items = [...d.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]; items[items.length - 1].focus(); return true; })()`,
    );
    await key(cdp, "Tab", "Tab", 9);
    check(
      await evaluateJson(
        cdp,
        "Tab wraps to first",
        `(() => { const d = document.querySelector(${JSON.stringify(HELP)}); const items = [...d.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]; return document.activeElement === items[0]; })()`,
      ),
      "Tab off the last control did not wrap to the first",
    );
    await key(cdp, "Tab", "Tab", 9, SHIFT);
    check(
      await evaluateJson(
        cdp,
        "Shift+Tab wraps to last",
        `(() => { const d = document.querySelector(${JSON.stringify(HELP)}); const items = [...d.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]; return document.activeElement === items[items.length - 1]; })()`,
      ),
      "Shift+Tab off the first control did not wrap to the last",
    );
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(cdp, "help closed", `!document.querySelector(${JSON.stringify(HELP)})`);
    await waitFor(
      cdp,
      "focus restored to opener",
      `document.activeElement?.getAttribute('data-qa-opener') === '1'`,
    );
    receipts.focusTrap = {
      firstFocused: true,
      tabWraps: true,
      shiftTabWraps: true,
      restored: true,
    };
    return receipts;
  } finally {
    await resetQaDisk(cdp);
  }
}
