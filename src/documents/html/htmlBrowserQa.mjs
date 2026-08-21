#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  connect,
  evaluate,
  evaluateJson,
  findBrowser,
  getFreePort,
  key,
  screenshot,
  stopProcessTreeByProfile,
  waitFor,
  waitForAnimationFrames,
  waitForHttp,
  waitForPage,
} from "../../../scripts/qa-browser-functional-helpers.mjs";

const root = process.cwd();
const appPort = getFreePort();
const baseUrl = `http://127.0.0.1:${appPort}/?qa=1`;
const appUrl = `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}doc=html`;
const outDir = resolve(".gstack/qa-reports/screenshots");
mkdirSync(outDir, { recursive: true });

const source = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>H3 HTML QA</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;color:#25221d;background:#faf7ef}h1{color:#8f4d2e}main{max-width:700px;margin:auto;background:#fff;padding:24px}a{color:#145da0}</style>
</head><body><h1>H3 Visual Entry</h1><p>Editable body text <a href="https://example.com/untouched">original link label</a></p><p><img alt="safe pixel" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="></p><my-widget data-state="locked">Locked island</my-widget></body></html>`;

const debugPort = getFreePort();
const profileDir = resolve(`.cache/qa-html-profile-${debugPort}`);
rmSync(profileDir, { recursive: true, force: true });
mkdirSync(profileDir, { recursive: true });
const build = spawnSync(process.execPath, [resolve("node_modules/vite/bin/vite.js"), "build"], {
  cwd: root,
  env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
  stdio: "inherit",
  windowsHide: true,
});
if (build.status !== 0) throw new Error(`Vite QA build failed with exit code ${build.status ?? 1}`);
const vite = spawn(
  process.execPath,
  [
    resolve("node_modules/vite/bin/vite.js"),
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    String(appPort),
    "--strictPort",
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_VIEWRIGHT_BROWSER_QA: "1" },
    stdio: "ignore",
    windowsHide: true,
  },
);
const browser = spawn(
  findBrowser(),
  [
    "--headless=new",
    "--disable-gpu",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-extensions",
    "--disable-sync",
    "--no-default-browser-check",
    "--no-first-run",
    "--force-device-scale-factor=1",
    "--remote-allow-origins=*",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    "--window-size=1100,900",
    "about:blank",
  ],
  { stdio: "ignore", windowsHide: true },
);
browser.unref?.();

function mouseEvent(cdp, type, x, y, clickCount = 1, buttons = type === "mousePressed" ? 1 : 0) {
  return cdp.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: "left",
    buttons,
    clickCount,
  });
}

async function doubleClick(cdp, x, y) {
  await mouseEvent(cdp, "mouseMoved", x, y);
  await mouseEvent(cdp, "mousePressed", x, y, 1);
  await mouseEvent(cdp, "mouseReleased", x, y, 1);
  await sleep(60);
  await mouseEvent(cdp, "mousePressed", x, y, 2);
  await mouseEvent(cdp, "mouseReleased", x, y, 2);
}

async function typeText(cdp, text) {
  await cdp.send("Input.insertText", { text });
}

async function waitForPreviewReady(cdp, title, { bridge = false }) {
  await waitFor(
    cdp,
    `${title} bridge marker/session`,
    `(() => {
      const iframe = document.querySelector(${JSON.stringify(`iframe[title="${title}"]`)});
      if (!(iframe instanceof HTMLIFrameElement)) return false;
      const srcdoc = iframe.getAttribute("srcdoc") ?? "";
      const parsed = new DOMParser().parseFromString(srcdoc, 'text/html');
      parsed.querySelectorAll('script,style').forEach((node) => node.remove());
      const authoredContent = (parsed.body?.innerText ?? parsed.body?.textContent ?? '').trim();
      if (!authoredContent) return false;
      if (!${bridge ? "true" : "false"}) return true;
      return Boolean(srcdoc.match(/const sessionId = [^;]+;/) &&
        srcdoc.includes("viewright:interactive-html-surface") &&
        srcdoc.includes("viewright:interactive-html-edit-visual"));
    })()`,
  );
  await waitForAnimationFrames(cdp, `${title} child document painted`, 6);
  await sleep(500);
}

async function dispatchPreviewDoubleClick(cdp, title) {
  const iframe = await evaluateJson(
    cdp,
    "HTML preview iframe bounds",
    `document.querySelector(${JSON.stringify(`iframe[title="${title}"]`)})?.getBoundingClientRect().toJSON()`,
  );
  if (!iframe || iframe.width <= 0 || iframe.height <= 0)
    throw new Error(`Cannot double-click HTML preview: ${JSON.stringify(iframe)}`);
  await doubleClick(cdp, iframe.left + Math.min(100, iframe.width / 2), iframe.top + 50);
}

async function openInlineEditor(cdp, title) {
  await evaluate(
    cdp,
    "capture HTML inline edit bridge evidence",
    `(() => {
      if (window.__vrQaEditCaptureInstalled) return;
      window.__vrQaEditCaptureInstalled = true;
      window.addEventListener('message', (event) => {
        if (event.data?.type === 'viewright:interactive-html-edit-visual') window.__vrQaEditMessage = event.data;
      });
    })()`,
  );
  for (let attempt = 0; attempt < 3; attempt++) {
    await dispatchPreviewDoubleClick(cdp, title);
    try {
      await waitFor(
        cdp,
        `${title} inline editor attempt ${attempt + 1}`,
        `!!document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')`,
        2_000,
      );
      return;
    } catch {
      await sleep(300);
    }
  }
  await screenshot(cdp, outDir, "viewright-h3-html-inline-failed.png");
  const message = await evaluateJson(
    cdp,
    "failed HTML inline bridge evidence",
    "window.__vrQaEditMessage ?? null",
  );
  throw new Error(
    `${title} inline editor did not appear after three native double-click attempts: ${JSON.stringify(message)}`,
  );
}

const richSource = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Rich QA</title></head>
<body><h1>Rich QA</h1>
<p id="lead" data-keep="lead">Lead with <a href="https://example.com/original" data-keep="anchor">a link</a> and tail.</p>
<p data-keep="pic"><img src="https://example.com/original.png" alt="pic" width="80" height="40" data-keep="img"></p>
<p data-keep="plain">Untouched paragraph.</p></body></html>`;

const structuralSource = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>H3 HTML Structural QA</title></head>
<body><h1>Structural QA</h1><table id="grid"><tr><td data-keep="a1">A1</td><td data-keep="a2">A2</td></tr><tr><td data-keep="b1">B1</td><td data-keep="b2">B2</td></tr></table><ul id="items"><li data-keep="i1">Item one</li><li data-keep="i2">Item two</li></ul></body></html>`;

async function setSource(cdp, text = source, marker = "H3 Visual Entry") {
  await evaluate(cdp, "focus HTML source editor", "document.querySelector('.cm-content')?.focus()");
  await key(cdp, "a", "KeyA", 65, 2);
  await cdp.send("Input.insertText", { text });
  await waitFor(
    cdp,
    "HTML QA source inserted",
    `document.querySelector('.cm-content')?.textContent.includes(${JSON.stringify(marker)})`,
  );
}

let cdp;
try {
  await waitForHttp(appUrl);
  const page = await waitForPage(debugPort);
  cdp = await connect(page.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.navigate", { url: appUrl });
  await waitFor(
    cdp,
    "app or first-run license",
    `document.querySelector('[data-vr-content-plane]') || document.body?.innerText.includes('Agree & continue')`,
  );
  if (
    await evaluate(
      cdp,
      "license state",
      "document.body?.innerText.includes('Agree & continue') ?? false",
    )
  ) {
    await evaluate(
      cdp,
      "accept license choices",
      `(() => { document.querySelector('input[value="individual"]')?.click(); document.querySelector('input[type="checkbox"]')?.click(); })()`,
    );
    await evaluate(
      cdp,
      "accept license",
      `([...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Agree & continue')))?.click()`,
    );
    await waitFor(cdp, "app after license", "!!document.querySelector('[data-vr-content-plane]')");
  }
  await waitFor(
    cdp,
    "interactive HTML preview",
    `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
  );
  await waitForPreviewReady(cdp, "Interactive HTML preview", { bridge: true });
  const evidence = {
    appUrl,
    sourceInjected: false,
    interactiveBlock: {},
    safeBlock: {},
    screenshots: [],
  };
  evidence.screenshots.push(
    await screenshot(cdp, outDir, "viewright-h3-html-interactive-before.png"),
  );

  await evaluate(
    cdp,
    "open HTML source",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(cdp, "HTML source drawer", "!!document.querySelector('.cm-editor')");
  await setSource(cdp);
  evidence.sourceInjected = true;
  await evaluate(
    cdp,
    "close HTML source",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(
    cdp,
    "interactive preview after source edit",
    `(() => {
      const iframe = document.querySelector('iframe[title="Interactive HTML preview"]');
      return !document.querySelector('.cm-editor') &&
        (iframe?.getAttribute('srcdoc') ?? '').includes('H3 Visual Entry');
    })()`,
  );
  await waitForPreviewReady(cdp, "Interactive HTML preview", { bridge: true });
  // `srcdoc` changes before Chromium commits its opaque child document.
  await sleep(1_500);
  await openInlineEditor(cdp, "Interactive HTML preview");
  const liveHeadingBefore = await evaluateJson(
    cdp,
    "live H1 authoring baseline",
    `(() => {
      const row = document.querySelector('[data-testid="html-rich-edit-row"]');
      const chrome = row?.previousElementSibling;
      const toolbar = row?.querySelector('[role="toolbar"][aria-label="HTML rich edit"]');
      const h1 = document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror h1');
      const editor = document.querySelector('[data-testid="html-safe-block-editor"]');
      const source = document.querySelector('iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc') ?? '';
      const rowRect = row?.getBoundingClientRect();
      const chromeRect = chrome?.getBoundingClientRect();
      const toolbarRect = toolbar?.getBoundingClientRect();
      const editorRect = editor?.getBoundingClientRect();
      return {
        authoringRowBelowChrome: !!rowRect && !!chromeRect && chrome?.classList.contains('vr-document-toolbar') && rowRect.top >= chromeRect.bottom - 1,
        toolbarContained: !!rowRect && !!toolbarRect && toolbarRect.top >= rowRect.top - 1 && toolbarRect.bottom <= rowRect.bottom + 1,
        editorBelowAuthoringRow: !!rowRect && !!editorRect && editorRect.top >= rowRect.bottom - 1,
        visibleToolbarButtons: toolbar?.querySelectorAll('button').length ?? 0,
        h1: !!h1,
        fontSize: h1 ? getComputedStyle(h1).fontSize : '',
        canonicalHasHeading: source.includes('H3 Visual Entry'),
        canonicalRevision: Array.from(source).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0),
      };
    })()`,
  );
  if (
    !liveHeadingBefore.authoringRowBelowChrome ||
    !liveHeadingBefore.toolbarContained ||
    !liveHeadingBefore.editorBelowAuthoringRow ||
    liveHeadingBefore.visibleToolbarButtons < 5 ||
    !liveHeadingBefore.h1 ||
    !liveHeadingBefore.canonicalHasHeading
  ) {
    throw new Error(`HTML authoring-row/H1 baseline failed: ${JSON.stringify(liveHeadingBefore)}`);
  }
  await evaluate(
    cdp,
    "open live block-type menu",
    `document.querySelector('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Block type"]')?.click()`,
  );
  await waitFor(
    cdp,
    "live H2 menu action",
    `[...document.querySelectorAll('[role="menuitem"]')].some((item) => item.textContent?.trim() === '<h2>')`,
  );
  await evaluate(
    cdp,
    "rename live H1 to H2",
    `([...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent?.trim() === '<h2>'))?.click()`,
  );
  const liveHeadingAfter = await evaluateJson(
    cdp,
    "live H2 before Done",
    `(() => {
      const h2 = document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror h2');
      const source = document.querySelector('iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc') ?? '';
      return {
        h2: !!h2,
        fontSize: h2 ? getComputedStyle(h2).fontSize : '',
        heading2Active: document.querySelector('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Block type"]')?.textContent?.includes('<h2>') ?? false,
        canonicalRevision: Array.from(source).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0),
      };
    })()`,
  );
  if (
    !liveHeadingAfter.h2 ||
    !liveHeadingAfter.heading2Active ||
    liveHeadingAfter.canonicalRevision !== liveHeadingBefore.canonicalRevision ||
    liveHeadingAfter.fontSize === liveHeadingBefore.fontSize
  ) {
    throw new Error(
      `HTML live H1→H2 acceptance failed: ${JSON.stringify({ liveHeadingBefore, liveHeadingAfter })}`,
    );
  }
  evidence.interactiveBlock.liveHeading = { before: liveHeadingBefore, after: liveHeadingAfter };
  const interactiveEditorStyle = await evaluateJson(
    cdp,
    "Interactive editor inherited surface",
    `(() => {
      const editor = document.querySelector('[data-testid="html-safe-block-editor"]');
      const prose = editor?.querySelector('.ProseMirror');
      return {
        backgroundColor: editor ? getComputedStyle(editor).backgroundColor : '',
        color: prose ? getComputedStyle(prose).color : '',
      };
    })()`,
  );
  if (
    interactiveEditorStyle.backgroundColor !== "rgb(250, 247, 239)" ||
    interactiveEditorStyle.color !== "rgb(143, 77, 46)"
  ) {
    throw new Error(
      `Interactive editor lost author contrast: ${JSON.stringify(interactiveEditorStyle)}`,
    );
  }
  evidence.screenshots.push(
    await screenshot(cdp, outDir, "viewright-h3-html-interactive-inline-editor.png"),
  );
  await evaluate(
    cdp,
    "focus Interactive block",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await typeText(cdp, "Cancelled Interactive body");
  await evaluate(
    cdp,
    "cancel Interactive block",
    `([...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].find((b) => b.textContent === 'Cancel'))?.click()`,
  );
  await waitFor(
    cdp,
    "Interactive Cancel leaves rendered source untouched",
    `!document.querySelector('[data-testid="html-safe-block-editor"]') && !(document.querySelector('iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Cancelled Interactive body')`,
  );
  await openInlineEditor(cdp, "Interactive HTML preview");
  await evaluate(
    cdp,
    "focus reopened Interactive block",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await typeText(cdp, "Committed Interactive body");
  await evaluate(
    cdp,
    "commit Interactive block",
    `([...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].find((b) => b.textContent === 'Done'))?.click()`,
  );
  await waitFor(
    cdp,
    "Interactive Done source applied",
    `(document.querySelector('iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Committed Interactive body') && !document.querySelector('[data-testid="html-safe-block-editor"]')`,
  );
  // A committed rendered-pane edit must SURVIVE a re-render that still carries the pre-edit prop.
  // `onChange` writes through a ref without re-rendering App, so the pane's `text` prop stays stale;
  // the snapshot effect used to read those stale bytes and revert the edit. Toggling the source
  // drawer re-runs that effect (drawerOpen is one of its dependencies), so open-then-close is the
  // cheapest faithful reproduction of "edited, clicked away, came back and the edit was gone".
  await evaluate(
    cdp,
    "reopen source drawer after commit",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(cdp, "source drawer reopened", "!!document.querySelector('.cm-editor')");
  await evaluate(
    cdp,
    "close source drawer after commit",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(
    cdp,
    "committed Interactive edit survives a stale-prop rebuild",
    `(document.querySelector('iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Committed Interactive body')`,
  );
  evidence.interactiveBlock = {
    liveHeading: { before: liveHeadingBefore, after: liveHeadingAfter },
    cancelPreservedSource: true,
    doneApplied: true,
    doneSurvivedRebuild: true,
    editorStyle: interactiveEditorStyle,
    refusalAbsent: true,
  };
  await evaluate(
    cdp,
    "switch to Safe",
    `document.querySelector('button[role="switch"][aria-label*="Switch to Safe"]')?.click()`,
  );
  await waitFor(cdp, "Safe preview", `!!document.querySelector('iframe[title="HTML preview"]')`);
  await waitForPreviewReady(cdp, "HTML preview", {});
  await openInlineEditor(cdp, "HTML preview");
  await evaluate(
    cdp,
    "focus Safe block",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await typeText(cdp, "Cancelled Safe body");
  await waitFor(
    cdp,
    "Safe Cancel draft updated",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.textContent.includes("Cancelled Safe body")`,
  );
  await evaluate(
    cdp,
    "cancel Safe block",
    `([...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].find((b) => b.textContent === 'Cancel'))?.click()`,
  );
  await waitFor(
    cdp,
    "Safe block editor closed after Cancel",
    `!document.querySelector('[data-testid="html-safe-block-editor"]')`,
  );
  evidence.safeBlock = await evaluateJson(
    cdp,
    "Safe Cancel result",
    `({ editorGoneAfterCancel: !document.querySelector('[data-testid="html-safe-block-editor"]'), visualAbsent: !document.querySelector('[data-testid="html-visual-editor"]'), cancelDidNotRefresh: !(document.querySelector('iframe[title="HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Cancelled Safe body') })`,
  );
  await openInlineEditor(cdp, "HTML preview");
  await evaluate(
    cdp,
    "focus reopened Safe block",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.focus()`,
  );
  await key(cdp, "a", "KeyA", 65, 2);
  await typeText(cdp, "Committed Safe body");
  await waitFor(
    cdp,
    "Safe block draft updated",
    `document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.textContent.includes("Committed Safe body")`,
  );
  await evaluate(
    cdp,
    "commit Safe block",
    `([...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].find((b) => b.textContent === 'Done'))?.click()`,
  );
  await waitFor(
    cdp,
    "Safe Done source applied",
    `(document.querySelector('iframe[title="HTML preview"]')?.getAttribute('srcdoc') ?? '').includes('Committed Safe body')`,
  );
  try {
    await waitFor(
      cdp,
      "Safe block editor closed after Done",
      `!document.querySelector('[data-testid="html-safe-block-editor"]')`,
    );
  } catch (error) {
    const state = await evaluateJson(
      cdp,
      "Safe Done editor state",
      `({ text: document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.textContent ?? null, alert: document.querySelector('[data-testid="html-safe-block-editor"] [role="alert"]')?.textContent ?? null })`,
    );
    throw new Error(`${error.message}: ${JSON.stringify(state)}`);
  }
  evidence.safeBlock.doneApplied = true;

  // ── Page-builder scenario: contextual structural surgery in the real browser ──
  // Load a table + list document, open a CELL, and drive the contextual toolbar.
  // Each click is one atomic transaction through commitHtmlMutation; the assertions
  // below prove source fidelity (untouched data-keep attributes survive verbatim)
  // rather than merely "the DOM changed".
  const srcdocOf = (title) =>
    `(document.querySelector('iframe[title="${title}"]')?.getAttribute('srcdoc') ?? '')`;
  await evaluate(
    cdp,
    "open source for structural fixture",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(
    cdp,
    "source drawer for structural fixture",
    "!!document.querySelector('.cm-editor')",
  );
  await setSource(cdp, structuralSource, "Structural QA");
  await evaluate(
    cdp,
    "close source for structural fixture",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(
    cdp,
    "structural fixture rendered",
    `!document.querySelector('.cm-editor') && ${srcdocOf("HTML preview")}.includes('Structural QA')`,
  );
  await waitForPreviewReady(cdp, "HTML preview", {});
  // The preview rebuild is debounced; opening the block editor before it settles
  // lets a late rebuild tear the editor down mid-scenario.
  await sleep(2_000);

  const openCellEditor = async () => {
    const box = await evaluateJson(
      cdp,
      "cell A1 viewport box",
      `(() => {
        const iframe = document.querySelector('iframe[title="HTML preview"]');
        const doc = iframe?.contentDocument;
        const cell = doc?.querySelector('td[data-keep="a1"]');
        if (!iframe || !cell) return null;
        const f = iframe.getBoundingClientRect();
        const c = cell.getBoundingClientRect();
        return { x: f.left + c.left + c.width / 2, y: f.top + c.top + c.height / 2 };
      })()`,
    );
    if (!box) throw new Error("Could not locate table cell A1 in the Safe preview.");
    for (let attempt = 0; attempt < 3; attempt++) {
      await doubleClick(cdp, box.x, box.y);
      try {
        await waitFor(
          cdp,
          `cell editor attempt ${attempt + 1}`,
          `!!document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')`,
          2_000,
        );
        return;
      } catch {
        await sleep(300);
      }
    }
    await screenshot(cdp, outDir, "viewright-h3-html-structural-failed.png");
    throw new Error("Table cell did not open the contextual block editor.");
  };

  await openCellEditor();
  const toolbar = await evaluateJson(
    cdp,
    "contextual structural toolbar",
    `[...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].map((b) => b.getAttribute('aria-label')).filter(Boolean)`,
  );
  for (const label of ["Row", "Column"]) {
    if (!toolbar.includes(label))
      throw new Error(`Table toolbar missing ${label} trigger: ${JSON.stringify(toolbar)}`);
  }
  evidence.screenshots.push(
    await screenshot(cdp, outDir, "viewright-h3-html-structural-toolbar.png"),
  );

  // Each committed structural transaction closes the block editor, and a late
  // debounced rebuild can close it too — so always prove the editor is open and
  // the control is present before clicking, instead of silently no-opping.
  const structuralMenus = {};
  const structuralTableState = () => `(() => {
    const s = ${srcdocOf("HTML preview")};
    const doc = new DOMParser().parseFromString(s, 'text/html');
    const grid = doc.querySelector('#grid');
    return {
      rows: grid?.querySelectorAll('tr').length ?? 0,
      cells: grid?.querySelectorAll('td').length ?? 0,
      editorOpen: !!document.querySelector('[data-testid="html-safe-block-editor"]'),
      alert: document.querySelector('[data-testid="html-safe-block-editor"] [role="alert"]')?.textContent ?? null,
      table: grid?.outerHTML.slice(0, 400) ?? null,
    };
  })()`;
  const clickStructural = async (label) => {
    if (
      !(await evaluateJson(
        cdp,
        `editor open before ${label}`,
        `!!document.querySelector('[data-testid="html-safe-block-editor"]')`,
      ))
    )
      await openCellEditor();
    const surface = label.toLowerCase().includes("column") ? "Column" : "Row";
    await waitFor(
      cdp,
      `${surface} trigger present for ${label}`,
      `!!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="${surface}"]')`,
    );
    await evaluate(
      cdp,
      `open ${surface} menu for ${label}`,
      `document.querySelector('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="${surface}"]')?.click()`,
    );
    await waitFor(
      cdp,
      `${surface} menu open for ${label}`,
      `!!document.querySelector('[role="menu"][aria-label="${surface}"]')`,
    );
    await waitFor(
      cdp,
      `${label} menuitem present`,
      `!![...document.querySelectorAll('[role="menu"][aria-label="${surface}"] [role="menuitem"]')].find((item) => item.textContent?.trim() === ${JSON.stringify(label)})`,
    );
    structuralMenus[surface] = await evaluateJson(
      cdp,
      `${surface} menu evidence`,
      `[...document.querySelectorAll('[role="menu"][aria-label="${surface}"] [role="menuitem"]')].map((item) => item.textContent?.trim()).filter(Boolean)`,
    );
    await evaluate(
      cdp,
      `click ${label}`,
      `([...document.querySelectorAll('[role="menu"][aria-label="${surface}"] [role="menuitem"]')].find((item) => item.textContent?.trim() === ${JSON.stringify(label)}))?.click()`,
    );
  };

  await clickStructural("Insert table column");
  const structuralState = async (label) => evaluateJson(cdp, label, structuralTableState());
  try {
    await waitFor(
      cdp,
      "column insert reached the rendered source",
      `(() => { const s = ${srcdocOf("HTML preview")}; const doc = new DOMParser().parseFromString(s, 'text/html'); const grid = doc.querySelector('#grid'); return grid?.querySelectorAll('td').length === 6 && !!grid?.querySelector('[data-keep="a2"]') && !!grid?.querySelector('[data-keep="b2"]'); })()`,
    );
  } catch (error) {
    throw new Error(
      `${error.message}: ${JSON.stringify(await structuralState("column insert failure state"))}`,
    );
  }
  // A committed structural transaction closes the block editor, so reopen the cell
  // before driving the next contextual action.
  await clickStructural("Insert table row below");
  try {
    await waitFor(
      cdp,
      "row insert reached the rendered source",
      `(() => { const s = ${srcdocOf("HTML preview")}; const doc = new DOMParser().parseFromString(s, 'text/html'); const grid = doc.querySelector('#grid'); return grid?.querySelectorAll('tr').length === 3 && grid?.querySelectorAll('td').length === 9; })()`,
    );
  } catch (error) {
    const state = await evaluateJson(cdp, "row insert failure state", structuralTableState());
    throw new Error(`${error.message}: ${JSON.stringify(state)}`);
  }
  const afterStructural = await evaluateJson(
    cdp,
    "structural fidelity evidence",
    `(() => { const s = ${srcdocOf("HTML preview")}; const doc = new DOMParser().parseFromString(s, 'text/html'); const grid = doc.querySelector('#grid'); return {
        cells: grid?.querySelectorAll('td').length ?? 0,
        rows: grid?.querySelectorAll('tr').length ?? 0,
        keptAttributes: ['a1','a2','b1','b2'].every((k) => !!grid?.querySelector('[data-keep="' + k + '"]')),
        titleIntact: s.includes('<title>H3 HTML Structural QA</title>'),
      }; })()`,
  );
  if (!afterStructural.keptAttributes || !afterStructural.titleIntact)
    throw new Error(`Structural ops damaged untouched source: ${JSON.stringify(afterStructural)}`);
  evidence.screenshots.push(
    await screenshot(cdp, outDir, "viewright-h3-html-structural-after.png"),
  );

  // Undo must walk both transactions back to the exact pre-edit source (multi-patch inverse).
  // Undo is ignored while a block draft is open, so close the editor first, then
  // drive the same global events the app's keyboard shortcuts dispatch.
  await evaluate(
    cdp,
    "close block editor before undo",
    `([...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].find((b) => b.textContent === 'Cancel'))?.click()`,
  );
  await waitFor(
    cdp,
    "block editor closed before undo",
    `!document.querySelector('[data-testid="html-safe-block-editor"]')`,
  );
  await evaluate(cdp, "undo structural row", `window.dispatchEvent(new Event('viewright:undo'))`);
  await sleep(300);
  await evaluate(
    cdp,
    "undo structural column",
    `window.dispatchEvent(new Event('viewright:undo'))`,
  );
  await waitFor(
    cdp,
    "undo walked both structural transactions back",
    `(() => { const s = ${srcdocOf("HTML preview")}; const doc = new DOMParser().parseFromString(s, 'text/html'); const grid = doc.querySelector('#grid'); return grid?.querySelectorAll('td').length === 4 && grid?.querySelectorAll('tr').length === 2; })()`,
  );
  const afterUndo = await evaluateJson(
    cdp,
    "undo evidence",
    `(() => { const s = ${srcdocOf("HTML preview")}; const doc = new DOMParser().parseFromString(s, 'text/html'); const grid = doc.querySelector('#grid'); return { cells: grid?.querySelectorAll('td').length ?? 0, rows: grid?.querySelectorAll('tr').length ?? 0 }; })()`,
  );

  // List surface: open a list item and confirm its own contextual actions.
  const listContext = await (async () => {
    const box = await evaluateJson(
      cdp,
      "list item viewport box",
      `(() => {
        const iframe = document.querySelector('iframe[title="HTML preview"]');
        const doc = iframe?.contentDocument;
        const item = doc?.querySelector('li[data-keep="i1"]');
        if (!iframe || !item) return null;
        const f = iframe.getBoundingClientRect();
        const c = item.getBoundingClientRect();
        return { x: f.left + c.left + Math.min(30, c.width / 2), y: f.top + c.top + c.height / 2 };
      })()`,
    );
    if (!box) return { toolbar: [], menuItems: [] };
    for (let attempt = 0; attempt < 3; attempt++) {
      await doubleClick(cdp, box.x, box.y);
      try {
        await waitFor(
          cdp,
          `list editor attempt ${attempt + 1}`,
          `!!document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')`,
          2_000,
        );
        break;
      } catch {
        await sleep(300);
      }
    }
    const toolbarLabels = await evaluateJson(
      cdp,
      "list contextual toolbar",
      `[...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].map((b) => b.getAttribute('aria-label')).filter(Boolean)`,
    );
    if (!toolbarLabels.includes("Item"))
      throw new Error(`List toolbar missing Item trigger: ${JSON.stringify(toolbarLabels)}`);
    await evaluate(
      cdp,
      "open Item menu",
      `document.querySelector('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Item"]')?.click()`,
    );
    await waitFor(
      cdp,
      "Item menu open",
      `!!document.querySelector('[role="menu"][aria-label="Item"]')`,
    );
    const menuItems = await evaluateJson(
      cdp,
      "list Item menu evidence",
      `[...document.querySelectorAll('[role="menu"][aria-label="Item"] [role="menuitem"]')].map((item) => item.textContent?.trim()).filter(Boolean)`,
    );
    for (const label of ["Insert list item", "Delete list item"]) {
      if (!menuItems.includes(label))
        throw new Error(`Item menu missing ${label}: ${JSON.stringify(menuItems)}`);
    }
    await evaluate(
      cdp,
      "close list editor after Item menu evidence",
      `([...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].find((b) => b.textContent === 'Cancel'))?.click()`,
    );
    await waitFor(
      cdp,
      "list editor closed after Item menu evidence",
      `!document.querySelector('[data-testid="html-safe-block-editor"]')`,
    );
    return { toolbar: toolbarLabels, menuItems };
  })();

  evidence.structural = {
    tableToolbar: toolbar.filter((l) => l === "Row" || l === "Column"),
    tableMenuItems: structuralMenus,
    listToolbar: listContext.toolbar.filter((l) => l === "Item"),
    listMenuItems: listContext.menuItems,
    afterStructural,
    afterUndo,
  };

  // ── Reachability scenario: link + image editing must OPEN THE EDITOR ──
  // Regression guard for two defects: double-clicking a link used to navigate the
  // app away instead of editing; double-clicking an image did nothing because the
  // locator only matched a text node's parent. Both must now open the block editor
  // and expose their contextual control.
  await evaluate(
    cdp,
    "open source for rich fixture",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(cdp, "source drawer for rich fixture", "!!document.querySelector('.cm-editor')");
  await setSource(cdp, richSource, "Rich QA");
  await evaluate(
    cdp,
    "close source for rich fixture",
    `document.querySelector('button[aria-label="Toggle source"]')?.click()`,
  );
  await waitFor(
    cdp,
    "rich fixture rendered",
    `!document.querySelector('.cm-editor') && ${srcdocOf("HTML preview")}.includes('Rich QA')`,
  );
  await waitForPreviewReady(cdp, "HTML preview", {});
  await sleep(2_000);

  const openByCenter = async (selector, label) => {
    const box = await evaluateJson(
      cdp,
      `${label} box`,
      `(() => {
        const iframe = document.querySelector('iframe[title="HTML preview"]');
        const el = iframe?.contentDocument?.querySelector(${JSON.stringify(selector)});
        if (!iframe || !el) return null;
        const f = iframe.getBoundingClientRect();
        const c = el.getBoundingClientRect();
        return { x: f.left + c.left + c.width / 2, y: f.top + c.top + c.height / 2 };
      })()`,
    );
    if (!box) throw new Error(`Could not locate ${label} (${selector}).`);
    for (let attempt = 0; attempt < 4; attempt++) {
      await doubleClick(cdp, box.x, box.y);
      try {
        await waitFor(
          cdp,
          `${label} editor attempt ${attempt + 1}`,
          `!!document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')`,
          2_000,
        );
        return;
      } catch {
        await sleep(300);
      }
    }
    await screenshot(cdp, outDir, `viewright-h3-html-rich-${label}-failed.png`);
    const navigated = await evaluateJson(
      cdp,
      `${label} navigated?`,
      `({ tabTitle: document.title, previewGone: !document.querySelector('iframe[title="HTML preview"]') })`,
    );
    throw new Error(`${label}: block editor did not open. State: ${JSON.stringify(navigated)}`);
  };
  const closeEditor = async () => {
    await evaluate(
      cdp,
      "close rich editor",
      `([...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].find((b) => b.textContent === 'Cancel'))?.click()`,
    );
    await waitFor(
      cdp,
      "rich editor closed",
      `!document.querySelector('[data-testid="html-safe-block-editor"]')`,
    );
  };
  const labelsNow = () =>
    evaluateJson(
      cdp,
      "toolbar labels",
      `[...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].map((b) => b.getAttribute('aria-label')).filter(Boolean)`,
    );

  // Link: double-click must EDIT, not navigate.
  await openByCenter('a[data-keep="anchor"]', "link");
  const linkLabels = await labelsNow();
  if (!linkLabels.includes("Edit link") || !linkLabels.includes("Remove link"))
    throw new Error(`Link editor missing link controls: ${JSON.stringify(linkLabels)}`);
  const stillOnDoc = await evaluateJson(
    cdp,
    "still on rich doc",
    `${srcdocOf("HTML preview")}.includes('Rich QA')`,
  );
  if (!stillOnDoc) throw new Error("Double-clicking the link navigated the app away.");
  evidence.screenshots.push(
    await screenshot(cdp, outDir, "viewright-h3-html-rich-link-toolbar.png"),
  );
  await closeEditor();

  // Image: double-click must open the editor with a Replace image control.
  await openByCenter('img[data-keep="img"]', "image");
  const imgLabels = await labelsNow();
  if (!imgLabels.includes("Replace image"))
    throw new Error(`Image editor missing Replace image control: ${JSON.stringify(imgLabels)}`);
  evidence.screenshots.push(
    await screenshot(cdp, outDir, "viewright-h3-html-rich-image-toolbar.png"),
  );
  await closeEditor();

  // Add-link over a selection: open the plain paragraph, select all its text via the editor,
  // click "Add link", enter a URL, Done — the new <a href> must reach canonical source.
  await openByCenter('p[data-keep="plain"]', "addlink");
  // Drag across the first text node with native pointer events so browser selection is delivered
  // through ProseMirror's normal DOM-selection bridge. This exercises toolbar applicability from
  // editor state without calling internal editor handles.
  const pmTextBox = await evaluateJson(
    cdp,
    "prosemirror text box",
    `(() => {
    const pm = document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror');
    if (!pm) return null;
    const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node && !(node.textContent ?? '').trim()) node = walker.nextNode();
    if (!node) return null;
    const range = document.createRange();
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 0) return null;
    return { left: r.left + 1, right: r.right - 1, y: r.top + r.height / 2 };
  })()`,
  );
  if (!pmTextBox) throw new Error("Block editor text node not found for add-link.");
  await mouseEvent(cdp, "mouseMoved", pmTextBox.left, pmTextBox.y);
  await mouseEvent(cdp, "mousePressed", pmTextBox.left, pmTextBox.y, 1);
  await mouseEvent(cdp, "mouseMoved", pmTextBox.right, pmTextBox.y, 1, 1);
  await mouseEvent(cdp, "mouseReleased", pmTextBox.right, pmTextBox.y, 1);
  await waitFor(
    cdp,
    "editor has a non-empty selection",
    `(() => {
    const s = window.getSelection && window.getSelection();
    return !!(s && !s.isCollapsed && document.querySelector('[data-testid="html-safe-block-editor"] .ProseMirror')?.contains(s.anchorNode));
  })()`,
    3000,
  );
  await waitFor(
    cdp,
    "Add link enabled for selection",
    `(() => {
    const button = document.querySelector('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Add link"]');
    return !!button && !button.disabled;
  })()`,
    3000,
  );
  const addLinkButton = await evaluateJson(
    cdp,
    "Add link applicability",
    `(() => { const button = document.querySelector('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Add link"]'); return { present: !!button, disabled: !!button?.disabled }; })()`,
  );
  if (!addLinkButton.present || addLinkButton.disabled)
    throw new Error(
      `Add link did not become applicable to selected text: ${JSON.stringify(addLinkButton)}`,
    );
  await evaluate(
    cdp,
    "click Add link",
    `([...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].find((b) => b.getAttribute('aria-label') === 'Add link'))?.click()`,
  );
  await waitFor(
    cdp,
    "add-link prompt open",
    `!!document.querySelector('[data-testid="html-safe-block-editor"] input[aria-label="Link URL"]')`,
  );
  await evaluate(
    cdp,
    "type url",
    `(() => {
    const input = document.querySelector('[data-testid="html-safe-block-editor"] input[aria-label="Link URL"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'https://example.com/new');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`,
  );
  await evaluate(
    cdp,
    "apply add-link",
    `document.querySelector('[data-testid="html-safe-block-editor"] button[aria-label="Apply prompt"]')?.click()`,
  );
  await evaluate(
    cdp,
    "commit add-link (Done)",
    `([...document.querySelectorAll('[role="toolbar"][aria-label="HTML rich edit"] button')].find((b) => b.textContent === 'Done'))?.click()`,
  );
  await waitFor(
    cdp,
    "new link reached source",
    `${srcdocOf("HTML preview")}.includes('href="https://example.com/new"')`,
    5000,
  );
  const addLinkSource = await evaluateJson(
    cdp,
    "add-link source check",
    `(() => { const s = ${srcdocOf("HTML preview")}; return { hasLink: s.includes('href="https://example.com/new"'), keptSiblings: ['lead', 'pic'].every((k) => s.includes('data-keep="' + k + '"')) }; })()`,
  );
  if (!addLinkSource.hasLink || !addLinkSource.keptSiblings)
    throw new Error(`Add-link changed sibling source blocks: ${JSON.stringify(addLinkSource)}`);

  evidence.rich = {
    linkControls: linkLabels.filter((l) => /link/i.test(l)),
    imageControls: imgLabels.filter((l) => /image/i.test(l)),
    linkDidNotNavigate: stillOnDoc,
    addLink: addLinkSource,
  };

  console.log(JSON.stringify({ status: "ok", ...evidence }, null, 2));
} finally {
  cdp?.close();
  if (!browser.killed) browser.kill("SIGKILL");
  if (!vite.killed) vite.kill("SIGKILL");
  stopProcessTreeByProfile(profileDir);
  // Chromium can retain its profile lock briefly after forced shutdown on Windows.
  await sleep(1_000);
  try {
    rmSync(profileDir, { recursive: true, force: true, maxRetries: 15, retryDelay: 250 });
  } catch (error) {
    // This is test-runner residue, never an HTML acceptance failure; each run gets its own profile.
    console.warn(`Could not remove browser QA profile: ${error.code ?? error}`);
  }
}
