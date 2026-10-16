import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluate,
  evaluateJson,
  key,
  mouseClick,
  mouseMove,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { installNativeHost } from "./qa-native-host.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE = '[data-vr-pane-state="active"]';
const SELECTED_TAB = '[data-vr-tab-path][aria-selected="true"]';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// Native-host double: the shared fake native host (qa-native-host.mjs) is installed BEFORE the app
// boots with a virtual disk; the app then runs its real shipped native-mode code paths.
// `window.__nativeHost` records every native command and lets a journey emit native events,
// stall native reads or fail writes.

// The shipped legal gate shows whenever a native window exists; accept it like a first-run user.
async function acceptLegalGate(cdp, ui) {
  await waitFor(
    cdp,
    "app or legal gate mounted",
    `!!document.querySelector('[data-vr-content-plane]') || !!document.querySelector('.rk-legal-gate')`,
  );
  if (await evaluateJson(cdp, "legal gate shown", `!!document.querySelector('.rk-legal-gate')`)) {
    await ui.click('.rk-legal-gate input[type="radio"][value="individual"]');
    await ui.click('.rk-legal-gate input[type="checkbox"]');
    await ui.button("Agree & continue", ".rk-legal-gate");
  }
  await waitFor(cdp, "workspace mounted", `!!document.querySelector('[data-vr-content-plane]')`);
}

const PRINT_HOST = "[data-vr-print-host]";
const q = (value) => JSON.stringify(value);
// Attribute selector for a tab, safe for paths containing backslashes or quotes.
const tabSelector = (path) => `[data-vr-tab-path=${CSS_STRING(path)}]`;
const CSS_STRING = (value) => `"${String(value).replace(/[\\"]/g, (c) => `\\${c}`)}"`;
const selectedPath = `document.querySelector('${SELECTED_TAB}')?.dataset.vrTabPath`;
const tabPaths = `[...document.querySelectorAll('[data-vr-tab-path]')].map(e=>e.dataset.vrTabPath)`;
const PRINT_ERROR_TOAST = `document.body.innerText.includes("Couldn't open print dialog")`;

// Each journey starts from an empty browser profile state: earlier journeys in the same runner
// leave untitled drafts, session lists, and QA disk contents behind.
async function resetBrowserState(cdp) {
  await evaluateJson(
    cdp,
    "reset browser state",
    `(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} return true; })()`,
  );
}

async function boot(cdp, navigate, ui, config, doc = "empty") {
  await resetBrowserState(cdp);
  const handle = await installNativeHost(cdp, config);
  await navigate(doc);
  await acceptLegalGate(cdp, ui);
  return handle.dispose;
}

const hostExpr = (expression) => `(window.__nativeHost ? (${expression}) : undefined)`;
const hostCount = (cmd) => hostExpr(`window.__nativeHost.count(${q(cmd)})`);

// New text through the sidebar's New menu, exactly as a user starts a scratch document.
async function newTextFromMenu(ui) {
  await ui.button("New", "aside");
  await ui.button("New text");
}

// The close affordance only exists while the tab is hovered, as it does for a user.
async function closeTabWithX(cdp, path) {
  const tab = await evaluateJson(
    cdp,
    "tab center",
    `(() => { const r = document.querySelector(${q(tabSelector(path))}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`,
  );
  await mouseMove(cdp, tab.x, tab.y);
  await waitForAnimationFrames(cdp, "tab hover paint", 4);
  const x = await evaluateJson(
    cdp,
    "tab close rect",
    `(() => { const b = document.querySelector(${q(tabSelector(path))})?.querySelector('.vr-tab-x'); const r = b?.getBoundingClientRect(); return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`,
  );
  assert(x, `no close control for ${path}`);
  await mouseClick(cdp, x.x, x.y);
}

async function activeTab(cdp, path, label) {
  await waitFor(cdp, label, `${selectedPath}===${q(path)}`);
}

// The product logs expected failures with console.error; the runner treats any console.error as a
// journey failure, so steps that deliberately trigger a user-visible failure mute it for their span.
async function muteExpectedConsoleErrors(cdp, step) {
  await evaluateJson(
    cdp,
    "mute expected console errors",
    `(window.__vrConsoleError = console.error, console.error = () => {}, true)`,
  );
  try {
    return await step();
  } finally {
    await evaluateJson(
      cdp,
      "restore console errors",
      `(console.error = window.__vrConsoleError ?? console.error, true)`,
    );
  }
}

// Counts print hosts mounted since the last reset, so a step can tell "host mounted then released"
// (failed print) apart from "host never mounted" and "host still mounted" (successful print).
async function watchPrintHosts(cdp) {
  await evaluateJson(
    cdp,
    "watch print hosts",
    `(() => {
      window.__nativeHostsSeen = 0;
      new MutationObserver((records) => {
        for (const r of records) for (const n of r.addedNodes)
          if (n.nodeType === 1 && n.hasAttribute('data-vr-print-host')) window.__nativeHostsSeen++;
      }).observe(document.body, { childList: true });
      return true;
    })()`,
  );
}
const resetHostsSeen = (cdp) =>
  evaluateJson(cdp, "reset hosts seen", `(window.__nativeHostsSeen = 0, true)`);
const hostReleased = `window.__nativeHostsSeen>=1 && !document.querySelector('${PRINT_HOST}') && !document.body.hasAttribute('data-vr-print-active')`;

async function afterPrint(cdp) {
  await evaluateJson(
    cdp,
    "native afterprint",
    `(window.dispatchEvent(new Event("afterprint")), true)`,
  );
}

const hostState = `(() => {
  const host = document.querySelector('${PRINT_HOST}');
  return host ? {
    hosts: document.querySelectorAll('${PRINT_HOST}').length,
    text: host.textContent,
    html: host.innerHTML,
    active: document.body.hasAttribute('data-vr-print-active'),
  } : { hosts: 0, active: document.body.hasAttribute('data-vr-print-active') };
})()`;

// Native print pipeline for text formats on the native host: TXT prints from its full model string,
// Markdown through its export snapshot; the print host lives until the OS reports afterprint, and a
// failed or superseded print never leaves stale content mounted.
export async function runDocumentPrintOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const txt = "D:\\docs\\notes.txt";
  const md = "D:\\docs\\story.md";
  const plain = "<not html>\nA very long line";
  const receipts = {};
  const remove = await boot(
    cdp,
    navigate,
    ui,
    {
      files: { [txt]: plain, [md]: "# Story heading\n\nMarkdown body paragraph.\n" },
      initialPaths: [txt],
    },
    "empty",
  );
  try {
    await waitFor(cdp, "txt editor", `!!document.querySelector('${ACTIVE} .cm-editor')`);
    await activeTab(cdp, txt, "txt active");

    // TXT: full text printed as escaped wrapping content, native print command invoked once.
    await ui.shortcut("p");
    await waitFor(cdp, "native print command", `${hostCount("print_current_webview")}===1`);
    const printed = await evaluateJson(
      cdp,
      "txt print host",
      `(() => {
        const sheet = document.querySelector('${PRINT_HOST} [data-vr-print-document="plain-text"]');
        return {
          state: ${hostState},
          pre: sheet?.querySelector('pre')?.textContent,
          escaped: sheet?.innerHTML.includes('&lt;not html&gt;'),
          cloned: !!sheet?.querySelector('.cm-scroller'),
          guard: document.querySelector('[data-vr-print-page-guard]')?.textContent,
        };
      })()`,
    );
    assert(printed.state.hosts === 1 && printed.state.active, "print host not mounted for txt");
    assert(printed.pre === plain, `txt print text mismatch: ${printed.pre}`);
    assert(printed.escaped, "txt print markup not escaped");
    assert(!printed.cloned, "txt print cloned CodeMirror DOM");
    assert(printed.guard === "@page { margin: 0 !important; }", "print page-guard missing");
    receipts.txtPrint = printed.state.hosts;

    // The host stays until the OS reports afterprint, then disappears with its active marker.
    await afterPrint(cdp);
    await waitFor(
      cdp,
      "print host removed after afterprint",
      `!document.querySelector('${PRINT_HOST}') && !document.body.hasAttribute('data-vr-print-active')`,
    );

    // Native print command failure: the failure is visible to the user (error toast), never silent.
    await evaluateJson(cdp, "make print fail", `(window.__nativeHost.printFails = true, true)`);
    await muteExpectedConsoleErrors(cdp, async () => {
      await ui.shortcut("p");
      await waitFor(cdp, "print failure toast", PRINT_ERROR_TOAST);
    });
    await evaluateJson(cdp, "make print work", `(window.__nativeHost.printFails = false, true)`);

    // Windows omits afterprint: printing a second format replaces stale content (one host only).
    await ui.shortcut("p");
    await waitFor(cdp, "second native print", `${hostCount("print_current_webview")}===3`);
    // Open the Markdown file through the native open dialog path, then print it.
    await evaluateJson(cdp, "dialog path", `(window.__nativeHost.dialogPath = ${q(md)}, true)`);
    await ui.shortcut("o");
    await activeTab(cdp, md, "markdown active");
    await waitFor(
      cdp,
      "markdown editor ready",
      `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
    );
    await ui.shortcut("p");
    await waitFor(
      cdp,
      "markdown print host",
      `!!document.querySelector('${PRINT_HOST}')?.textContent.includes('Markdown body paragraph.')`,
    );
    const replaced = await evaluateJson(cdp, "replaced host", hostState);
    assert(replaced.hosts === 1, `stale print hosts remain: ${replaced.hosts}`);
    assert(
      replaced.text.includes("Markdown body paragraph."),
      `markdown content not printed: ${JSON.stringify(replaced.text)}`,
    );
    assert(!replaced.text.includes("A very long line"), "stale txt content survived next print");
    assert(replaced.active, "print-active marker lost after replacement");
    receipts.replacedHosts = replaced.hosts;
    await afterPrint(cdp);
    return { status: "pass", receipts };
  } finally {
    await remove();
  }
}

// Print host content for the rendered formats in browser QA (no native print command exists there,
// so the print attempt reports "couldn't open print dialog" while the print-only host stays mounted
// until afterprint — exactly the DOM the native pipeline would capture).
export async function runDocumentPrintFormats(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  await resetBrowserState(cdp);
  await navigate("txt");
  await watchPrintHosts(cdp);
  async function printAndRead(label, ready, expectedHost) {
    await waitFor(cdp, `${label} ready`, ready);
    await muteExpectedConsoleErrors(cdp, async () => {
      // Frame-hosted previews only answer print once their script is live; press again until the
      // print host appears, as a user would.
      for (let attempt = 1; ; attempt++) {
        await ui.shortcut("p");
        try {
          await waitFor(cdp, `${label} print host`, expectedHost, 6_000);
          // Browser QA has no native print command, so the attempt logs its expected failure
          // right after the host mounts; let that settle while console errors are muted.
          await waitForAnimationFrames(cdp, `${label} print settled`, 90);
          return;
        } catch (error) {
          if (attempt >= 5) throw error;
        }
      }
    });
  }

  // Interactive HTML prints through a shadow tree so authored CSS cannot restyle the app.
  await navigate("html");
  await printAndRead(
    "html",
    `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
    `!!document.querySelector('${PRINT_HOST}')?.shadowRoot?.textContent.includes('Local HTML preview')`,
  );
  receipts.html = await evaluateJson(
    cdp,
    "html print host",
    `(() => {
      const host = document.querySelector('${PRINT_HOST}');
      const styles = [...host.shadowRoot.querySelectorAll('style')].map(s => s.textContent);
      return {
        shadowText: host.shadowRoot.textContent.includes('Local HTML preview'),
        colorExact: styles.some(s => s.includes('print-color-adjust: exact')),
        overflowVisible: styles.some(s => s.includes('overflow: visible !important')),
        authoredStyle: styles.some(s => s.includes('Source Serif 4')),
        pageRule: host.querySelector(':scope > style')?.textContent.includes('@page { margin: 0; }'),
        leaked: !!document.querySelector('body > style')?.textContent?.includes('Source Serif 4'),
      };
    })()`,
  );
  assert(receipts.html.shadowText, "html print shadow tree lacks document text");
  assert(receipts.html.colorExact && receipts.html.overflowVisible, "html print styles missing");
  assert(receipts.html.authoredStyle, "authored html styles not kept inside the shadow tree");
  assert(receipts.html.pageRule, "html print host lacks @page margin rule");
  assert(!receipts.html.leaked, "authored html styles leaked into the app document");
  await afterPrint(cdp);

  // PDF: every page is rasterized to flat images from the viewer's open document, never re-fetched.
  await navigate("pdf");
  await watchPrintHosts(cdp);
  await waitFor(
    cdp,
    "pdf pages rendered",
    `document.querySelectorAll('${ACTIVE} canvas').length>=1`,
  );
  await evaluateJson(
    cdp,
    "count fetches",
    `(window.__vrFetches = 0, window.__vrFetch = window.fetch, window.fetch = (...a) => (window.__vrFetches++, window.__vrFetch(...a)), true)`,
  );
  await printAndRead(
    "pdf",
    `!!document.querySelector('${ACTIVE} canvas')`,
    `document.querySelectorAll('${PRINT_HOST} img').length===2`,
  );
  receipts.pdf = await evaluateJson(
    cdp,
    "pdf print host",
    `(() => {
      const imgs = [...document.querySelectorAll('${PRINT_HOST} img')];
            return {
        imgs: imgs.length,
        canvases: document.querySelectorAll('${PRINT_HOST} canvas').length,
        pageSize: document.querySelector('${PRINT_HOST} > style')?.textContent,
        wide: imgs.every(i => i.style.width === '99.5%'),
        centered: imgs.every(i => i.style.marginLeft === 'auto' && i.style.marginRight === 'auto'),
        avoid: imgs.every(i => i.style.breakInside === 'avoid'),
        noAfter: imgs.every(i => !i.style.cssText.includes('break-after')),
        dataSrc: imgs.every(i => i.src.startsWith('data:image/')),
        fetches: window.__vrFetches,
        childDivs: document.querySelectorAll('${PRINT_HOST} > div').length,
      };
    })()`,
  );
  assert(receipts.pdf.imgs === 2 && receipts.pdf.canvases === 0, "pdf pages not flat images");
  assert(
    /@page \{ size: [\d.]+pt [\d.]+pt; margin: 0; \}/.test(receipts.pdf.pageSize),
    "pdf @page size missing",
  );
  assert(
    receipts.pdf.wide && receipts.pdf.centered && receipts.pdf.avoid && receipts.pdf.noAfter,
    `pdf page image styles wrong: ${JSON.stringify(receipts.pdf)}`,
  );
  assert(receipts.pdf.dataSrc, "pdf print images are not data URIs");
  assert(receipts.pdf.fetches === 0, `pdf print re-fetched its document: ${receipts.pdf.fetches}`);
  await afterPrint(cdp);
  await evaluateJson(cdp, "restore fetch", `(window.fetch = window.__vrFetch, true)`);

  // A page that cannot be rasterized fails loudly: error toast, no half-built host, nothing sent
  // to the native print command.
  await evaluateJson(
    cdp,
    "break print canvas",
    `(window.__vrGetContext = HTMLCanvasElement.prototype.getContext,
      HTMLCanvasElement.prototype.getContext = function (...a) { return this.isConnected ? window.__vrGetContext.apply(this, a) : null; },
      true)`,
  );
  await resetHostsSeen(cdp);
  await muteExpectedConsoleErrors(cdp, async () => {
    await ui.shortcut("p");
    await waitFor(cdp, "pdf rasterize failure released host", hostReleased);
  });
  receipts.pdfFailure = await evaluateJson(cdp, "failed pdf print", hostState);
  await evaluateJson(
    cdp,
    "restore canvas",
    `(HTMLCanvasElement.prototype.getContext = window.__vrGetContext, true)`,
  );
  await waitFor(cdp, "pdf failure toast cleared", `!(${PRINT_ERROR_TOAST})`, 20_000);

  // Image: the baked image prints as one flat <img> with a data URI.
  await navigate("image");
  await watchPrintHosts(cdp);
  await printAndRead(
    "image",
    `!!document.querySelector('${ACTIVE} [data-rk-image-printable]')`,
    `!!document.querySelector('${PRINT_HOST} img')`,
  );
  receipts.image = await evaluateJson(
    cdp,
    "image print host",
    `(() => { const img = document.querySelector('${PRINT_HOST} img'); return { src: img.src.slice(0, 22), complete: img.complete, width: img.naturalWidth }; })()`,
  );
  assert(receipts.image.src.startsWith("data:image/"), "image print is not a data URI");
  assert(receipts.image.complete && receipts.image.width > 0, "image print not decoded");
  await afterPrint(cdp);

  // decode() unavailable: the print image falls back to load events and still prints.
  await evaluateJson(
    cdp,
    "break image decode",
    `(window.__vrDecode = HTMLImageElement.prototype.decode, HTMLImageElement.prototype.decode = () => Promise.reject(new Error("no decode")), true)`,
  );
  await printAndRead(
    "image decode fallback",
    `!!document.querySelector('${ACTIVE} [data-rk-image-printable]')`,
    `!!document.querySelector('${PRINT_HOST} img')`,
  );
  receipts.imageFallback = await evaluateJson(
    cdp,
    "fallback print image",
    `document.querySelector('${PRINT_HOST} img').complete`,
  );
  assert(receipts.imageFallback, "decode fallback did not wait for load");
  await afterPrint(cdp);

  // Failed image load: print never opens, the temporary host is removed, and the user is told.
  await evaluateJson(
    cdp,
    "break print image src",
    `(() => {
      const proto = HTMLImageElement.prototype;
      const real = Object.getOwnPropertyDescriptor(proto, "src");
      window.__vrSrc = real;
      Object.defineProperty(proto, "src", {
        configurable: true,
        get() { return real.get.call(this); },
        set(value) {
          real.set.call(this, this.closest("[data-vr-print-host]") ? "data:image/png;base64,BROKEN" : value);
        },
      });
      return true;
    })()`,
  );
  await resetHostsSeen(cdp);
  await muteExpectedConsoleErrors(cdp, async () => {
    await ui.shortcut("p");
    await waitFor(cdp, "image load failure released host", hostReleased);
  });
  receipts.imageLoadFailure = await evaluateJson(cdp, "failed image print", hostState);

  // Image that never settles: the bounded wait gives up (30s) instead of holding print forever.
  await evaluateJson(
    cdp,
    "stall print image src",
    `(() => {
      const real = window.__vrSrc;
      Object.defineProperty(HTMLImageElement.prototype, "src", {
        configurable: true,
        get() { return real.get.call(this); },
        set(value) { if (!this.closest("[data-vr-print-host]")) real.set.call(this, value); },
      });
      return true;
    })()`,
  );
  await evaluateJson(
    cdp,
    "dismiss toast",
    `(document.querySelector('[role="alert"] button')?.click(), true)`,
  );
  await resetHostsSeen(cdp);
  await muteExpectedConsoleErrors(cdp, async () => {
    await ui.shortcut("p");
    // The host is mounted while the image never settles, then released when the bound expires.
    await waitFor(cdp, "image print waiting", `window.__nativeHostsSeen>=1`, 10_000);
    assert(
      await evaluateJson(cdp, "host held", `!!document.querySelector('${PRINT_HOST}')`),
      "print host released before the load bound",
    );
    await waitFor(cdp, "image timeout released host", hostReleased, 45_000);
  });
  receipts.imageTimeout = await evaluateJson(cdp, "timed out image print", hostState);
  await evaluateJson(
    cdp,
    "restore image platform",
    `(Object.defineProperty(HTMLImageElement.prototype, "src", window.__vrSrc), HTMLImageElement.prototype.decode = window.__vrDecode, true)`,
  );
  return { status: "pass", receipts };
}

// Windows owns a modal preview window: the print host's complete content goes to the preview
// command, the native print command is not used, and no host is left behind in the app window.
export async function runDocumentPrintWindowsPreview(cdp, navigate) {
  const ui = workflowActions(cdp);
  const txt = "D:\\docs\\preview.txt";
  const remove = await boot(
    cdp,
    navigate,
    ui,
    { files: { [txt]: "owned preview text" }, initialPaths: [txt] },
    "empty&qaPlatform=windows",
  );
  try {
    await waitFor(cdp, "txt editor", `!!document.querySelector('${ACTIVE} .cm-editor')`);
    await evaluateJson(cdp, "preview opens", `(window.__nativeHost.previewOpens = true, true)`);
    await ui.shortcut("p");
    await waitFor(cdp, "preview window requested", `${hostCount("open_print_preview_window")}===1`);
    const receipt = await evaluateJson(
      cdp,
      "preview payload",
      `({
        html: window.__nativeHost.lastPreview.html,
        nativePrints: window.__nativeHost.count("print_current_webview"),
        state: ${hostState},
      })`,
    );
    assert(receipt.html.includes("owned preview text"), "preview payload lacks document text");
    assert(receipt.nativePrints === 0, "native print used despite owned preview");
    assert(receipt.state.hosts === 0 && !receipt.state.active, "print host left behind");
    return { status: "pass", receipt };
  } finally {
    await remove();
  }
}

const editorText = `(() => {
  const el = [...document.querySelectorAll('${ACTIVE} .cm-content')].find((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  return el ? [...el.querySelectorAll('.cm-line')].map((line) => line.textContent).join("\\n") : null;
})()`;
const CONFLICT = `!!document.querySelector('[role="alertdialog"][aria-label="File changed on disk"]')`;
const SELECTED_DIRTY = `!!document.querySelector('${SELECTED_TAB} [data-vr-tab-dirty-indicator]')`;

async function emitFileChanged(cdp, path) {
  await evaluateJson(
    cdp,
    "emit file-changed",
    `(window.__nativeHost.emit("file-changed", ${q(path)}), true)`,
  );
}

// External-change detection on the native host: clean tabs refresh silently, dirty tabs ask, the
// app's own saves never look like external edits, and a watcher event that races an in-flight
// save is held until the save settles and then judged against disk.
export async function runDocumentWatcherOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const a = "D:\\docs\\a.txt";
  const b = "D:\\docs\\b.txt";
  const page = "D:\\docs\\page.html";
  const receipts = {};
  const remove = await boot(
    cdp,
    navigate,
    ui,
    {
      files: {
        [a]: "alpha disk one",
        [b]: "bravo disk one",
        [page]: "<!doctype html><title>t</title><p>page one</p>",
      },
      initialPaths: [a],
    },
    "empty",
  );
  const host = (expression) => evaluateJson(cdp, "host action", `(${expression}, true)`);
  const writes = () => evaluateJson(cdp, "write count", hostCount("write_document"));
  let writeBase = 0;
  async function openBackgroundTab(path) {
    await host(`window.__nativeHost.dialogPath = ${q(path)}`);
    await ui.shortcut("o");
    await activeTab(cdp, path, `${path} active`);
    await waitFor(cdp, "editor ready", `typeof ${editorText}==="string"`);
  }
  async function typeInto(text) {
    await ui.replace(`${ACTIVE} .cm-content`, text);
    await waitFor(cdp, "typed text", `${editorText}===${q(text)}&&${SELECTED_DIRTY}`);
  }
  async function discardTab() {
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "close prompt",
      `!!document.querySelector('[role="alertdialog"][aria-label="Save changes?"]')`,
    );
    await ui.button("Don't save", '[role="alertdialog"]');
  }
  try {
    await activeTab(cdp, a, "launched txt active");
    await waitFor(cdp, "editor ready", `${editorText}==="alpha disk one"`);
    await waitFor(cdp, "native watcher armed", `window.__nativeHost.listening("file-changed")`);

    // Clean tab: an external change reloads the visible text with no prompt.
    await host(`window.__nativeHost.writeDisk(${q(a)}, "alpha disk TWO")`);
    await emitFileChanged(cdp, a);
    await waitFor(cdp, "clean tab reloaded", `${editorText}==="alpha disk TWO"`);
    assert(!(await evaluateJson(cdp, "no prompt", CONFLICT)), "clean reload prompted");
    assert(!(await evaluateJson(cdp, "still clean", SELECTED_DIRTY)), "reload left tab dirty");
    receipts.cleanReload = true;
    // The reload stored the fresh fingerprint: another event for the same disk bytes is a no-op.
    const readsAfterReload = await evaluateJson(cdp, "reads", hostCount("read_document"));
    await emitFileChanged(cdp, a);
    await waitForAnimationFrames(cdp, "repeat event settled", 30);
    assert(
      (await evaluateJson(cdp, "reads again", hostCount("read_document"))) === readsAfterReload,
      "unchanged disk reloaded again",
    );
    receipts.freshFingerprint = true;

    // Dirty tab: the user is asked; keeping preserves their text, reloading adopts disk.
    await typeInto("alpha my edits");
    await host(`window.__nativeHost.writeDisk(${q(a)}, "alpha external three")`);
    await emitFileChanged(cdp, a);
    await waitFor(cdp, "conflict dialog", CONFLICT);
    await ui.button("Keep my changes", '[role="alertdialog"]');
    await waitFor(cdp, "conflict dismissed", `!(${CONFLICT})`);
    assert((await evaluateJson(cdp, "kept", editorText)) === "alpha my edits", "keep lost edits");
    await host(`window.__nativeHost.writeDisk(${q(a)}, "alpha external four")`);
    await emitFileChanged(cdp, a);
    await waitFor(cdp, "second conflict dialog", CONFLICT);
    await ui.button("Reload from disk", '[role="alertdialog"]');
    await waitFor(
      cdp,
      "reloaded from disk",
      `${editorText}==="alpha external four"&&!(${SELECTED_DIRTY})`,
    );
    receipts.conflict = "keep-and-reload";

    // Own save: the watcher echo of our own write is ignored, even with unsaved edits typed after.
    await typeInto("alpha saved by me");
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "own save written",
      `window.__nativeHost.files[${q(a)}]==="alpha saved by me"&&!(${SELECTED_DIRTY})`,
    );
    await emitFileChanged(cdp, a);
    await waitForAnimationFrames(cdp, "echo settled", 30);
    assert(!(await evaluateJson(cdp, "no echo prompt", CONFLICT)), "own save echo prompted");
    assert(
      (await evaluateJson(cdp, "own text", editorText)) === "alpha saved by me",
      "own save echo rewrote text",
    );
    receipts.ownEcho = true;

    // The watcher echo of our own write arriving mid-save is held, and is still our own afterwards.
    await typeInto("alpha saved while echo held");
    await host(`window.__nativeHost.gate("cmd:write_document")`);
    writeBase = await writes();
    await ui.shortcut("s");
    await waitFor(cdp, "echo-race write in flight", `${hostCount("write_document")}>${writeBase}`);
    await emitFileChanged(cdp, a);
    await waitForAnimationFrames(cdp, "echo held", 20);
    assert(!(await evaluateJson(cdp, "echo held prompt", CONFLICT)), "echo during save prompted");
    await host(`window.__nativeHost.release("cmd:write_document")`);
    await waitFor(
      cdp,
      "echo-race save landed",
      `window.__nativeHost.files[${q(a)}]==="alpha saved while echo held"&&!(${SELECTED_DIRTY})`,
    );
    await waitForAnimationFrames(cdp, "held echo replayed", 45);
    assert(
      !(await evaluateJson(cdp, "echo replay prompt", CONFLICT)),
      "held own echo became a conflict",
    );
    assert(
      (await evaluateJson(cdp, "echo text", editorText)) === "alpha saved while echo held",
      "held own echo rewrote the editor",
    );
    receipts.heldOwnEcho = true;

    // Save fails (disk refused it) while an external change arrives mid-save: the held event is
    // judged after the save settles, and the still-unsaved tab asks instead of overwriting.
    await typeInto("alpha unsaved again");
    await host(
      `window.__nativeHost.gate("cmd:write_document"), window.__nativeHost.writeFails = true`,
    );
    writeBase = await writes();
    await ui.shortcut("s");
    await waitFor(cdp, "write in flight", `${hostCount("write_document")}>${writeBase}`);
    await host(`window.__nativeHost.writeDisk(${q(a)}, "alpha external during save")`);
    await emitFileChanged(cdp, a);
    await waitForAnimationFrames(cdp, "held event settled", 30);
    assert(!(await evaluateJson(cdp, "held", CONFLICT)), "event during save was not held");
    await muteExpectedConsoleErrors(cdp, async () => {
      await host(`window.__nativeHost.release("cmd:write_document")`);
      await waitFor(cdp, "held event replayed as conflict", CONFLICT);
    });
    await ui.button("Keep my changes", '[role="alertdialog"]');
    await waitFor(
      cdp,
      "save failure reported",
      `document.body.innerText.includes("Disk refused the write")`,
    );
    await ui.click('button[aria-label="Close error"]');
    await waitFor(
      cdp,
      "error dialog closed",
      `!document.querySelector('[role="dialog"][aria-label="Couldn’t open that"]')`,
    );
    await host(`window.__nativeHost.writeFails = false`);
    await waitFor(
      cdp,
      "kept after failed save",
      `${editorText}==="alpha unsaved again"&&${SELECTED_DIRTY}`,
    );
    receipts.heldThenConflict = true;

    // Own save succeeds while its echo is held, but a genuinely external write lands before the echo
    // is judged: disk no longer matches what was saved, so the external bytes are adopted instead of
    // being swallowed as "our own write".
    await host(`window.__nativeHost.gate("cmd:write_document")`);
    writeBase = await writes();
    await ui.shortcut("s");
    await waitFor(cdp, "second write in flight", `${hostCount("write_document")}>${writeBase}`);
    await emitFileChanged(cdp, a);
    // Let the post-save fingerprint refresh through, hold the judgement of the replayed echo.
    const fingerprintBase = await evaluateJson(
      cdp,
      "fingerprint calls",
      hostCount("file_fingerprint"),
    );
    await host(`window.__nativeHost.gate("cmd:file_fingerprint", 1)`);
    await host(`window.__nativeHost.release("cmd:write_document")`);
    await waitFor(
      cdp,
      "save landed on disk",
      `window.__nativeHost.files[${q(a)}]==="alpha unsaved again"`,
    );
    await waitFor(
      cdp,
      "replayed echo waiting on fingerprint",
      `${hostCount("file_fingerprint")}>=${fingerprintBase + 2}`,
    );
    await host(`window.__nativeHost.writeDisk(${q(a)}, "alpha foreign bytes")`);
    await host(`window.__nativeHost.release("cmd:file_fingerprint")`);
    await waitFor(
      cdp,
      "foreign bytes adopted",
      `${editorText}==="alpha foreign bytes"&&!(${SELECTED_DIRTY})`,
    );
    assert(
      !(await evaluateJson(cdp, "no prompt", CONFLICT)),
      "clean tab prompted for foreign bytes",
    );
    receipts.fingerprintRecheck = true;

    // A held event is dropped when its document closes mid-save.
    await typeInto("alpha closing");
    await host(
      `window.__nativeHost.gate("cmd:write_document"), window.__nativeHost.writeFails = true`,
    );
    writeBase = await writes();
    await ui.shortcut("s");
    await waitFor(cdp, "close-race write in flight", `${hostCount("write_document")}>${writeBase}`);
    await emitFileChanged(cdp, a);
    await discardTab();
    await waitFor(cdp, "tab closed", `!(${tabPaths}).includes(${q(a)})`);
    await muteExpectedConsoleErrors(cdp, async () => {
      await host(`window.__nativeHost.release("cmd:write_document")`);
      await waitFor(
        cdp,
        "closed tab save failure reported",
        `document.body.innerText.includes("Disk refused the write")`,
      );
      await waitForAnimationFrames(cdp, "closed event settled", 45);
    });
    await ui.click('button[aria-label="Close error"]');
    assert(
      !(await evaluateJson(cdp, "closed conflict", CONFLICT)),
      "closed tab's held event prompted",
    );
    // The discarded edits are gone: reopening the closed tab shows what is on disk.
    await ui.shortcut("t", 10);
    await activeTab(cdp, a, "closed tab reopened");
    await waitFor(
      cdp,
      "reopened tab shows disk text",
      `${editorText}===window.__nativeHost.files[${q(a)}]&&${editorText}!=="alpha closing"`,
    );
    await host(`window.__nativeHost.writeFails = false`);
    receipts.closedDropsHeld = true;

    // Manual refresh (F5) of an HTML tab re-reads disk even though no watcher event arrived.
    await openBackgroundTab(b);
    await host(`window.__nativeHost.dialogPath = ${q(page)}`);
    await ui.shortcut("o");
    await activeTab(cdp, page, "html tab active");
    await waitFor(
      cdp,
      "html preview",
      `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
    );
    await host(
      `window.__nativeHost.writeDisk(${q(page)}, "<!doctype html><title>t</title><p>page two refreshed</p>")`,
    );
    await waitForAnimationFrames(cdp, "html settled", 60);
    await cdp.send("Input.dispatchKeyEvent", {
      type: "rawKeyDown",
      key: "F5",
      code: "F5",
      windowsVirtualKeyCode: 116,
    });
    await cdp.send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "F5",
      code: "F5",
      windowsVirtualKeyCode: 116,
    });
    await waitFor(
      cdp,
      "html refreshed from disk",
      `document.querySelector('iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc')?.includes('page two refreshed')`,
    );
    receipts.manualRefresh = true;
    return { status: "pass", receipts };
  } finally {
    await remove();
  }
}

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

// Native OS drops: images land in the active Markdown editor when it can take them, every other
// path opens as a tab exactly once, order is preserved, and a stalled editor never strands a drop.
export async function runDocumentDropOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const md = "D:\\docs\\drop-target.md";
  const notes = "D:\\docs\\Notes.md";
  const txt = "D:\\docs\\plain.txt";
  const first = "C:\\Docs\\first.png";
  const second = "C:\\Docs\\second.webp";
  const imageNames = [
    "first.png",
    "second.webp",
    "Screenshot.PNG",
    "slow.png",
    "late.png",
    "top.png",
    "bottom.png",
    "orphan.png",
    "startpage.png",
  ];
  const files = {
    [md]: "# Drop target\n\nFirst paragraph here.\n\nSecond paragraph there.\n",
    [notes]: "# Notes\n\nnotes body\n",
    [txt]: "plain text",
    ...Object.fromEntries(imageNames.map((name) => [`C:\\Docs\\${name}`, "image"])),
  };
  const assets = Object.fromEntries(
    imageNames.map((name) => [
      name,
      { mime: name.endsWith(".webp") ? "image/webp" : "image/png", base64: PNG_1X1 },
    ]),
  );
  const remove = await boot(
    cdp,
    navigate,
    ui,
    {
      files,
      assets,
      initialPaths: [md],
      streamFallback: { contentType: "image/png", base64: PNG_1X1 },
    },
    "empty",
  );
  const receipts = {};
  const drop = (payload) =>
    evaluateJson(
      cdp,
      "emit native drop",
      `(window.__nativeHost.emit("native-drop", ${q(payload)}), true)`,
    );
  const host = (expression) => evaluateJson(cdp, "host action", `(${expression}, true)`);
  const paths = () => evaluateJson(cdp, "tab paths", tabPaths);
  const logicalSource = () =>
    evaluateJson(
      cdp,
      "logical source",
      `window.__viewrightQaMarkdown?.snapshot(${q(md)})?.logicalSource ?? ""`,
    );
  const has = (path) => `(${tabPaths}).includes(${q(path)})`;
  try {
    await activeTab(cdp, md, "markdown active");
    await waitFor(
      cdp,
      "markdown editor",
      `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
    );
    await waitFor(cdp, "drop listener", `window.__nativeHost.listening("native-drop")`);

    // One non-image path opens once, even when the drop repeats it with different casing.
    await drop({ paths: [notes, notes.toLowerCase()] });
    await waitFor(cdp, "notes tab", has(notes));
    await waitForAnimationFrames(cdp, "drop settled", 30);
    const afterNotes = await paths();
    assert(
      afterNotes.filter((p) => p.toLowerCase() === notes.toLowerCase()).length === 1,
      `duplicate drop opened twice: ${afterNotes}`,
    );
    receipts.openedOnce = true;
    await ui.click(tabSelector(md));
    await activeTab(cdp, md, "markdown reactivated");

    // Image onto the active Markdown editor: inserted into the document, never opened as a tab.
    const tabsBefore = await paths();
    await drop({ paths: ["C:\\Docs\\Screenshot.PNG"] });
    await waitFor(
      cdp,
      "image inserted",
      `(window.__viewrightQaMarkdown?.snapshot(${q(md)})?.logicalSource||"").includes("assets/Screenshot.PNG")`,
    );
    assert(
      JSON.stringify(await paths()) === JSON.stringify(tabsBefore),
      "consumed image also opened a tab",
    );
    receipts.singleImage = true;

    // Mixed drop: images go in source order into the editor, the Markdown file opens as a tab.
    await drop({ paths: [first, notes, second] });
    await waitFor(
      cdp,
      "mixed insertion in source order",
      `(() => { const s = window.__viewrightQaMarkdown?.snapshot(${q(md)})?.logicalSource || ""; const a = s.indexOf("assets/first.png"); const b = s.indexOf("assets/second.webp"); return a >= 0 && b > a; })()`,
    );
    const afterMixed = await paths();
    assert(
      !afterMixed.includes(first) && !afterMixed.includes(second),
      "consumed images opened as tabs",
    );
    assert(
      afterMixed.filter((p) => p === notes).length === 1,
      "markdown path lost or duplicated in mixed drop",
    );
    receipts.mixed = true;
    // The dropped Markdown file took focus as a new tab; return to the target document.
    await activeTab(cdp, notes, "dropped markdown file active");
    await ui.click(tabSelector(md));
    await activeTab(cdp, md, "target markdown reactivated");

    // The native viewport position reaches the editor: a drop on the first paragraph inserts
    // before the second paragraph, a drop on the second paragraph inserts after its start.
    const spot = async (which) => {
      await waitForAnimationFrames(cdp, "layout settled before drop", 20);
      const phrase = which === "top" ? "First paragraph here." : "paragraph there.";
      const found = await evaluateJson(
        cdp,
        "text spot",
        `(() => {
          const root = document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]');
          if (!root) return null;
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const at = node.textContent.indexOf(${q(phrase)});
            if (at < 0) continue;
            const range = document.createRange();
            range.setStart(node, at);
            range.setEnd(node, at + 4);
            const r = range.getBoundingClientRect();
            return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
          }
          return null;
        })()`,
      );
      assert(found, `text for position drop missing: ${phrase}`);
      return found;
    };
    const marker = (name) =>
      `(window.__viewrightQaMarkdown?.snapshot(${q(md)})?.logicalSource||"").includes("assets/${name}")`;
    await drop({ paths: ["C:\\Docs\\bottom.png"], position: await spot("bottom") });
    await waitFor(cdp, "bottom drop inserted", marker("bottom.png"));
    await drop({ paths: ["C:\\Docs\\top.png"], position: await spot("top") });
    await waitFor(cdp, "top drop inserted", marker("top.png"));
    const located = await logicalSource();
    const secondAt = located.indexOf("Second pa");
    assert(
      located.indexOf("assets/top.png") < secondAt,
      `top-position drop landed after the second paragraph: ${JSON.stringify(located)}`,
    );
    assert(
      located.indexOf("assets/bottom.png") > secondAt,
      `bottom-position drop landed before the second paragraph: ${JSON.stringify(located)}`,
    );
    receipts.position = true;

    // Image while a non-Markdown tab is active: the Markdown editor is not an active target, so the
    // image opens as its own tab and the Markdown document is untouched.
    await host(`window.__nativeHost.dialogPath = ${q(txt)}`);
    await ui.shortcut("o");
    await activeTab(cdp, txt, "txt active");
    const mdBefore = await logicalSource();
    await drop({ paths: ["C:\\Docs\\orphan.png"] });
    await waitFor(cdp, "image opened beside inactive editor", has("C:\\Docs\\orphan.png"));
    assert((await logicalSource()) === mdBefore, "inactive editor consumed a drop");
    receipts.inactiveEditor = true;

    // Stalled native read: after the 4s claim bound the image opens once as a tab and the editor
    // stays unchanged; a late completion cannot claim it afterwards.
    await ui.click(tabSelector(md));
    await activeTab(cdp, md, "markdown active for stall");
    const beforeStall = await logicalSource();
    await host(`window.__nativeHost.gate("asset:slow.png")`);
    await drop({ paths: ["C:\\Docs\\slow.png"] });
    await waitForAnimationFrames(cdp, "claim pending", 30);
    assert(!(await paths()).includes("C:\\Docs\\slow.png"), "image opened before the claim bound");
    await waitFor(cdp, "stalled image opened as tab", has("C:\\Docs\\slow.png"), 15_000);
    await host(`window.__nativeHost.release("asset:slow.png")`);
    await waitForAnimationFrames(cdp, "late completion settled", 60);
    assert((await logicalSource()) === beforeStall, "late completion claimed the image");
    assert(
      (await paths()).filter((p) => p === "C:\\Docs\\slow.png").length === 1,
      "stalled image opened more than once",
    );
    receipts.stalled = true;

    // No editor mounted at all (empty window): the image simply opens.
    for (let guard = 0; guard < 20 && (await paths()).length; guard++) {
      await ui.shortcut("w");
      await waitForAnimationFrames(cdp, "close settled", 12);
      if (
        await evaluateJson(cdp, "close prompt", `!!document.querySelector('[role="alertdialog"]')`)
      )
        await ui.button("Don't save", '[role="alertdialog"]');
    }
    await waitFor(cdp, "empty window", `(${tabPaths}).length===0`);
    await drop({ paths: ["C:\\Docs\\startpage.png"] });
    await waitFor(cdp, "image opened from empty window", has("C:\\Docs\\startpage.png"));
    receipts.emptyWindow = true;
    return { status: "pass", receipts };
  } finally {
    await remove();
  }
}

const statusText = `[...document.querySelectorAll('[role="status"]')].map((e) => e.textContent).join("|")`;

// Opening documents through the native host: dialog and OS-open routes, the "Opening…" indicator,
// unsupported formats, recents re-granting, and error banners that a later open clears.
export async function runDocumentOpenOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const a = "D:\\docs\\a.txt";
  const b = "D:\\docs\\b.txt";
  const c = "D:\\docs\\c.txt";
  const granted = "D:\\granted\\note.md";
  const zip = "D:\\docs\\archive.zip";
  const receipts = {};
  const remove = await boot(
    cdp,
    navigate,
    ui,
    {
      files: {
        [a]: "alpha body",
        [b]: "bravo body",
        [c]: "charlie body",
        [granted]: "# Granted note\n\ngranted body\n",
      },
      recents: [
        { path: "recent-token-1", display_name: "note.md", display_path: granted, format: "md" },
      ],
      grants: { "recent-token-1": granted },
    },
    "empty",
  );
  const host = (expression) => evaluateJson(cdp, "host action", `(${expression}, true)`);
  const openEvent = (path) => host(`window.__nativeHost.emit("open-file", ${q(path)})`);
  try {
    await waitFor(cdp, "start page without tabs", `(${tabPaths}).length===0`);
    await waitFor(cdp, "open listener armed", `window.__nativeHost.listening("open-file")`);

    // Open file… through the dialog adds an active tab showing the file's text.
    await host(`window.__nativeHost.dialogPath = ${q(a)}`);
    await ui.shortcut("o");
    await activeTab(cdp, a, "dialog open active");
    await waitFor(cdp, "dialog open text", `${editorText}==="alpha body"`);
    receipts.dialogOpen = true;

    // OS-open of a slow file shows an indeterminate "Opening …" indicator until the read settles.
    await host(`window.__nativeHost.gate(${q(`read:${b}`)})`);
    await openEvent(b);
    await waitFor(cdp, "opening indicator", `(${statusText}).includes("Opening b.txt")`);
    assert(
      (await evaluateJson(cdp, "tabs while opening", tabPaths)).length === 1,
      "tab appeared before the read settled",
    );
    await host(`window.__nativeHost.release(${q(`read:${b}`)})`);
    await activeTab(cdp, b, "slow open active");
    await waitFor(cdp, "indicator cleared", `!(${statusText}).includes("Opening")`);
    receipts.openingIndicator = true;

    // The recents bookkeeping never holds the document or its indicator hostage.
    await host(`window.__nativeHost.gate("cmd:record_recent")`);
    await openEvent(c);
    await activeTab(cdp, c, "open with slow recents active");
    await waitFor(
      cdp,
      "text shown with recents pending",
      `${editorText}==="charlie body"&&!(${statusText}).includes("Opening")`,
    );
    assert(
      await evaluateJson(
        cdp,
        "recents still pending",
        `window.__nativeHost.gates.has("cmd:record_recent")`,
      ),
      "recents bookkeeping already settled",
    );
    await host(`window.__nativeHost.release("cmd:record_recent")`);
    receipts.indicatorBeforeBookkeeping = true;

    // Unsupported binary: no read, no tab, a clear message; a later plain open clears it.
    const readsBefore = await evaluateJson(cdp, "reads before", hostCount("read_document"));
    await openEvent(zip);
    await waitFor(cdp, "unsupported message", `document.body.innerText.includes("ZIP files yet")`);
    assert(
      (await evaluateJson(cdp, "reads after", hostCount("read_document"))) === readsBefore,
      "unsupported file was read",
    );
    assert(
      !(await evaluateJson(cdp, "zip tab", `(${tabPaths}).includes(${q(zip)})`)),
      "unsupported file got a tab",
    );
    await openEvent(a);
    await waitFor(
      cdp,
      "message cleared by plain open",
      `!document.body.innerText.includes("ZIP files yet")`,
    );
    await activeTab(cdp, a, "reopen existing activates");
    receipts.unsupported = true;

    // Recent entries re-grant through their token and open the resolved path.
    await ui.click('[data-vr-recent-path="recent-token-1"]');
    await activeTab(cdp, granted, "recent resolved path active");
    assert(
      await evaluateJson(
        cdp,
        "grant used",
        `window.__nativeHost.calls.some(c => c.cmd === "grant_known_file_token" && c.args.token === "recent-token-1")`,
      ),
      "recent token was not re-granted",
    );
    receipts.recent = true;
    return { status: "pass", receipts };
  } finally {
    await remove();
  }
}

const SESSION_FILES = {
  s1: "D:\\notes\\s1.md",
  s2: "D:\\notes\\s2.md",
  s3: "D:\\notes\\s3.md",
  s4: "D:\\notes\\s4.md",
  s5: "D:\\notes\\s5.md",
  good: "D:\\inbox\\good.md",
};
const sessionFileContents = () =>
  Object.fromEntries(
    Object.values(SESSION_FILES).map((p) => [p, `# ${p.split("\\").pop()}\n\nbody\n`]),
  );

// Launch + saved-session restore and the tab-focus rules that follow it. The host double delivers
// launch paths and a saved session exactly as the native shell does at startup.
export async function runDocumentLaunchRestoreOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const broken = "D:\\inbox\\broken.md";
  const receipts = {};
  const tabs = () => evaluateJson(cdp, "tab paths", tabPaths);
  const selected = () => evaluateJson(cdp, "selected", selectedPath);
  const errorShown = (text) => `document.body.innerText.includes(${q(text)})`;
  async function launch(config, label) {
    const remove = await boot(
      cdp,
      navigate,
      ui,
      { files: sessionFileContents(), expectedErrors: ["open:fail"], ...config },
      "empty",
    );
    await waitFor(
      cdp,
      `${label} restore settled`,
      `!document.querySelector('[data-testid="restoring-session"]')`,
    );
    return remove;
  }
  const S = SESSION_FILES;

  // First launched file fails, a later one succeeds, no saved session: the success is shown.
  let remove = await launch({ initialPaths: [broken, S.good] }, "failed then good");
  try {
    await activeTab(cdp, S.good, "later launch shown");
    await waitFor(cdp, "failure reported", errorShown("broken.md"));
    assert(JSON.stringify(await tabs()) === JSON.stringify([S.good]), "failed launch left a tab");
    receipts.laterLaunchWins = true;
  } finally {
    await remove();
  }

  // Failed launch + saved session: the restore opens every tab in saved order, the saved-active tab
  // takes over, and the launch failure message is still visible afterwards.
  remove = await launch(
    {
      initialPaths: [broken],
      session: [
        [S.s1, false],
        [S.s2, true],
        [S.s3, false],
      ],
    },
    "failed launch with session",
  );
  try {
    await waitFor(cdp, "session tabs restored", `(${tabPaths}).length===3`);
    assert(
      JSON.stringify(await tabs()) === JSON.stringify([S.s1, S.s2, S.s3]),
      "session order lost",
    );
    await activeTab(cdp, S.s2, "saved-active tab active");
    assert(
      await evaluateJson(cdp, "error kept", errorShown("broken.md")),
      "restore cleared the launch failure",
    );
    receipts.failedLaunchWithSession = true;

    // Closing the active tab without any visit history falls back to its right neighbour...
    await ui.shortcut("w");
    await waitFor(cdp, "right neighbour active", `${selectedPath}===${q(S.s3)}`);
    // ...and closing the last tab in the strip falls back to its left neighbour.
    await ui.shortcut("w");
    await waitFor(cdp, "left neighbour active", `${selectedPath}===${q(S.s1)}`);
    receipts.neighbourFallback = true;
  } finally {
    await remove();
  }

  // A launched file keeps the first position and activation; restored tabs follow in saved order.
  remove = await launch(
    {
      initialPaths: [S.good],
      session: [
        [S.s1, false],
        [S.s2, true],
        [S.s3, false],
      ],
    },
    "launch plus session",
  );
  try {
    await waitFor(cdp, "launch plus session tabs", `(${tabPaths}).length===4`);
    assert(
      JSON.stringify(await tabs()) === JSON.stringify([S.good, S.s1, S.s2, S.s3]),
      `tab order wrong: ${await tabs()}`,
    );
    assert((await selected()) === S.good, "launched file lost activation to the restore");
    receipts.launchOrder = true;
  } finally {
    await remove();
  }

  // MRU focus: visit history beats the spatial neighbour, closed history entries are skipped, and
  // closing the last tab shows the empty state.
  remove = await launch(
    {
      session: [
        [S.s1, false],
        [S.s2, false],
        [S.s3, false],
        [S.s4, false],
        [S.s5, true],
      ],
    },
    "five tab session",
  );
  try {
    await waitFor(cdp, "five tabs", `(${tabPaths}).length===5`);
    await activeTab(cdp, S.s5, "last tab active");
    for (const path of [S.s2, S.s4, S.s5]) {
      await ui.click(tabSelector(path));
      await activeTab(cdp, path, `visit ${path}`);
    }
    await closeTabWithX(cdp, S.s4);
    await waitFor(cdp, "inactive tab closed", `!(${tabPaths}).includes(${q(S.s4)})`);
    assert((await selected()) === S.s5, "closing an inactive tab moved focus");
    await ui.shortcut("w");
    await waitFor(cdp, "MRU tab active", `${selectedPath}===${q(S.s2)}`);
    receipts.mruFocus = true;
    for (let i = 0; i < 3; i++) await ui.shortcut("w");
    await waitFor(
      cdp,
      "empty state after last close",
      `(${tabPaths}).length===0&&!document.querySelector('${ACTIVE}')`,
    );
    receipts.emptyState = true;
    return { status: "pass", receipts };
  } finally {
    await remove();
  }
}

// MDX component imports are brokered grants owned by their tab: closing the tab revokes exactly the
// imports it was granted (once each, however often they re-resolved) and never the entry itself.
export async function runDocumentMdxGrantOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const entry = "D:\\notes\\article.mdx";
  const chart = "D:\\notes\\Chart.jsx";
  const footer = "D:\\notes\\Footer.jsx";
  const plain = "D:\\notes\\plain.mdx";
  const mdxSource = (extra = "") =>
    `import Chart from "./Chart.jsx";\nimport Footer from "./Footer.jsx";\n\n# Article\n\n<Chart />\n\n<Footer />\n${extra}`;
  const receipts = {};
  const remove = await boot(
    cdp,
    navigate,
    ui,
    {
      files: {
        [entry]: mdxSource(),
        [chart]: "export default function Chart() { return <p>chart component rendered</p>; }\n",
        [footer]: "export default function Footer() { return <p>footer component rendered</p>; }\n",
        [plain]: "# Plain MDX\n\nNo imports here.\n",
      },
      initialPaths: [entry],
    },
    "empty",
  );
  const revokes = (path) =>
    evaluateJson(
      cdp,
      "revoke count",
      `window.__nativeHost.calls.filter(c => c.cmd === "revoke_path" && c.args.path === ${q(path)}).length`,
    );
  const totalRevokes = () => evaluateJson(cdp, "total revokes", hostCount("revoke_path"));
  try {
    await activeTab(cdp, entry, "mdx entry active");
    await waitFor(
      cdp,
      "mdx preview mounted",
      `!!document.querySelector('iframe[title="MDX preview"]')`,
      30_000,
    );
    await waitFor(cdp, "mdx imports read", `${hostCount("read_relative_script")}>=2`, 30_000);
    assert(
      !(await evaluateJson(
        cdp,
        "mdx error cards",
        `!!document.querySelector('[data-vr-mdx-error-card]')`,
      )),
      "mdx import resolution failed",
    );
    await waitFor(cdp, "import grants minted", `${hostCount("grant_relative_file")}>=2`);
    // Re-resolving the same imports (a source edit recompiles the preview) must not double-track.
    const before = await evaluateJson(cdp, "grant count", hostCount("grant_relative_file"));
    await ui.click('button[aria-label="Show MDX source"]');
    await waitFor(cdp, "mdx source editor", `!!document.querySelector('${ACTIVE} .cm-content')`);
    await ui.click(`${ACTIVE} .cm-content`);
    await key(cdp, "End", "End", 35, 2);
    await cdp.send("Input.insertText", { text: "\n\nAdded paragraph after edit.\n" });
    await waitFor(
      cdp,
      "imports re-resolved after edit",
      `${hostCount("grant_relative_file")}>${before}`,
      20_000,
    );
    receipts.grantsBeforeClose = before;
    assert((await totalRevokes()) === 0, "grants revoked while the tab is open");

    await ui.shortcut("w");
    await waitFor(
      cdp,
      "mdx close prompt or close",
      `!!document.querySelector('[role="alertdialog"]')||!(${tabPaths}).includes(${q(entry)})`,
    );
    if (await evaluateJson(cdp, "mdx prompt", `!!document.querySelector('[role="alertdialog"]')`))
      await ui.button("Don't save", '[role="alertdialog"]');
    await waitFor(cdp, "mdx tab closed", `!(${tabPaths}).includes(${q(entry)})`);
    await waitFor(cdp, "import grants revoked", `${hostCount("revoke_path")}>=2`);
    assert(
      (await revokes(chart)) === 1 && (await revokes(footer)) === 1,
      "imports not revoked exactly once",
    );
    assert((await revokes(entry)) === 0, "entry path was revoked with its imports");
    receipts.revoked = { chart: await revokes(chart), footer: await revokes(footer) };

    // An MDX tab that was never granted anything revokes nothing when it closes.
    const revokesBefore = await totalRevokes();
    await evaluateJson(cdp, "dialog path", `(window.__nativeHost.dialogPath = ${q(plain)}, true)`);
    await ui.shortcut("o");
    await activeTab(cdp, plain, "plain mdx active");
    await waitFor(
      cdp,
      "plain mdx preview mounted",
      `!!document.querySelector('iframe[title="MDX preview"]')`,
      30_000,
    );
    await ui.shortcut("w");
    await waitFor(cdp, "plain mdx closed", `!(${tabPaths}).includes(${q(plain)})`);
    await waitForAnimationFrames(cdp, "plain close settled", 30);
    assert(
      (await totalRevokes()) === revokesBefore,
      "closing an import-free mdx tab revoked something",
    );
    assert((await revokes(plain)) === 0, "entry path revoked on close");
    receipts.noGrantsNoRevokes = true;
    return { status: "pass", receipts };
  } finally {
    await remove();
  }
}

const PANES = `[...document.querySelectorAll('[data-vr-document-path]')].map((el) => {
  const cs = getComputedStyle(el);
  return {
    path: el.dataset.vrDocumentPath,
    pane: el.dataset.vrPaneState,
    router: el.dataset.vrRouterState,
    contentVisibility: cs.contentVisibility,
    visibility: cs.visibility,
    opacity: cs.opacity,
    zIndex: cs.zIndex,
    pointerEvents: cs.pointerEvents,
    inert: el.hasAttribute('inert'),
    ariaHidden: el.getAttribute('aria-hidden'),
  };
})`;

// Switching between tabs: only the active pane takes input, the pane just left stays paint-warm,
// everything else is hidden, recently used documents are never remounted, long sessions plateau at
// a bounded number of live routers, and evicted documents come back whole.
export async function runDocumentTabSwitchOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  const panes = () => evaluateJson(cdp, "pane states", PANES);
  const byPath = (list) => Object.fromEntries(list.map((p) => [p.path, p]));
  async function newText() {
    const before = (await evaluateJson(cdp, "tabs", tabPaths)).length;
    await newTextFromMenu(ui);
    await waitFor(
      cdp,
      "new text tab",
      `(${tabPaths}).length===${before + 1}&&!!document.querySelector('${ACTIVE} .cm-content')`,
    );
    return evaluateJson(cdp, "new tab path", selectedPath);
  }
  async function visit(path) {
    await ui.click(tabSelector(path));
    await activeTab(cdp, path, `visit ${path}`);
  }
  await resetBrowserState(cdp);
  await navigate("md");
  await waitFor(
    cdp,
    "markdown ready",
    `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
  );
  const md = await evaluateJson(cdp, "md path", selectedPath);
  const u1 = await newText();
  const u2 = await newText();
  const u3 = await newText();

  // Active pane is fully visible and interactive; the previous pane is warm (painted, transparent,
  // inert); older panes are hidden.
  let state = byPath(await panes());
  assert(state[u3].pane === "active" && state[u3].router === "live", "active pane not live");
  assert(
    state[u3].visibility === "visible" &&
      state[u3].opacity === "1" &&
      state[u3].zIndex === "1" &&
      !state[u3].inert,
    "active pane styling wrong",
  );
  assert(
    state[u2].pane === "warm" &&
      state[u2].visibility === "visible" &&
      state[u2].opacity === "0" &&
      state[u2].inert &&
      state[u2].ariaHidden === "true" &&
      state[u2].pointerEvents === "none",
    `previous pane not warm: ${JSON.stringify(state[u2])}`,
  );
  for (const cold of [md, u1]) {
    assert(
      state[cold].pane === "cold" &&
        state[cold].contentVisibility === "hidden" &&
        state[cold].visibility === "hidden" &&
        state[cold].pointerEvents === "none",
      `older pane not hidden: ${JSON.stringify(state[cold])}`,
    );
  }
  receipts.warmPolicy = true;

  // Revisiting recently used documents never remounts them (same editor element throughout).
  await evaluateJson(
    cdp,
    "tag u1 editor",
    `(() => { const pane = document.querySelector('[data-vr-document-path=${q(u1)}]'); pane.querySelector('.cm-content').setAttribute('data-qa-same', 'yes'); return true; })()`,
  );
  for (const path of [u1, md, u2, u1, u3, md, u1]) await visit(path);
  assert(
    await evaluateJson(
      cdp,
      "same editor",
      `document.querySelector('[data-vr-document-path=${q(u1)}] .cm-content')?.getAttribute('data-qa-same')==='yes'`,
    ),
    "recently used tab was remounted",
  );
  receipts.noRemount = true;

  // A tab switch leaves an uninvolved live pane's DOM untouched.
  await visit(u2);
  await evaluateJson(
    cdp,
    "observe uninvolved pane",
    `(() => { const pane = document.querySelector('[data-vr-document-path=${q(u3)}]'); window.__vrMutations = 0; new MutationObserver((r) => { window.__vrMutations += r.length; }).observe(pane, { subtree: true, childList: true, attributes: true, characterData: true }); return true; })()`,
  );
  await visit(u1);
  await waitForAnimationFrames(cdp, "switch settled", 20);
  const mutations = await evaluateJson(cdp, "mutations", `window.__vrMutations`);
  assert(mutations === 0, `uninvolved pane mutated ${mutations} times during a tab switch`);
  receipts.uninvolvedUntouched = true;

  // Window resize hides inactive panes for the resize, then restores only the previous one. Each
  // pane's state is recorded as it changes, so the transition is proven regardless of timing.
  await visit(u2);
  await waitForAnimationFrames(cdp, "switch settled before resize", 20);
  await evaluateJson(
    cdp,
    "record pane states",
    `(() => {
      window.__vrPaneLog = {};
      for (const path of [${q(u1)}, ${q(u3)}]) {
        const pane = [...document.querySelectorAll('[data-vr-document-path]')].find((e) => e.dataset.vrDocumentPath === path);
        const log = (window.__vrPaneLog[path] = [pane.dataset.vrPaneState]);
        new MutationObserver(() => {
          if (log[log.length - 1] !== pane.dataset.vrPaneState) log.push(pane.dataset.vrPaneState);
        }).observe(pane, { attributes: true });
      }
      window.dispatchEvent(new Event("resize"));
      return true;
    })()`,
  );
  await waitFor(
    cdp,
    "previous pane restored after resize",
    `window.__vrPaneLog[${q(u1)}].join(">")==="warm>cold>warm"`,
  );
  const paneLog = await evaluateJson(cdp, "pane log", `window.__vrPaneLog`);
  assert(
    paneLog[u1].join(">") === "warm>cold>warm",
    `previous pane resize transition wrong: ${paneLog[u1].join(">")}`,
  );
  assert(
    paneLog[u3].join(">") === "cold",
    `unrelated pane changed on resize: ${paneLog[u3].join(">")}`,
  );
  state = byPath(await panes());
  assert(
    state[u1].contentVisibility === "visible" && state[u1].opacity === "0" && state[u1].inert,
    "previous pane not painted-warm after resize",
  );
  assert(state[u3].contentVisibility === "hidden", "unrelated pane painted after resize");
  receipts.resize = true;

  // Long session: live routers plateau, the rest become shells, and every tab comes back whole.
  await visit(u1);
  await ui.replace(`${ACTIVE} .cm-content`, "unique survivor text");
  const created = [];
  for (let i = 0; i < 11; i++) created.push(await newText());
  const total = (await evaluateJson(cdp, "tabs", tabPaths)).length;
  await waitFor(
    cdp,
    "live routers bounded",
    `[...document.querySelectorAll('[data-vr-router-state="live"]')].length<=8&&[...document.querySelectorAll('[data-vr-router-state="shell"],[data-vr-router-state="deferred"]')].length>=${total - 9}`,
    30_000,
  );
  const counts = await evaluateJson(
    cdp,
    "router counts",
    `({live: document.querySelectorAll('[data-vr-router-state="live"]').length, shell: document.querySelectorAll('[data-vr-router-state="shell"]').length, deferred: document.querySelectorAll('[data-vr-router-state="deferred"]').length})`,
  );
  assert(counts.live + counts.shell + counts.deferred === total, "pane census does not add up");
  receipts.plateau = { total, ...counts };
  // The evicted document is selected: its router mounts in the very commit that activates it.
  const evictedState = byPath(await panes())[u1];
  assert(
    evictedState.router === "shell",
    `first untitled tab was not evicted: ${evictedState.router}`,
  );
  const mounted = JSON.parse(
    await evaluate(
      cdp,
      "activate evicted tab",
      `(async () => { document.querySelector('[data-vr-tab-path=${q(u1)}]').click(); await new Promise((r) => requestAnimationFrame(r)); const pane = document.querySelector('[data-vr-document-path=${q(u1)}]'); return JSON.stringify({ router: pane.dataset.vrRouterState, pane: pane.dataset.vrPaneState, editor: !!pane.querySelector('.cm-editor') }); })()`,
    ),
  );
  assert(
    mounted.router === "live" && mounted.pane === "active" && mounted.editor,
    `evicted tab mounted empty: ${JSON.stringify(mounted)}`,
  );
  await waitFor(cdp, "evicted tab content restored", `${editorText}==="unique survivor text"`);
  receipts.evictedRestored = true;
  return { status: "pass", receipts };
}

// A document whose unsaved state lives only in its mounted editor (dirty DOCX) is never unmounted
// by the ordinary live-router limit, while clean documents beyond the limit become shells.
export async function runDocumentProtectedPaneOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  await resetBrowserState(cdp);
  await navigate("txt");
  await waitFor(cdp, "txt editor", `!!document.querySelector('${ACTIVE} .cm-content')`);
  const first = await evaluateJson(cdp, "first path", selectedPath);
  await ui.button("New", "aside");
  await ui.button("New DOCX");
  await waitFor(
    cdp,
    "new DOCX painted",
    `!!document.querySelector('${ACTIVE} .paged-editor__pages')`,
  );
  const docx = await evaluateJson(cdp, "docx path", selectedPath);
  await ui.click('button[title="Insert table"]');
  await waitForAnimationFrames(cdp, "table menu opens", 5);
  await key(cdp, "ArrowDown", "ArrowDown", 40);
  await key(cdp, "Enter", "Enter", 13);
  await waitFor(
    cdp,
    "DOCX dirty",
    `!!document.querySelector('${SELECTED_TAB} [data-vr-tab-dirty-indicator]')`,
    10_000,
  );
  for (let i = 0; i < 11; i++) {
    const before = (await evaluateJson(cdp, "tabs", tabPaths)).length;
    await newTextFromMenu(ui);
    await waitFor(
      cdp,
      "new text tab",
      `(${tabPaths}).length===${before + 1}&&!!document.querySelector('${ACTIVE} .cm-content')`,
    );
  }
  const total = (await evaluateJson(cdp, "tabs", tabPaths)).length;
  await waitFor(
    cdp,
    "ordinary routers shelled",
    `document.querySelectorAll('[data-vr-router-state="live"]').length<=9&&document.querySelectorAll('[data-vr-router-state="shell"],[data-vr-router-state="deferred"]').length>=${total - 10}`,
    30_000,
  ).catch(async (error) => {
    throw new Error(
      `${error.message}: ${JSON.stringify((await evaluateJson(cdp, "panes", PANES)).map((p) => `${p.path.slice(-12)}:${p.pane}/${p.router}`))}`,
    );
  });
  const state = Object.fromEntries(
    (await evaluateJson(cdp, "panes", PANES)).map((p) => [p.path, p]),
  );
  assert(state[docx].router === "live", `dirty DOCX was unmounted: ${state[docx].router}`);
  assert(state[first].router !== "live", `clean old tab stayed live: ${state[first].router}`);
  const live = Object.values(state).filter((p) => p.router === "live").length;
  return { status: "pass", total, live, docx: state[docx].router, first: state[first].router };
}

// Per-tab view modes: a view change belongs to the tab the user is in and survives tab switches.
export async function runDocumentViewStateOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  await resetBrowserState(cdp);
  await navigate("md");
  const visible = (selector) =>
    `[...document.querySelectorAll(${q(`${ACTIVE} ${selector}`)})].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })`;
  const raw = visible(".cm-content");
  const live = `${visible('[aria-label="Markdown Hybrid editor"]')}&&!(${raw})`;
  const modeOf = async () =>
    (await evaluateJson(cdp, "live view", live))
      ? "live"
      : (await evaluateJson(cdp, "raw view", raw))
        ? "raw"
        : "none";
  const settled = async (label) => {
    await waitFor(cdp, `${label} view mounted`, `${live}||${raw}`);
    return modeOf();
  };
  const flip = async (mode) => {
    await ui.click(
      mode === "live"
        ? 'button[aria-label="Show raw Markdown source"]'
        : 'button[aria-label="Show live editor"]',
    );
    const target = mode === "live" ? "raw" : "live";
    await waitFor(cdp, `flipped to ${target}`, target === "live" ? live : raw);
    return target;
  };
  const opposite = (mode) => (mode === "live" ? "raw" : "live");

  const first = await evaluateJson(cdp, "first path", selectedPath);
  const firstStart = await settled("first");
  await ui.button("New", "aside");
  await ui.button("New Markdown");
  await waitFor(cdp, "second tab", `(${tabPaths}).length===2&&${selectedPath}!==${q(first)}`);
  const second = await evaluateJson(cdp, "second path", selectedPath);
  const secondStart = await settled("second");

  // Changing the second tab's view leaves the first tab's view alone.
  const secondNow = await flip(secondStart);
  await ui.click(tabSelector(first));
  await activeTab(cdp, first, "first tab active");
  assert(
    (await settled("first revisited")) === firstStart,
    "second tab's change leaked to the first tab",
  );
  // Changing the first tab's view and returning: the second tab kept its own.
  const firstNow = await flip(firstStart);
  await ui.click(tabSelector(second));
  await activeTab(cdp, second, "second tab active again");
  assert(
    (await settled("second revisited")) === secondNow,
    "first tab's change leaked to the second tab",
  );
  await ui.click(tabSelector(first));
  await activeTab(cdp, first, "first tab revisited");
  assert((await settled("first final")) === firstNow, "first tab lost its own view change");
  assert(
    firstNow === opposite(firstStart) && secondNow === opposite(secondStart),
    "flip did not change views",
  );
  return { status: "pass", first, second, firstStart, secondStart, firstNow, secondNow };
}

// Unsaved-state bookkeeping per format: typing and sub-page edits mark their tab at once, the
// close guard sees them immediately, and saving clears them.
export async function runDocumentDirtyStateOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  const dirty = `!!document.querySelector('${SELECTED_TAB} [data-vr-tab-dirty-indicator]')`;
  const offersSave = `/\\bSave\\b/.test(document.querySelector('[data-vr-doc-status]')?.innerText||'')`;
  const alert = (label) =>
    `!!document.querySelector('[role="alertdialog"][aria-label=${q(label)}]')`;

  // TXT: a keystroke marks the tab dirty and updates the live chrome; saving writes and clears it.
  await resetBrowserState(cdp);
  await navigate("txt");
  await waitFor(cdp, "txt editor", `!!document.querySelector('${ACTIVE} .cm-content')`);
  const txtPath = await evaluateJson(cdp, "txt path", selectedPath);
  await ui.click(`${ACTIVE} .cm-content`);
  await cdp.send("Input.insertText", { text: " plus typed words" });
  await waitFor(cdp, "keystroke marks dirty", dirty, 5_000);
  await waitFor(cdp, "bottom bar offers Save", offersSave, 5_000);
  await ui.shortcut("s");
  await waitFor(
    cdp,
    "txt saved and clean",
    `!(${dirty})&&window.__viewrightQaText.read(${q(txtPath)}).content.includes('plus typed words')`,
  );
  await waitFor(
    cdp,
    "bottom bar shows Saved",
    `(document.querySelector('[data-vr-doc-status]')?.innerText||'').includes('Saved')`,
  );
  receipts.txt = true;

  // DOCX: a document edit makes the tab dirty immediately, closing asks, discarding closes.
  await ui.button("New", "aside");
  await ui.button("New DOCX");
  await waitFor(
    cdp,
    "new DOCX painted",
    `!!document.querySelector('${ACTIVE} .paged-editor__pages')`,
  );
  await waitFor(cdp, "clean new DOCX", `!(${dirty})`);
  await ui.click('button[title="Insert table"]');
  await waitForAnimationFrames(cdp, "table menu opens", 5);
  await key(cdp, "ArrowDown", "ArrowDown", 40);
  await key(cdp, "Enter", "Enter", 13);
  await waitFor(cdp, "DOCX edit marks tab dirty", dirty, 10_000);
  // Dismiss the table-size grid, which stays open over the page after an insert.
  await key(cdp, "Escape", "Escape", 27);
  await waitFor(
    cdp,
    "table grid dismissed",
    `!document.querySelector('button[aria-label^="Insert 10 rows by"]')`,
  );
  await ui.shortcut("w");
  await waitFor(cdp, "DOCX close prompt", alert("Save changes?"));
  await ui.button("Don't save", '[role="alertdialog"]');
  await waitFor(cdp, "DOCX closed", `(${tabPaths}).length===1`);
  receipts.docx = true;

  // HTML: a source edit dirties the entry tab at once and the close guard offers the page-aware choice.
  await navigate("html");
  await waitFor(
    cdp,
    "html ready",
    `!!document.querySelector('button[aria-label="Toggle source"]')`,
  );
  if (
    !(await evaluateJson(cdp, "source open", `!!document.querySelector('${ACTIVE} .cm-content')`))
  )
    await ui.click('button[aria-label="Toggle source"]');
  await waitFor(cdp, "html source editor", `!!document.querySelector('${ACTIVE} .cm-content')`);
  await ui.click(`${ACTIVE} .cm-content`);
  await cdp.send("Input.insertText", { text: "<!-- edit -->" });
  await waitFor(cdp, "html edit marks tab dirty", dirty, 5_000);
  await waitFor(cdp, "html bottom bar offers Save live", offersSave, 5_000);
  await ui.shortcut("w");
  const guardSelector = '[role="dialog"][aria-label="Save changes before closing?"]';
  await waitFor(cdp, "html close guard", `!!document.querySelector(${q(guardSelector)})`);
  const guard = await evaluateJson(
    cdp,
    "html guard",
    `document.querySelector(${q(guardSelector)}).innerText`,
  );
  receipts.html = guard.slice(0, 80);
  assert(/Cancel/.test(guard), `html close guard lacks Cancel: ${guard}`);
  await ui.button("Cancel", guardSelector);
  await waitFor(
    cdp,
    "html guard cancelled",
    `!document.querySelector(${q(guardSelector)})&&${dirty}`,
  );
  return { status: "pass", receipts };
}

// Discarding one tab's unsaved PDF edits clears only that tab's unsaved state: the other tab stays
// dirty, and the discarded PDF reopens clean.
export async function runDocumentPdfDiscardOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const tabDirty = (path) =>
    `!!document.querySelector(${q(`${tabSelector(path)} [data-vr-tab-dirty-indicator]`)})`;
  await resetBrowserState(cdp);
  await navigate("pdf");
  await waitFor(cdp, "PDF painted", `document.querySelector('[data-page="1"] canvas')?.width>0`);
  const pdf = await evaluateJson(cdp, "pdf path", selectedPath);
  await newTextFromMenu(ui);
  await waitFor(
    cdp,
    "new text tab",
    `(${tabPaths}).length===2&&!!document.querySelector('${ACTIVE} .cm-content')`,
  );
  const scratch = await evaluateJson(cdp, "scratch path", selectedPath);
  await ui.replace(`${ACTIVE} .cm-content`, "scratch draft text");
  await waitFor(cdp, "scratch dirty", tabDirty(scratch));
  await ui.click(tabSelector(pdf));
  await activeTab(cdp, pdf, "pdf active");
  await ui.click('[aria-label="Add text"]');
  await waitFor(
    cdp,
    "PDF annotation tool ready",
    `document.querySelector('[aria-label="Add text"]')?.getAttribute('aria-pressed')==='true'&&document.querySelector('[data-page="1"] .annotationEditorLayer')?.getBoundingClientRect().width>40`,
  );
  const point = await evaluateJson(
    cdp,
    "placement",
    `(() => { const r = document.querySelector('[data-page="1"] .annotationEditorLayer').getBoundingClientRect(); return { x: r.left + 80, y: r.top + 260 }; })()`,
  );
  await mouseClick(cdp, point.x, point.y);
  await waitFor(
    cdp,
    "PDF text draft",
    `!!document.querySelector('.freeTextEditor [contenteditable="true"]')`,
  );
  await cdp.send("Input.insertText", { text: "discard me" });
  await ui.click('[aria-label="Add text"]');
  await waitFor(
    cdp,
    "PDF dirty",
    `${tabDirty(pdf)}&&document.querySelector('[aria-label="Add text"]')?.getAttribute('aria-pressed')==='false'`,
  );
  await ui.shortcut("w");
  await waitFor(
    cdp,
    "PDF close prompt",
    `!!document.querySelector('[role="alertdialog"][aria-label="Save changes?"]')`,
  );
  await ui.button("Don't save", '[role="alertdialog"]');
  await waitFor(cdp, "PDF closed", `!(${tabPaths}).includes(${q(pdf)})`);
  assert(
    await evaluateJson(cdp, "scratch still dirty", tabDirty(scratch)),
    "closing the PDF cleared another tab's unsaved state",
  );
  await ui.shortcut("t", 10);
  await activeTab(cdp, pdf, "pdf reopened");
  await waitFor(
    cdp,
    "reopened PDF painted",
    `document.querySelector('[data-page="1"] canvas')?.width>0`,
  );
  await waitForAnimationFrames(cdp, "reopened PDF settled", 20);
  assert(
    !(await evaluateJson(cdp, "reopened dirty", tabDirty(pdf))),
    "discarded PDF reopened dirty",
  );
  assert(
    await evaluateJson(cdp, "scratch dirty kept", tabDirty(scratch)),
    "other tab lost its unsaved state",
  );
  return { status: "pass", pdf, scratch };
}

// Scanned-page OCR. The fixture is image-only, so the viewer finds no text layer and offers
// "Recognize text on this page". Pressing it rasterizes page 1 and sends the PNG to `ocr_page`;
// the fake host answers two lines whose boxes PdfOcrLayer places over the page as selectable text
// that the app's own find bar can search. The command carries no page number, so the PNG's
// dimensions stand in for "page 1 at 300 DPI".
const SCANNED_PATH = "/test/scanned.pdf";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCANNED_PDF_URL = `data:application/pdf;base64,${readFileSync(
  resolve(ROOT, "scripts/fixtures/scanned-one-page.pdf"),
).toString("base64")}`;
const FIND = '[role="search"][aria-label="Find in document"]';
const FIND_INPUT = '[aria-label="Find text"]';
const FIND_STATUS = `(document.querySelector('${FIND} [role="status"]')?.textContent ?? '')`;
const PAGE_ONE_PAINTED = `document.querySelector('[data-page="1"] canvas')?.width>0`;
const OCR_BUTTON = '[aria-label="Recognize text on this page"]';
const OCR_RUNNING = '[aria-label="Recognizing text"]';
const OCR_LAYER = `[...document.querySelectorAll('[data-page="1"] [role="group"][aria-label="Recognized text"] span')]`;
const OCR_FAILURE = "Text recognition failed: OCR recognition failed: fake host rejected";

// Opens the scanned fixture in the pdf.js viewer (the Windows platform flag) under a fresh host.
async function openScannedPdf(cdp, navigate, ui, ocr) {
  await resetBrowserState(cdp);
  const handle = await installNativeHost(cdp, {
    files: { [SCANNED_PATH]: "" },
    binaries: { [SCANNED_PATH]: SCANNED_PDF_URL },
    initialPaths: [SCANNED_PATH],
    ocr,
    // The failure case makes the product log its own OCR error; that line is expected.
    expectedErrors: ["pdf:ocr-page-failed"],
  });
  try {
    await navigate("empty&qaPlatform=windows");
    await acceptLegalGate(cdp, ui);
    await waitFor(cdp, "scanned PDF painted", PAGE_ONE_PAINTED);
    return handle;
  } catch (error) {
    await handle.dispose();
    throw error;
  }
}

export async function runDocumentOcrOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  // The page is 400 x 500 pt; the viewer rasterizes it at 300 DPI (pdf.js scale 300 / 72).
  const expectedPng = { width: Math.ceil(400 * (300 / 72)), height: Math.ceil(500 * (300 / 72)) };

  // 1. Recognition succeeds. Opening does not run OCR; pressing the control shows progress while
  // the call is held, then the two lines become a text layer and find can search them.
  const recognized = await openScannedPdf(cdp, navigate, ui, {});
  try {
    await waitFor(
      cdp,
      "scanned page offers recognition",
      `!!document.querySelector(${q(OCR_BUTTON)})`,
    );
    const beforePress = await recognized.count("ocr_page");
    assert(beforePress === 0, "opening a scanned page ran OCR before the user asked");

    await recognized.gate("cmd:ocr_page");
    await ui.click(OCR_BUTTON);
    await recognized.wait("recognition call held", `n.waiting("cmd:ocr_page")===1`);
    await waitFor(cdp, "progress shown", `!!document.querySelector(${q(OCR_RUNNING)})`);
    receipts.progressShown = true;
    await recognized.release("cmd:ocr_page");

    await waitFor(cdp, "recognized lines on page 1", `${OCR_LAYER}.length===2`);
    const layer = await evaluateJson(
      cdp,
      "recognized line boxes",
      `${OCR_LAYER}.map((span) => ({ text: span.textContent, left: span.style.left, top: span.style.top, width: span.style.width }))`,
    );
    receipts.layer = layer;
    assert(
      layer[0].text === "Scanned line one" && layer[1].text === "Second scanned line",
      `recognized text is wrong: ${JSON.stringify(layer)}`,
    );
    assert(
      layer[0].left === "12.5%" && layer[0].top === "12.5%" && layer[0].width === "50%",
      `first line is not placed at its normalized box: ${JSON.stringify(layer[0])}`,
    );
    assert(
      layer[1].top === "25%",
      `second line is not placed at its box: ${JSON.stringify(layer[1])}`,
    );

    await ui.shortcut("f");
    await waitFor(cdp, "find bar open", `!!document.querySelector(${q(FIND)})`);
    await ui.replace(FIND_INPUT, "Scanned line");
    await waitFor(cdp, "find matches recognized text", `${FIND_STATUS}.startsWith("Match 1 of")`);
    receipts.findStatus = await evaluateJson(cdp, "find status", FIND_STATUS);

    const requests = await recognized.get("n.ocr.requests", "ocr requests");
    receipts.ocrRequests = requests;
    assert(
      (await recognized.count("ocr_page")) === 1 && requests.length === 1,
      `ocr_page was not called exactly once: ${JSON.stringify(requests)}`,
    );
    assert(
      requests[0].width === expectedPng.width && requests[0].height === expectedPng.height,
      `ocr_page image is not page 1 at 300 DPI: ${JSON.stringify(requests[0])}`,
    );
  } finally {
    await recognized.dispose();
  }

  // 2. Recognition fails. The product's own message shows in the toolbar, the page still renders
  // with no text layer, and the control stays available for a retry.
  const failed = await openScannedPdf(cdp, navigate, ui, {
    error: "OCR recognition failed: fake host rejected",
  });
  try {
    await waitFor(
      cdp,
      "scanned page offers recognition",
      `!!document.querySelector(${q(OCR_BUTTON)})`,
    );
    await ui.click(OCR_BUTTON);
    await waitFor(
      cdp,
      "OCR failure message shown",
      `[...document.querySelectorAll('[role="alert"]')].some((el) => el.textContent.includes(${q(OCR_FAILURE)}))`,
    );
    assert(
      await evaluateJson(cdp, "page after failure", PAGE_ONE_PAINTED),
      "failed OCR removed the page",
    );
    assert(
      !(await evaluateJson(
        cdp,
        "text layer after failure",
        `!!document.querySelector('[aria-label="Recognized text"]')`,
      )),
      "failed OCR still mounted a recognized text layer",
    );
    assert(
      await evaluateJson(cdp, "retry offered", `!!document.querySelector(${q(OCR_BUTTON)})`),
      "failed OCR removed the retry control",
    );
    assert((await failed.count("ocr_page")) === 1, "failed OCR did not call ocr_page exactly once");
    receipts.failureMessage = OCR_FAILURE;
  } finally {
    await failed.dispose();
  }

  // 3. Backend absent. The availability probe answers false once per session, and no recognition
  // control is offered for the scanned page, so nothing can start OCR.
  const absent = await openScannedPdf(cdp, navigate, ui, { available: false });
  try {
    await absent.wait("availability probe answered", `n.count("ocr_available")===1`);
    await waitForAnimationFrames(cdp, "probe result rendered", 30);
    assert(
      !(await evaluateJson(
        cdp,
        "recognize control absent",
        `!!document.querySelector(${q(OCR_BUTTON)})`,
      )),
      "OCR control is offered although the backend is absent",
    );
    assert(
      !(await evaluateJson(
        cdp,
        "live text control absent",
        `!!document.querySelector('[aria-label^="Live Text"]')`,
      )),
      "Live Text is offered although the backend is absent",
    );
    assert((await absent.count("ocr_page")) === 0, "ocr_page ran although the backend is absent");
    assert(
      (await absent.count("ocr_available")) === 1,
      "availability probe was not called exactly once",
    );
    receipts.absentControlsHidden = true;
  } finally {
    await absent.dispose();
  }
  return { status: "pass", receipts };
}

// ---------------------------------------------------------------------------------------------
// Format hardening outcomes (replace the isolated sanitizer, DOCX budget and format-agreement units)
// ---------------------------------------------------------------------------------------------

const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

// Hostile inline HTML in a Markdown file, Safe HTML on: the printed document keeps the harmless
// text, drops script/handlers/javascript: links/remote images, and only the document's own relative
// image is ever read through the native broker (a forged data-vr-local-src is never fetched).
export async function runMarkdownSafeHtmlOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const md = "D:\\docs\\hostile.md";
  const source = [
    "# Hostile page",
    "",
    '<p onclick="window.__pwned=1" style="background:url(javascript:1)">kept paragraph</p>',
    "",
    "<script>window.__pwned = 2</script>",
    "",
    '<iframe src="https://evil.test/x"></iframe>',
    "",
    '<a href="javascript:alert(1)">bad link</a>',
    "",
    '<img src="https://evil.test/y.png"><img src="assets/a.png" alt="a"><img data-vr-local-src="secret.png">',
    "",
  ].join("\n");
  await resetBrowserState(cdp);
  await evaluateJson(
    cdp,
    "seed safe html setting",
    `(localStorage.setItem("vr.settings.v1", JSON.stringify({ markdownSafeHtml: true, brandDefaultMigrated: true, appFontDefaultMigrated: true })), true)`,
  );
  const handle = await installNativeHost(cdp, {
    files: { [md]: source },
    assets: { "assets/a.png": `data:image/png;base64,${TINY_PNG_B64}` },
    initialPaths: [md],
  });
  try {
    await navigate("empty");
    await acceptLegalGate(cdp, ui);
    await activeTab(cdp, md, "hostile markdown active");
    await waitFor(
      cdp,
      "markdown editor ready",
      `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
    );
    await ui.shortcut("p");
    await waitFor(
      cdp,
      "hostile markdown print host",
      `!!document.querySelector('${PRINT_HOST}')?.textContent.includes('kept paragraph')`,
    );
    await waitFor(cdp, "local image brokered", `${hostCount("read_relative_asset")}>=1`);
    const out = await evaluateJson(
      cdp,
      "hostile print outcome",
      `(() => {
        const html = document.querySelector('${PRINT_HOST}').innerHTML;
        return {
          html,
          pwned: window.__pwned ?? null,
          assetReads: window.__nativeHost.calls.filter(c => c.cmd === "read_relative_asset").map(c => c.args.rel),
        };
      })()`,
    );
    assert(out.pwned === null, "hostile markup executed");
    assert(!/<script|<iframe|onclick|javascript:|style=/i.test(out.html), `unsafe markup survived: ${out.html}`);
    assert(!out.html.includes("evil.test"), "remote resource survived sanitizing");
    assert(out.html.includes("bad link"), "link text dropped");
    assert(
      out.assetReads.length >= 1 && out.assetReads.every((rel) => rel === "assets/a.png"),
      `unexpected local reads: ${JSON.stringify(out.assetReads)}`,
    );
    await afterPrint(cdp);
    return { status: "pass", receipts: { assetReads: out.assetReads.length } };
  } finally {
    await handle.dispose();
  }
}

/** Minimal ZIP whose central directory declares the given (compressed, uncompressed) sizes. */
function declaredSizeZip(entries) {
  const cd = entries.length * 47;
  const buf = Buffer.alloc(cd + 22);
  entries.forEach(([c, u], i) => {
    const p = i * 47;
    buf.writeUInt32LE(0x02014b50, p);
    buf.writeUInt32LE(c, p + 20);
    buf.writeUInt32LE(u, p + 24);
    buf.writeUInt16LE(1, p + 28);
  });
  buf.writeUInt32LE(0x06054b50, cd);
  buf.writeUInt16LE(entries.length, cd + 10);
  buf.writeUInt32LE(cd, cd + 12);
  buf.writeUInt32LE(0, cd + 16);
  return buf;
}

// A DOCX whose central directory declares a zip-bomb expansion is refused with a clear pane error
// (never expanded); an oversize single part is refused the same way.
export async function runDocxBudgetOutcomes(cdp, navigate) {
  const ui = workflowActions(cdp);
  const bomb = "D:\\docs\\bomb.docx";
  const huge = "D:\\docs\\huge-part.docx";
  const url = (buf) =>
    `data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${buf.toString("base64")}`;
  const remove = await boot(
    cdp,
    navigate,
    ui,
    {
      files: {},
      binaries: {
        [bomb]: url(declaredSizeZip([[100_000, 200_000_000]])),
        [huge]: url(declaredSizeZip([[1000, 0x7fffffff]])),
      },
    },
    "empty",
  );
  const paneError = `(document.querySelector('${ACTIVE}')?.textContent ?? '')`;
  try {
    await muteExpectedConsoleErrors(cdp, async () => {
      for (const [path, label] of [[bomb, "ratio bomb"], [huge, "oversize part"]]) {
        await evaluateJson(cdp, "dialog path", `(window.__nativeHost.dialogPath = ${q(path)}, true)`);
        await ui.shortcut("o");
        await activeTab(cdp, path, `${label} tab`);
        await waitFor(
          cdp,
          `${label} pane error`,
          `${paneError}.includes("DOCX error")&&${paneError}.includes("refusing to expand it")`,
        );
        assert(
          !(await evaluateJson(cdp, `${label} editor`, `!!document.querySelector('${ACTIVE} .paged-editor__pages')`)),
          `${label} was expanded into the editor`,
        );
      }
    });
    return { status: "pass", receipts: { refused: 2 } };
  } finally {
    await remove();
  }
}

// Shared classification table (shared/document_format_cases.tsv, also asserted by Rust `format_of`)
// driven through the real open path: unsupported rows are refused with a message and never get a tab,
// every other row opens a tab, and text rows land in the text editor.
export async function runDocumentFormatClassification(cdp, navigate) {
  const ui = workflowActions(cdp);
  const rows = readFileSync(resolve(ROOT, "shared/document_format_cases.tsv"), "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"));
  const anchor = "D:\\docs\\anchor.txt";
  const toPath = (name) => `D:\\docs\\cls\\${name.replace(/\//g, "\\")}`;
  const files = { [anchor]: "anchor" };
  const binaries = {};
  for (const [name, format] of rows) {
    if (format === "unknown") continue;
    if (["image", "pdf", "docx"].includes(format)) binaries[toPath(name)] = "data:application/octet-stream;base64,AAAA";
    else files[toPath(name)] = "x";
  }
  const remove = await boot(cdp, navigate, ui, { files, binaries }, "empty");
  const host = (expression) => evaluateJson(cdp, "host action", `(${expression}, true)`);
  try {
    await waitFor(cdp, "open listener armed", `window.__nativeHost.listening("open-file")`);
    await muteExpectedConsoleErrors(cdp, async () => {
      for (const [name, format] of rows) {
        const path = toPath(name);
        // A plain open first clears any earlier refusal message.
        await host(`window.__nativeHost.emit("open-file", ${q(anchor)})`);
        await waitFor(cdp, "anchor open", `!document.body.innerText.includes("files yet")`);
        await host(`window.__nativeHost.emit("open-file", ${q(path)})`);
        if (format === "unknown") {
          await waitFor(cdp, `${name} refused`, `document.body.innerText.includes("files yet")`);
          assert(
            !(await evaluateJson(cdp, `${name} tab`, `(${tabPaths}).includes(${q(path)})`)),
            `${name} (unknown) got a tab`,
          );
        } else {
          await activeTab(cdp, path, `${name} opens as ${format}`);
          if (format === "txt") {
            await waitFor(cdp, `${name} text editor`, `!!document.querySelector('${ACTIVE} .cm-editor')`);
          }
        }
      }
    });
    return { status: "pass", receipts: { rows: rows.length } };
  } finally {
    await remove();
  }
}
