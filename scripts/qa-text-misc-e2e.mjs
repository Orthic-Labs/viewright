import {
  evaluate,
  evaluateJson,
  key,
  mouseClick,
  waitFor,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Outcome-driven browser coverage that replaces the TXT/source-editor Vitest component cases
// (TxtEditor, CodeMirrorSourceEditor, toolbar, sourceSearch, cmScroll, resource ownership).
const ACTIVE = '[data-vr-pane-state="active"]';
const EDITOR = `${ACTIVE} .cm-editor`;
const SOURCE = `${ACTIVE} .cm-content`;
const SETTINGS_KEY = "vr.settings.v1";
const FIND = '[role="search"][aria-label="Find in document"]';
const FIND_INPUT = '[aria-label="Find text"]';
const MOD = process.platform === "darwin" ? 4 : 2;
const MOD_SHIFT = process.platform === "darwin" ? 12 : 10;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function same(actual, expected, label) {
  assert(
    JSON.stringify(actual) === JSON.stringify(expected),
    `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
  );
}

const EDITOR_TEXT = `(()=>{const el=[...document.querySelectorAll(${JSON.stringify(SOURCE)})].find(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;});return el?[...el.querySelectorAll('.cm-line')].map(e=>e.textContent??'').join(String.fromCharCode(10)):null;})()`;

function toolkit(cdp) {
  const ui = workflowActions(cdp);
  const api = {
    ui,
    editorText: () => evaluateJson(cdp, "editor text", EDITOR_TEXT),
    async editorIs(text, label = "editor text") {
      try {
        await waitFor(cdp, `${label}`, `${EDITOR_TEXT} === ${JSON.stringify(text)}`, 15_000);
      } catch (error) {
        throw new Error(`${error.message}; actual=${JSON.stringify(await api.editorText())}`);
      }
    },
    async ready(doc, navigate) {
      await navigate(doc);
      await waitFor(
        cdp,
        "active source editor",
        `!!document.querySelector(${JSON.stringify(SOURCE)})`,
      );
    },
    async menu(label, item) {
      await ui.click(`button[aria-label="${label}"][aria-haspopup="menu"]`);
      const tag = `(()=>{document.querySelectorAll('[data-qa-menu-item]').forEach(e=>e.removeAttribute('data-qa-menu-item'));const el=[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find(e=>e.textContent.replace(/^[\\u2713\\s]+/,'').trim().startsWith(${JSON.stringify(item)}));if(!el)return false;el.setAttribute('data-qa-menu-item','1');return true;})()`;
      await waitFor(cdp, `${label} > ${item} menu item`, tag);
      await ui.click('[data-qa-menu-item="1"]');
    },
    /** Disable the expected browser-QA "no native print dialog" console error for the print case. */
    async tolerateMissingNativePrint() {
      await evaluate(
        cdp,
        "tolerate missing native print",
        `(()=>{const original=console.error;console.error=(...args)=>{if(args.join(" ").includes("print:failed"))return;original.apply(console,args)};return true;})()`,
      );
    },
    /** Start from a clean app session so earlier journeys' restored tabs cannot leak in. Storage is
     *  cleared before the app boots: clearing after load raced the app's own session restore, which
     *  could write the restored tabs back and leave two tabs (two editor views) for the next load. */
    async reset(doc, navigate) {
      const { identifier } = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
        source: "try{localStorage.clear();sessionStorage.clear();}catch{}",
      });
      try {
        await navigate(doc);
      } finally {
        await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
      }
    },
    shortcut: (letter, modifiers = MOD) => ui.shortcut(letter, modifiers),
    async docStart() {
      if (process.platform === "darwin") await key(cdp, "ArrowUp", "ArrowUp", 38, 4);
      else await key(cdp, "Home", "Home", 36, 2);
    },
    async docEnd() {
      if (process.platform === "darwin") await key(cdp, "ArrowDown", "ArrowDown", 40, 4);
      else await key(cdp, "End", "End", 35, 2);
    },
    async clickRect(rect) {
      await mouseClick(cdp, rect.x, rect.y);
    },
    storeSettings: () =>
      evaluateJson(
        cdp,
        "capture settings",
        `localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})`,
      ),
    restoreSettings: (value) =>
      evaluate(
        cdp,
        "restore settings",
        value === null
          ? `localStorage.removeItem(${JSON.stringify(SETTINGS_KEY)})`
          : `localStorage.setItem(${JSON.stringify(SETTINGS_KEY)},${JSON.stringify(value)})`,
      ),
  };
  return api;
}

export { EDITOR, FIND, FIND_INPUT, MOD, MOD_SHIFT, SOURCE, ACTIVE, assert, same, toolkit };

export async function runTextSourceSurface(cdp, navigate) {
  const t = toolkit(cdp);
  await t.reset("txt", navigate);
  const originalSettings = await t.storeSettings().catch(() => null);
  const receipts = {};
  try {
    // TXT surface: platform spellcheck on by default, clickable line-select margin with no gutter
    // strip, reading font for plain text, no focused inset ring.
    await t.ready("txt", navigate);
    receipts.txt = await evaluateJson(
      cdp,
      "txt surface",
      `(()=>{
        const ed=document.querySelector(${JSON.stringify(EDITOR)});
        const content=ed.querySelector('.cm-content');
        const gutters=ed.querySelector('.cm-gutters');
        const probe=document.createElement('span');probe.style.fontFamily='var(--doc-font)';document.body.appendChild(probe);
        const docFont=getComputedStyle(probe).fontFamily;probe.remove();
        return {
          spellcheck:content.getAttribute('spellcheck'),
          editable:content.getAttribute('contenteditable'),
          label:content.getAttribute('aria-label'),
          lineNumbers:!!ed.querySelector('.cm-lineNumbers'),
          lineSelect:!!ed.querySelector('.cm-lineSelectGutter'),
          gutterBackground:getComputedStyle(gutters).backgroundColor,
          gutterBorder:getComputedStyle(gutters).borderRightWidth,
          scrollerFont:getComputedStyle(ed.querySelector('.cm-scroller')).fontFamily,
          docFont,
        };
      })()`,
    );
    assert(receipts.txt.spellcheck === "true", "TXT spellcheck defaults on");
    assert(receipts.txt.editable === "true", "TXT surface is editable");
    assert(receipts.txt.label === "Source editor", "TXT surface is labelled Source editor");
    assert(!receipts.txt.lineNumbers, "TXT shows no numbered gutter");
    assert(receipts.txt.lineSelect, "TXT keeps a clickable line-select margin");
    assert(
      receipts.txt.gutterBackground === "rgba(0, 0, 0, 0)" && receipts.txt.gutterBorder === "0px",
      `TXT margin is transparent without a divider: ${JSON.stringify(receipts.txt)}`,
    );
    assert(
      receipts.txt.scrollerFont === receipts.txt.docFont,
      "plain TXT uses the reading font variable",
    );

    // Focusing the editor never paints a heavy inset ring around the text surface.
    await t.ui.click(SOURCE);
    await waitFor(cdp, "TXT editor focused", `!!document.querySelector('${EDITOR}.cm-focused')`);
    receipts.focusRing = await evaluateJson(
      cdp,
      "focus ring",
      `(()=>{const ed=document.querySelector(${JSON.stringify(EDITOR)});return {editor:getComputedStyle(ed).boxShadow,content:getComputedStyle(ed.querySelector('.cm-content')).boxShadow,scroller:getComputedStyle(ed.querySelector('.cm-scroller')).boxShadow};})()`,
    );
    for (const [where, shadow] of Object.entries(receipts.focusRing))
      assert(!shadow.includes("inset"), `focused TXT ${where} draws no inset border: ${shadow}`);

    // Persisted spellcheck preference: View > Spell check turns the platform spellchecker off and
    // the choice survives a reload.
    await t.menu("View", "Spell check");
    await waitFor(
      cdp,
      "spellcheck off on surface",
      `document.querySelector('${SOURCE}')?.getAttribute('spellcheck')==='false'`,
    );
    await waitFor(
      cdp,
      "spellcheck off persisted",
      `JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}").spellcheck===false`,
    );
    await t.ready("txt", navigate);
    await waitFor(
      cdp,
      "spellcheck off after reload",
      `document.querySelector('${SOURCE}')?.getAttribute('spellcheck')==='false'`,
    );
    receipts.spellcheck = { default: "true", afterToggleAndReload: "false" };
    await t.menu("View", "Spell check");
    await waitFor(
      cdp,
      "spellcheck back on",
      `document.querySelector('${SOURCE}')?.getAttribute('spellcheck')==='true'`,
    );

    // Markdown source keeps monospace, a subtle themed gutter (not a hard-coded dark skin), wraps
    // long lines without a horizontal rail, and uses the reversed pointer on numbered gutters.
    await navigate("md");
    await waitFor(
      cdp,
      "raw source switch",
      `!!document.querySelector('button[aria-label="Show raw Markdown source"]')`,
    );
    await t.ui.click('button[aria-label="Show raw Markdown source"]');
    await waitFor(
      cdp,
      "markdown source editor",
      `!!document.querySelector(${JSON.stringify(EDITOR)})`,
    );
    await waitFor(
      cdp,
      "markdown line numbers",
      `!!document.querySelector('${EDITOR} .cm-lineNumbers .cm-gutterElement')`,
    );
    receipts.markdown = await evaluateJson(
      cdp,
      "markdown source surface",
      `(()=>{
        const ed=document.querySelector(${JSON.stringify(EDITOR)});
        const scroller=ed.querySelector('.cm-scroller');
        const content=ed.querySelector('.cm-content');
        const mono=document.createElement('span');mono.style.fontFamily='var(--font-mono)';document.body.appendChild(mono);
        const monoFont=getComputedStyle(mono).fontFamily;mono.remove();
        const number=[...ed.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].find(e=>e.textContent.trim()==='3');
        const panel=document.createElement('span');panel.style.backgroundColor='color-mix(in srgb, var(--panel) 72%, var(--ink) 28%)';document.body.appendChild(panel);
        const gutterExpected=getComputedStyle(panel).backgroundColor;panel.remove();
        return {
          scrollerFont:getComputedStyle(scroller).fontFamily,monoFont,
          wrapped:content.classList.contains('cm-lineWrapping'),
          overflowX:getComputedStyle(scroller).overflowX,
          horizontalRail:scroller.scrollWidth>scroller.clientWidth+1,
          gutter:!!ed.querySelector('.cm-gutters'),
          gutterBackground:getComputedStyle(ed.querySelector('.cm-gutters')).backgroundColor,gutterExpected,
          editorBackground:getComputedStyle(ed).backgroundColor,
          cursor:number?getComputedStyle(number).cursor:null,
          editable:content.getAttribute('contenteditable'),
        };
      })()`,
    );
    const md = receipts.markdown;
    assert(md.scrollerFont === md.monoFont, "Markdown source keeps the monospace font");
    assert(
      md.wrapped && md.overflowX === "hidden" && !md.horizontalRail,
      "Markdown source soft-wraps",
    );
    assert(
      md.gutter && md.gutterBackground === md.gutterExpected,
      "Markdown source gutter uses the app theme surface",
    );
    assert(
      md.editorBackground !== "rgb(30, 30, 30)",
      "Markdown source has no hard-coded dark editor skin",
    );
    assert(
      md.cursor?.includes("data:image/svg+xml") && md.cursor.includes("matrix(-1 0 0 1 24 0)"),
      `numbered gutters use the reversed cursor: ${md.cursor}`,
    );
    assert(md.editable === "true", "Markdown source is editable");
    return { journey: "text-source-surface", receipts };
  } finally {
    await t.restoreSettings(originalSettings).catch(() => {});
  }
}

const TAB = "[data-vr-tab-path]";
const SELECTED_TAB = '[data-vr-tab-path][aria-selected="true"]';

async function insertText(cdp, text) {
  await cdp.send("Input.insertText", { text });
}

export async function runTextPrintAndHistory(cdp, navigate) {
  const t = toolkit(cdp);
  await t.reset("txt", navigate);
  const receipts = {};
  await t.ready("txt", navigate);

  // Print captures the complete TXT state in a document-only host (escaped, not interpreted).
  await t.ui.replace(SOURCE, "alpha\n<beta>");
  await t.editorIs("alpha\n<beta>");
  await t.tolerateMissingNativePrint();
  await t.ui.shortcut("p");
  await waitFor(
    cdp,
    "plain-text print host",
    `!!document.querySelector('[data-vr-print-host] [data-vr-print-document="plain-text"] pre')`,
  );
  receipts.print = await evaluateJson(
    cdp,
    "print host content",
    `(()=>{const host=document.querySelector('[data-vr-print-host]');const pre=host.querySelector('[data-vr-print-document="plain-text"] pre');return {text:pre.textContent,markup:pre.innerHTML,appHidden:document.body.hasAttribute('data-vr-print-active'),extraElements:pre.querySelectorAll('*').length};})()`,
  );
  same(receipts.print.text, "alpha\n<beta>", "print snapshot text");
  assert(receipts.print.extraElements === 0, "printed TXT contains text only, no parsed markup");
  assert(receipts.print.appHidden, "print mode isolates the document from app chrome");

  // Shared Edit > Undo / Redo act only on the active tab's editor.
  await t.ready("txt", navigate);
  const originalText = await t.editorText();
  const tabA = await evaluateJson(
    cdp,
    "tab A",
    `document.querySelector(${JSON.stringify(SELECTED_TAB)}).dataset.vrTabPath`,
  );
  await t.ui.click(SOURCE);
  await t.docStart();
  await insertText(cdp, "active ");
  await t.editorIs(`active ${originalText}`);
  await t.ui.shortcut("n");
  await waitFor(
    cdp,
    "second text tab",
    `document.querySelectorAll(${JSON.stringify(TAB)}).length===2&&document.querySelector(${JSON.stringify(SELECTED_TAB)}).dataset.vrTabPath!==${JSON.stringify(tabA)}&&!!document.querySelector(${JSON.stringify(SOURCE)})`,
  );
  const tabB = await evaluateJson(
    cdp,
    "tab B",
    `document.querySelector(${JSON.stringify(SELECTED_TAB)}).dataset.vrTabPath`,
  );
  await t.ui.click(SOURCE);
  await insertText(cdp, "hidden");
  await t.editorIs("hidden");

  await t.menu("Edit", "Undo");
  await t.editorIs("", "second tab undone");
  await selectTab(cdp, t, tabA);
  await t.editorIs(`active ${originalText}`, "first tab untouched by second-tab undo");

  await t.menu("Edit", "Undo");
  await t.editorIs(originalText, "first tab undone");
  await selectTab(cdp, t, tabB);
  await t.editorIs("", "second tab untouched by first-tab undo");
  await selectTab(cdp, t, tabA);
  await t.menu("Edit", "Redo");
  await t.editorIs(`active ${originalText}`, "first tab redone");
  await selectTab(cdp, t, tabB);
  await t.editorIs("", "second tab untouched by first-tab redo");
  receipts.history = {
    first: ["active", "undone", "redone"],
    second: "untouched while other tab changed",
  };
  return { journey: "text-print-and-history", receipts };
}

async function selectTab(cdp, t, path) {
  await evaluate(
    cdp,
    "tag tab",
    `[...document.querySelectorAll(${JSON.stringify(TAB)})].forEach(el=>{if(el.dataset.vrTabPath===${JSON.stringify(path)})el.setAttribute('data-qa-pick','1');else el.removeAttribute('data-qa-pick')})`,
  );
  await t.ui.click('[data-qa-pick="1"]');
  await waitFor(
    cdp,
    "tab selected",
    `document.querySelector(${JSON.stringify(SELECTED_TAB)})?.dataset.vrTabPath===${JSON.stringify(path)}&&!!document.querySelector(${JSON.stringify(SOURCE)})`,
  );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ROUTER_STATES = `Object.fromEntries([...document.querySelectorAll('[data-vr-document-path]')].map(el=>[el.dataset.vrDocumentPath,el.dataset.vrRouterState]))`;
const CENSUS = "window.__viewrightResourceCensus()";

export async function runTextEditorLifecycle(cdp, navigate) {
  const t = toolkit(cdp);
  await t.reset("txt", navigate);
  const receipts = {};
  await t.ready("txt", navigate);
  // The CodeMirror view is attributed to its document format and released with the tab.
  const census = await evaluateJson(cdp, "census", CENSUS);
  assert(
    census.byKind["codemirror-view"] === 1,
    `one CodeMirror view for one TXT tab: ${JSON.stringify(census)}`,
  );
  assert(
    census.byFormat.txt?.live === 1,
    `TXT view is attributed to the txt format: ${JSON.stringify(census.byFormat)}`,
  );
  receipts.census = { txt: census.byFormat.txt, codemirror: census.byKind["codemirror-view"] };
  await t.ui.shortcut("w");
  await waitFor(
    cdp,
    "closed tab releases its CodeMirror view",
    `!document.querySelector(${JSON.stringify(TAB)})&&!(${CENSUS}.byKind['codemirror-view']>0)`,
  );
  receipts.released = true;
  await t.ready("txt", navigate);

  // Typing, opening Find, and toggling preferences re-render the editor with new callbacks; the
  // same editor instance (and its undo history) survives all of them.
  await evaluate(
    cdp,
    "mark editor instance",
    `document.querySelector(${JSON.stringify(EDITOR)}).__qaInstance='original'`,
  );
  await t.ui.click(SOURCE);
  await t.docStart();
  await insertText(cdp, "one ");
  await t.ui.shortcut("f");
  await waitFor(cdp, "find bar", `!!document.querySelector(${JSON.stringify(FIND)})`);
  await t.ui.replace(FIND_INPUT, "one");
  await waitFor(
    cdp,
    "find match painted",
    `document.querySelectorAll('${ACTIVE} .cm-vr-searchMatch').length===1`,
  );
  await t.menu("View", "Word wrap");
  await t.menu("View", "Word wrap");
  await t.ui.click('button[title="Close find"]');
  await waitFor(cdp, "find bar closed", `!document.querySelector(${JSON.stringify(FIND)})`);
  const survived = await evaluateJson(
    cdp,
    "editor instance",
    `document.querySelector(${JSON.stringify(EDITOR)}).__qaInstance||null`,
  );
  same(survived, "original", "editor instance survives prop changes");
  await t.ui.click(SOURCE);
  await t.shortcut("z");
  assert(!(await t.editorText()).startsWith("one "), "undo history survived the re-renders");
  receipts.survivedRerenders = true;

  return { journey: "text-editor-lifecycle", receipts };
}

// Product-defect probe (see ledger NEEDS_ORCHESTRATOR). The original unit case required a TXT
// pane's selection and scroll offset to survive tab switches and a cold remount. In the real
// browser a backgrounded TXT pane is laid out at full content height, clamping its scrollTop, and a
// cold remount lands on a different line than the one selected. This probe asserts the user-visible
// contract and is expected to fail until that product behavior is fixed.
// New tab with focus outside CodeMirror: on macOS Ctrl+N inside the editor is also its cursor-down
// binding, which would move the caret this journey asserts. Users press Cmd+N there.
async function newTabFromOutsideEditor(cdp, t) {
  await evaluate(cdp, "leave editor before new tab", "document.activeElement?.blur()");
  await t.ui.shortcut("n");
}

export async function runTextViewStateRestore(cdp, navigate) {
  const t = toolkit(cdp);
  await t.ready("txt", navigate);
  const pathA = await evaluateJson(
    cdp,
    "tab path",
    `document.querySelector(${JSON.stringify(SELECTED_TAB)}).dataset.vrTabPath`,
  );
  const scroller = `document.querySelector(${JSON.stringify(`${EDITOR} .cm-scroller`)})`;
  await t.ui.replace(SOURCE, Array.from({ length: 120 }, (_, index) => `line ${index}`).join("\n"));
  await waitFor(cdp, "long text typed", `(${EDITOR_TEXT}||'').endsWith('line 119')`);
  await t.ui.click(SOURCE);
  await t.docStart();
  for (let index = 0; index < 3; index += 1) await key(cdp, "ArrowDown", "ArrowDown", 40);
  const at = await evaluateJson(
    cdp,
    "wheel point",
    `(()=>{const r=${scroller}.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`,
  );
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseWheel",
    x: at.x,
    y: at.y,
    deltaX: 0,
    deltaY: 400,
  });
  await sleep(600);
  const before = await evaluateJson(cdp, "scroll before", scroller + ".scrollTop");
  assert(before > 100, "fixture scrolled");
  const startTabs = await evaluateJson(
    cdp,
    "starting tab count",
    `document.querySelectorAll(${JSON.stringify(TAB)}).length`,
  );
  await newTabFromOutsideEditor(cdp, t);
  await waitFor(
    cdp,
    "second tab",
    `document.querySelectorAll(${JSON.stringify(TAB)}).length===${startTabs + 1}&&!!document.querySelector(${JSON.stringify(SOURCE)})`,
  );
  await selectTab(cdp, t, pathA);
  await sleep(800);
  const after = await evaluateJson(cdp, "scroll after", scroller + ".scrollTop");
  assert(
    Math.abs(after - before) <= 2,
    `scroll offset survives tab switch: before=${before} after=${after}`,
  );
  for (let index = 0; index < 9; index += 1) {
    await newTabFromOutsideEditor(cdp, t);
    await waitFor(
      cdp,
      `tab ${index + 3}`,
      `document.querySelectorAll(${JSON.stringify(TAB)}).length===${startTabs + index + 2}&&!!document.querySelector(${JSON.stringify(SOURCE)})`,
    );
  }
  await waitFor(
    cdp,
    "first pane evicted",
    `(${ROUTER_STATES})[${JSON.stringify(pathA)}]!=='live'`,
    20_000,
  );
  await selectTab(cdp, t, pathA);
  await sleep(1000);
  const line = await evaluateJson(
    cdp,
    "active line",
    "document.querySelector('.cm-activeLine')?.textContent",
  );
  same(line, "line 3", "cold remount restores the caret line");
  return { before, after, line };
}

const MARKS = `${ACTIVE} .cm-vr-searchMatch`;
const ACTIVE_MARK = `${ACTIVE} .cm-vr-searchMatchActive`;
const FOCUS_IN_EDITOR = `!!document.activeElement?.closest('.cm-editor')`;
const FOCUS_IN_FIND = `document.activeElement===document.querySelector(${JSON.stringify(FIND_INPUT)})`;

function searchKit(cdp, t) {
  return {
    async status(expected) {
      try {
        await waitFor(
          cdp,
          `find status ${expected}`,
          `document.querySelector(${JSON.stringify(`${FIND} [role="status"]`)})?.textContent===${JSON.stringify(expected)}`,
          15_000,
        );
      } catch (error) {
        const live = await evaluateJson(
          cdp,
          "find status",
          `document.querySelector(${JSON.stringify(`${FIND} [role="status"]`)})?.textContent??null`,
        );
        throw new Error(`${error.message}; status=${live}`);
      }
    },
    marks: (count) =>
      waitFor(
        cdp,
        `search marks ${count}`,
        `document.querySelectorAll(${JSON.stringify(MARKS)}).length===${count}`,
        15_000,
      ),
    async openFind() {
      if (
        !(await evaluateJson(cdp, "find open", `!!document.querySelector(${JSON.stringify(FIND)})`))
      ) {
        await t.ui.shortcut("f");
        await waitFor(cdp, "Find bar open", `!!document.querySelector(${JSON.stringify(FIND)})`);
      }
    },
    async openReplace() {
      if (
        !(await evaluateJson(
          cdp,
          "replace open",
          `!!document.querySelector('[aria-label="Replace with"]')`,
        ))
      )
        await t.ui.click('button[title="Show replace field"]');
      await waitFor(
        cdp,
        "Replace field",
        `!!document.querySelector('[aria-label="Replace with"]')`,
      );
    },
  };
}

export async function runTextFindInSource(cdp, navigate) {
  const t = toolkit(cdp);
  await t.reset("txt", navigate);
  const s = searchKit(cdp, t);
  const receipts = {};
  await t.ready("txt", navigate);
  const fixture = `${Array.from({ length: 8 }, (_, index) => `filler ${index}`).join("\n")}\nalpha beta alpha gamma`;
  await t.ui.replace(SOURCE, fixture);
  await t.editorIs(fixture);

  // Find-as-you-type paints and selects matches while focus stays in the Find field.
  await s.openFind();
  await t.ui.replace(FIND_INPUT, "alpha");
  await s.status("Match 1 of 2");
  await s.marks(2);
  receipts.marks = await evaluateJson(
    cdp,
    "mark state",
    `[...document.querySelectorAll(${JSON.stringify(MARKS)})].map(e=>({text:e.textContent,active:e.classList.contains('cm-vr-searchMatchActive')}))`,
  );
  same(
    receipts.marks,
    [
      { text: "alpha", active: true },
      { text: "alpha", active: false },
    ],
    "painted matches",
  );
  assert(
    await evaluateJson(cdp, "focus in find", FOCUS_IN_FIND),
    "typing a query keeps focus in the Find field",
  );
  assert(
    !(await evaluateJson(cdp, "focus in editor", FOCUS_IN_EDITOR)),
    "find did not focus the editor",
  );
  await key(cdp, "Enter", "Enter", 13);
  await s.status("Match 2 of 2");
  await waitFor(
    cdp,
    "second match active",
    `(()=>{const m=[...document.querySelectorAll(${JSON.stringify(MARKS)})];return m.length===2&&!m[0].classList.contains('cm-vr-searchMatchActive')&&m[1].classList.contains('cm-vr-searchMatchActive');})()`,
  );
  assert(
    await evaluateJson(cdp, "focus in find after next", FOCUS_IN_FIND),
    "next match keeps focus in the Find field",
  );
  await key(cdp, "Enter", "Enter", 13, 8);
  await s.status("Match 1 of 2");

  // Clicking the active highlight focuses the editor without collapsing the selected match.
  const rect = await evaluateJson(
    cdp,
    "active highlight rect",
    `(()=>{const r=document.querySelector(${JSON.stringify(ACTIVE_MARK)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`,
  );
  await t.clickRect(rect);
  await waitFor(cdp, "editor focused by highlight click", FOCUS_IN_EDITOR);
  await waitFor(cdp, "match still selected", `window.getSelection().toString()==='alpha'`);
  receipts.highlightClick = { focus: "editor", selection: "alpha" };

  // Emptying the query removes every highlight.
  await t.ui.replace(FIND_INPUT, "");
  await s.marks(0);
  receipts.cleared = true;

  // Edits that shift the document are rechecked before replacing.
  await s.openReplace();
  await t.ui.replace(SOURCE, "prefix alpha suffix");
  await t.editorIs("prefix alpha suffix");
  await t.ui.replace(FIND_INPUT, "alpha");
  await s.status("Match 1 of 1");
  await t.ui.click(SOURCE);
  await t.docStart();
  await insertText(cdp, "new ");
  await t.editorIs("new prefix alpha suffix");
  await t.ui.replace('[aria-label="Replace with"]', "beta");
  await t.ui.click('button[title="Replace current match"]');
  await t.editorIs("new prefix beta suffix", "replacement hits the shifted live match");
  receipts.shifted = "new prefix beta suffix";

  // Edits that shorten the document past a remembered match must not corrupt text on Replace.
  const long = `${"x".repeat(1124)}${"q".repeat(113)}`;
  await t.ui.replace(SOURCE, long);
  await t.editorIs(long);
  await t.ui.replace(FIND_INPUT, "q".repeat(113));
  await s.status("Match 1 of 1");
  await t.ui.click(SOURCE);
  await t.docEnd();
  for (let index = 0; index < 3; index += 1) await key(cdp, "Backspace", "Backspace", 8);
  await t.editorIs(long.slice(0, 1234), "document shortened under a remembered match");
  await t.ui.replace('[aria-label="Replace with"]', "replacement");
  await t.ui.click('button[title="Replace current match"]');
  await s.status("No matches");
  await t.editorIs(long.slice(0, 1234), "stale replacement leaves the text unchanged");
  receipts.shortened = "unchanged";

  // Navigation after every match was edited away reports no matches instead of a stale hit.
  await t.ui.replace(SOURCE, "prefix alpha");
  await t.editorIs("prefix alpha");
  await t.ui.replace(FIND_INPUT, "alpha");
  await s.status("Match 1 of 1");
  await t.ui.replace(SOURCE, "short");
  await t.editorIs("short");
  await t.ui.click('button[aria-label="Next match"]');
  await s.status("No matches");
  await t.editorIs("short");
  receipts.removed = "No matches";
  return { journey: "text-find-in-source", receipts };
}

export async function runTextFindScrollsToFarMatches(cdp, navigate) {
  const t = toolkit(cdp);
  await t.reset("txt", navigate);
  const s = searchKit(cdp, t);
  await t.ready("txt", navigate);
  // Mixed short and very long (wrapped) lines make offscreen heights estimated, not measured.
  const filler = (index) =>
    index % 7 === 0 ? `wrapped ${index} ${"lorem ipsum ".repeat(60)}` : `plain ${index}`;
  const lines = Array.from({ length: 400 }, (_, index) =>
    index === 12
      ? "MARK first"
      : index === 205
        ? "MARK middle"
        : index === 390
          ? "MARK last"
          : filler(index),
  );
  await t.ui.replace(SOURCE, lines.join("\n"));
  await waitFor(cdp, "fixture typed", `(${EDITOR_TEXT}||'').includes('MARK last')`);
  await s.openFind();
  await t.ui.replace(FIND_INPUT, "MARK");
  await s.status("Match 1 of 3");

  const activeVisible = (label) =>
    waitFor(
      cdp,
      `${label} visible in the editor viewport`,
      `(()=>{const mark=document.querySelector(${JSON.stringify(ACTIVE_MARK)});const view=document.querySelector(${JSON.stringify(`${EDITOR} .cm-scroller`)});if(!mark||!view)return false;const m=mark.getBoundingClientRect();const v=view.getBoundingClientRect();return m.top>=v.top&&m.bottom<=v.bottom;})()`,
      15_000,
    );
  const activeText = () =>
    evaluateJson(
      cdp,
      "active mark",
      `document.querySelector(${JSON.stringify(ACTIVE_MARK)})?.closest('.cm-line')?.textContent.slice(0,16)??null`,
    );

  await activeVisible("first match");
  await key(cdp, "Enter", "Enter", 13);
  await s.status("Match 2 of 3");
  await activeVisible("middle match");
  same(await activeText(), "MARK middle", "middle match line");

  // A newer selection supersedes a pending correction from an older jump.
  await key(cdp, "Enter", "Enter", 13);
  await key(cdp, "Enter", "Enter", 13);
  await s.status("Match 1 of 3");
  await sleep(600);
  await activeVisible("wrapped-around first match");
  same(await activeText(), "MARK first", "settled on the newest match");
  await key(cdp, "Enter", "Enter", 13, 8);
  await s.status("Match 3 of 3");
  await activeVisible("last match");
  same(await activeText(), "MARK last", "last match line");
  return { journey: "text-find-scrolls-to-far-matches", matches: 3 };
}

const HTML_TOGGLE = 'button[aria-label="Toggle source"]';
const COMPACT_HTML = "<main><section><h1>Hi</h1></section></main>";
const FORMATTED_HTML = "<main>\n  <section>\n    <h1>Hi</h1>\n  </section>\n</main>\n";

export async function runHtmlSourceTools(cdp, navigate) {
  const t = toolkit(cdp);
  await t.reset("txt", navigate);
  const receipts = {};
  await navigate("html");
  await waitFor(
    cdp,
    "HTML source toggle",
    `!!document.querySelector(${JSON.stringify(HTML_TOGGLE)})`,
  );
  const before = await evaluateJson(cdp, "census before source", CENSUS);
  assert(!(before.byKind["codemirror-view"] > 0), "closed HTML source holds no CodeMirror view");
  await t.ui.click(HTML_TOGGLE);
  await waitFor(
    cdp,
    "HTML source drawer",
    `!!document.querySelector(${JSON.stringify(SOURCE)})&&!!document.querySelector('button[aria-label="Format source"]')`,
  );
  const open = await evaluateJson(cdp, "census with source", CENSUS);
  assert(
    open.byKind["codemirror-view"] === 1,
    `HTML source owns one CodeMirror view: ${JSON.stringify(open.byKind)}`,
  );
  assert(
    open.byFormat.html.live === (before.byFormat.html?.live ?? 0) + 1,
    `the HTML source view is attributed to the html format: ${JSON.stringify(open.byFormat)}`,
  );
  receipts.census = { before: before.byFormat.html?.live ?? 0, open: open.byFormat.html.live };

  // Source-specific controls exist for HTML, and fold-all toggles to unfold-all.
  for (const label of ["Format source", "Fold all", "Go to line", "Show invisible characters"])
    assert(
      await evaluateJson(
        cdp,
        `${label} control`,
        `!!document.querySelector('button[aria-label="${label}"]')`,
      ),
      `HTML source exposes ${label}`,
    );
  await t.ui.click('button[aria-label="Fold all"]');
  await waitFor(cdp, "Unfold all", `!!document.querySelector('button[aria-label="Unfold all"]')`);
  await t.ui.click('button[aria-label="Unfold all"]');
  await waitFor(cdp, "Fold all again", `!!document.querySelector('button[aria-label="Fold all"]')`);

  // Format source turns compact HTML into an indented document.
  await t.ui.replace(SOURCE, COMPACT_HTML);
  await t.editorIs(COMPACT_HTML);
  await t.ui.click('button[aria-label="Format source"]');
  await t.editorIs(FORMATTED_HTML, "formatted HTML source");
  receipts.format = FORMATTED_HTML;

  // Structure problems surface as editor diagnostics with a readable message and a warning.
  await t.ui.replace(SOURCE, "<main><section></main>");
  await t.editorIs("<main><section></main>");
  await waitFor(
    cdp,
    "diagnostic marks",
    `document.querySelectorAll(${JSON.stringify(`${ACTIVE} .cm-lintRange`)}).length>0`,
    15_000,
  );
  const marks = await evaluateJson(
    cdp,
    "diagnostic severities",
    `[...document.querySelectorAll(${JSON.stringify(`${ACTIVE} .cm-lintRange`)})].map(e=>[...e.classList].find(c=>c.startsWith('cm-lintRange-'))).filter(Boolean)`,
  );
  assert(
    marks.includes("cm-lintRange-warning"),
    `a warning diagnostic is shown: ${JSON.stringify(marks)}`,
  );
  const count = await evaluateJson(
    cdp,
    "diagnostic range count",
    `document.querySelectorAll(${JSON.stringify(`${ACTIVE} .cm-lintRange`)}).length`,
  );
  const messages = [];
  for (let index = 0; index < count; index += 1) {
    const at = await evaluateJson(
      cdp,
      "diagnostic rect",
      `(()=>{const r=document.querySelectorAll(${JSON.stringify(`${ACTIVE} .cm-lintRange`)})[${index}].getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`,
    );
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 });
    await sleep(200);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x - 2, y: at.y });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
    await waitFor(
      cdp,
      "diagnostic tooltip",
      `!!document.querySelector('.cm-tooltip-lint .cm-diagnostic')`,
      10_000,
    );
    messages.push(
      ...(await evaluateJson(
        cdp,
        "diagnostic messages",
        `[...document.querySelectorAll('.cm-tooltip-lint .cm-diagnostic')].map(e=>e.textContent.replace('ViewRight',''))`,
      )),
    );
  }
  assert(
    messages.some((message) => message.includes("Closing </main> does not match <section>.")),
    `useful structure diagnostic: ${JSON.stringify(messages)}`,
  );
  receipts.diagnostics = messages;

  // Closing the source drawer releases the CodeMirror view.
  await t.ui.click(HTML_TOGGLE);
  await waitFor(
    cdp,
    "source drawer closed",
    `!document.querySelector(${JSON.stringify(SOURCE)})&&!(${CENSUS}.byKind['codemirror-view']>0)`,
  );
  receipts.released = true;

  // Plain TXT has no source-specific controls.
  await navigate("txt");
  await waitFor(cdp, "TXT editor", `!!document.querySelector(${JSON.stringify(SOURCE)})`);
  assert(
    !(await evaluateJson(
      cdp,
      "TXT source controls",
      `!!document.querySelector('button[aria-label="Format source"],button[aria-label="Fold all"],button[aria-label="Go to line"]')`,
    )),
    "plain TXT shows no source tools",
  );
  receipts.txtHasNoSourceTools = true;
  return { journey: "html-source-tools", receipts };
}

const RAW_MD = 'button[aria-label="Show raw Markdown source"]';
const PNG_BYTES = [
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0,
  0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63, 0, 5, 254, 2,
  254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
];

async function openMarkdownSource(cdp, t, navigate) {
  await navigate("md");
  await waitFor(cdp, "raw source switch", `!!document.querySelector(${JSON.stringify(RAW_MD)})`);
  await t.ui.click(RAW_MD);
  await waitFor(
    cdp,
    "markdown source",
    `!!document.querySelector(${JSON.stringify(SOURCE)})&&!!document.querySelector('button[aria-label^="Bold"]')`,
  );
}

async function selectAllInEditor(t) {
  await t.ui.click(SOURCE);
  await t.shortcut("a");
}

async function linkDialog(cdp, t, button, { text, url }) {
  await t.ui.click(button);
  await waitFor(cdp, "link dialog", `!!document.querySelector('#vr-link-url')`);
  if (text) await t.ui.replace("#vr-link-text", text);
  await t.ui.replace("#vr-link-url", url);
  await t.ui.button("Insert", '[role="dialog"]');
  await waitFor(cdp, "link dialog closed", `!document.querySelector('#vr-link-url')`);
}

export async function runMarkdownSourceInsertion(cdp, navigate) {
  const t = toolkit(cdp);
  await t.reset("txt", navigate);
  const receipts = {};
  await openMarkdownSource(cdp, t, navigate);

  // Link dialog: display text + address become one valid Markdown link.
  await t.ui.replace(SOURCE, "");
  await linkDialog(cdp, t, 'button[aria-label^="Link ("]', {
    text: "Example",
    url: "https://example.com",
  });
  await t.editorIs("[Example](https://example.com)");
  assert(!(await t.editorText()).includes(")("), "link token is not the malformed )( form");

  // Image dialog produces a Markdown image token.
  await t.ui.replace(SOURCE, "");
  await linkDialog(cdp, t, 'button[aria-label="Image"]', { text: "logo", url: "/img/logo.png" });
  await t.editorIs("![logo](/img/logo.png)");

  // Empty display text falls back to the address (the dialog never emits an empty label).
  await t.ui.replace(SOURCE, "");
  await linkDialog(cdp, t, 'button[aria-label^="Link ("]', { text: "", url: "https://x.com" });
  await t.editorIs("[https://x.com](https://x.com)");
  await t.ui.replace(SOURCE, "");
  await linkDialog(cdp, t, 'button[aria-label="Image"]', { text: "", url: "https://x.com/i.png" });
  await t.editorIs("![https://x.com/i.png](https://x.com/i.png)");
  receipts.links = [
    "[Example](https://example.com)",
    "![logo](/img/logo.png)",
    "[https://x.com](https://x.com)",
  ];

  // Bold keeps leading/trailing whitespace outside the markers; bold and italic wrap a selection.
  await t.ui.replace(SOURCE, "a  foo  b");
  await t.editorIs("a  foo  b");
  await t.docStart();
  await key(cdp, "ArrowRight", "ArrowRight", 39);
  for (let index = 0; index < 7; index += 1) await key(cdp, "ArrowRight", "ArrowRight", 39, 8);
  await t.ui.click('button[aria-label^="Bold"]');
  await t.editorIs("a  **foo**  b", "whitespace stays outside the markers");
  await t.ui.replace(SOURCE, "x");
  await selectAllInEditor(t);
  await t.ui.click('button[aria-label^="Bold"]');
  await t.editorIs("**x**");
  await t.ui.replace(SOURCE, "x");
  await selectAllInEditor(t);
  await t.ui.click('button[aria-label^="Italic"]');
  await t.editorIs("*x*");
  receipts.wrap = ["a  **foo**  b", "**x**", "*x*"];

  // Pasting an image embeds a self-contained data URI image token.
  await t.ui.replace(SOURCE, "");
  const pasted = await pasteImage(cdp);
  await waitFor(
    cdp,
    "pasted image token",
    `(${EDITOR_TEXT}||'').startsWith('![](data:image/png;base64,')`,
  );
  const token = await t.editorText();
  same(token, `![](${pasted})`, "Markdown paste token");
  assert(
    token.includes("base64,") && !/https?:|\.png|\.\//.test(token),
    "pasted image is self-contained",
  );
  receipts.paste = { markdown: token.slice(0, 40) };
  return { journey: "markdown-source-insertion", receipts };
}

async function pasteImage(cdp) {
  return evaluate(
    cdp,
    "paste image",
    `(async()=>{
      const file=new File([new Uint8Array(${JSON.stringify(PNG_BYTES)})],'pixel.png',{type:'image/png'});
      const dataUrl=await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(file);});
      const transfer=new DataTransfer();transfer.items.add(file);
      const target=document.querySelector(${JSON.stringify(SOURCE)});
      target.focus();
      target.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
      return dataUrl;
    })()`,
  );
}

export async function runHtmlSourceImagePaste(cdp, navigate) {
  const t = toolkit(cdp);
  await t.reset("txt", navigate);
  await navigate("html");
  await waitFor(
    cdp,
    "HTML source toggle",
    `!!document.querySelector(${JSON.stringify(HTML_TOGGLE)})`,
  );
  await t.ui.click(HTML_TOGGLE);
  await waitFor(cdp, "HTML source drawer", `!!document.querySelector(${JSON.stringify(SOURCE)})`);
  await t.ui.replace(SOURCE, "");
  const pasted = await pasteImage(cdp);
  await waitFor(
    cdp,
    "pasted HTML image",
    `(${EDITOR_TEXT}||'').startsWith('<img src="data:image/png;base64,')`,
  );
  const token = await t.editorText();
  same(token, `<img src="${pasted}" alt="" />`, "HTML paste token");
  return { journey: "html-source-image-paste", token: token.slice(0, 40) };
}

export async function runWrappedLineGutterSelection(cdp, navigate) {
  const t = toolkit(cdp);
  await t.reset("txt", navigate);
  await t.ready("txt", navigate);
  const words = Array.from({ length: 120 }, (_, index) => `word${index}`).join(" ");
  await t.ui.replace(SOURCE, `${words}\nsecond`);
  await waitFor(cdp, "wrapped fixture", `(${EDITOR_TEXT}||'').endsWith('second')`);
  const geometry = await evaluateJson(
    cdp,
    "wrapped geometry",
    `(()=>{const line=document.querySelector(${JSON.stringify(`${EDITOR} .cm-line`)});const r=line.getBoundingClientRect();const lh=parseFloat(getComputedStyle(line).lineHeight)||r.height/Math.round(r.height/20);const gutter=document.querySelector(${JSON.stringify(`${EDITOR} .cm-lineSelectGutter`)}).getBoundingClientRect();return {top:r.top,height:r.height,lh,gx:gutter.left+gutter.width/2,length:line.textContent.length};})()`,
  );
  const rows = Math.round(geometry.height / geometry.lh);
  assert(rows >= 3, `fixture wraps onto several visual lines: ${JSON.stringify(geometry)}`);
  await t.clickRect({ x: geometry.gx, y: geometry.top + geometry.lh * 1.5 });
  await waitFor(cdp, "visual line selected", `window.getSelection().toString().length>0`);
  const selection = await evaluateJson(
    cdp,
    "selection geometry",
    `(()=>{const sel=window.getSelection();const rects=[...sel.getRangeAt(0).getClientRects()].filter(r=>r.width>0);return {length:sel.toString().length,text:sel.toString().slice(0,20),tops:rects.map(r=>Math.round(r.top)),bottoms:rects.map(r=>Math.round(r.bottom))};})()`,
  );
  assert(
    selection.length > 0 && selection.length < geometry.length,
    `a visual line, not the whole logical line, is selected: ${JSON.stringify(selection)}`,
  );
  const rowTop = geometry.top + geometry.lh;
  assert(
    selection.tops.every((top) => top >= rowTop - 3) &&
      selection.bottoms.every((bottom) => bottom <= rowTop + geometry.lh + 3),
    `selection stays within the clicked visual row: ${JSON.stringify({ selection, rowTop, lh: geometry.lh })}`,
  );
  return {
    journey: "wrapped-line-gutter-selection",
    rows,
    selected: selection.length,
    of: geometry.length,
  };
}
