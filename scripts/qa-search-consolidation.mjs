import { evaluateJson, waitFor } from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE = '[data-vr-pane-state="active"]';
const SOURCE = `${ACTIVE} .cm-content`;
const FIND = '[role="search"][aria-label="Find in document"]';
const FIND_INPUT = '[aria-label="Find text"]';
const DIRTY = `!!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`;
const EDITOR_TEXT = `(()=>{const el=[...document.querySelectorAll(${JSON.stringify(SOURCE)})].find(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;});return el?[...el.querySelectorAll('.cm-line')].map(e=>e.textContent??'').join(String.fromCharCode(10)):null;})()`;

// Find options are literal by default (the Regex toggle is opt-in). This journey drives the native UI:
// literal matching of regex-like text first, then the Regex toggle on the text editor and on the
// interactive HTML preview (whose in-frame engine is only observable through the Find bar status).
export async function runSearchConsolidation(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = {};
  const sourceFixture =
    "cat CAT scattered CATs; concatenate Cat.\ncat c.t [literal]\ncolor colour";
  const replacedFixture =
    "cat CAT scattered CATs; concatenate Cat.\ncat DOG [literal]\ncolor colour";

  async function route() {
    await navigate("txt");
    await waitFor(cdp, "text editor ready", `!!document.querySelector('${SOURCE}')`);
  }

  async function path() {
    return evaluateJson(
      cdp,
      "active text path",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath`,
    );
  }

  async function disk(filePath) {
    return evaluateJson(
      cdp,
      "QA text disk read",
      `window.__viewrightQaText.read(${JSON.stringify(filePath)})`,
    );
  }

  async function editorIs(text) {
    try {
      await waitFor(
        cdp,
        `editor text ${text.slice(0, 32)}`,
        `${EDITOR_TEXT} === ${JSON.stringify(text)}`,
      );
    } catch (error) {
      const diagnostic = await evaluateJson(
        cdp,
        "editor readiness diagnostics",
        `(()=>{const el=document.querySelector(${JSON.stringify(SOURCE)});return {exists:!!el,visible:!!el&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0,lines:el?[...el.querySelectorAll('.cm-line')].length:0,text:${EDITOR_TEXT}.slice(0,240)};})()`,
      );
      throw new Error(`${error.message}; editor=${JSON.stringify(diagnostic)}`);
    }
  }

  async function statusIs(status) {
    try {
      await waitFor(
        cdp,
        `find status ${status}`,
        `document.querySelector(${JSON.stringify(`${FIND} [role="status"]`)})?.textContent === ${JSON.stringify(status)}`,
      );
    } catch (error) {
      const diagnostic = await evaluateJson(
        cdp,
        "Find status readiness diagnostics",
        `(()=>{const bar=document.querySelector(${JSON.stringify(FIND)});const input=document.querySelector(${JSON.stringify(FIND_INPUT)});return {bar:!!bar,input:!!input,status:bar?.querySelector('[role="status"]')?.textContent??null,query:input?.value??null};})()`,
      );
      throw new Error(`${error.message}; find=${JSON.stringify(diagnostic)}`);
    }
  }

  async function markCount(count) {
    await waitFor(
      cdp,
      `search highlights ${count}`,
      `document.querySelectorAll(${JSON.stringify(`${ACTIVE} .cm-vr-searchMatch`)}).length === ${count}`,
    );
  }

  async function toggle(label, enabled) {
    const pressed = await evaluateJson(
      cdp,
      `${label} state`,
      `document.querySelector(${JSON.stringify(`button[aria-label="${label}"]`)})?.getAttribute("aria-pressed") === "true"`,
    );
    if (pressed !== enabled) await ui.click(`button[aria-label="${label}"]`);
  }

  await route();
  const filePath = await path();
  const original = (await disk(filePath)).content;
  await ui.replace(SOURCE, sourceFixture);
  await editorIs(sourceFixture);
  await waitFor(cdp, "search fixture dirty", DIRTY);

  // Open Find through the application shortcut, then exercise literal count, navigation, options,
  // invalid-regex safety, highlight cleanup, replacement, history, disk persistence, & reopen.
  await ui.shortcut("f");
  await waitFor(cdp, "Find bar open", `!!document.querySelector(${JSON.stringify(FIND)})`);
  await ui.replace(FIND_INPUT, "Cat");
  await statusIs("Match 1 of 7");
  await markCount(7);
  await ui.click('button[aria-label="Next match"]');
  await statusIs("Match 2 of 7");
  await ui.click('button[aria-label="Previous match"]');
  await statusIs("Match 1 of 7");
  receipts.literal = { query: "Cat", matchCase: false, wholeWord: false, count: 7 };

  await toggle("Match case", true);
  await statusIs("Match 1 of 1");
  await markCount(1);
  await ui.replace(FIND_INPUT, "cat");
  await statusIs("Match 1 of 4");
  await markCount(4);
  await ui.replace(FIND_INPUT, "CAT");
  await statusIs("Match 1 of 2");
  await markCount(2);
  await ui.replace(FIND_INPUT, "cat");
  await statusIs("Match 1 of 4");
  await toggle("Whole word", true);
  await statusIs("Match 1 of 2");
  await markCount(2);
  await ui.replace(FIND_INPUT, "Cat");
  await statusIs("Match 1 of 1");
  await markCount(1);
  await toggle("Match case", false);
  await ui.replace(FIND_INPUT, "cat");
  await statusIs("Match 1 of 4");
  receipts.options = {
    caseSensitiveTitleCount: 1,
    caseSensitiveLowerCount: 4,
    caseSensitiveUpperCount: 2,
    combinedLowerWholeWordCount: 2,
  };

  await ui.replace(FIND_INPUT, "(cat");
  await statusIs("No matches");
  await markCount(0);
  receipts.invalidRegexText = { query: "(cat", outcome: "No matches; editor remains usable" };

  await toggle("Whole word", false);
  await ui.replace(FIND_INPUT, "c.t");
  await statusIs("Match 1 of 1");
  await markCount(1);
  receipts.regexLikeLiteral = {
    query: "c.t",
    count: 1,
    outcome: "literal match; regex-like text is not interpreted while Regex is off",
  };

  // Regex mode: /colou?r/ matches both spellings; an invalid pattern is flagged and matches nothing.
  await toggle("Regex", true);
  await ui.replace(FIND_INPUT, "colou?r");
  await statusIs("Match 1 of 2");
  await markCount(2);
  await ui.replace(FIND_INPUT, "(colou");
  await statusIs("Invalid regular expression");
  await waitFor(
    cdp,
    "regex input flagged invalid",
    `document.querySelector(${JSON.stringify(FIND_INPUT)})?.getAttribute("aria-invalid") === "true"`,
  );
  await markCount(0);
  receipts.regex = { query: "colou?r", count: 2, invalidPatternMatchesNothing: true };
  await toggle("Regex", false);

  await ui.replace(FIND_INPUT, "");
  await markCount(0);
  await ui.click('button[title="Close find"]');
  await waitFor(cdp, "Find bar closed", `!document.querySelector(${JSON.stringify(FIND)})`);

  await ui.shortcut("f");
  await waitFor(cdp, "Find bar reopened", `!!document.querySelector(${JSON.stringify(FIND)})`);
  await ui.replace(FIND_INPUT, "c.t");
  await statusIs("Match 1 of 1");
  await ui.click('button[title="Show replace field"]');
  await ui.replace('[aria-label="Replace with"]', "DOG");
  await ui.click('button[title="Replace all matches"]');
  await editorIs(replacedFixture);
  receipts.replaceAll = { query: "c.t", replacement: "DOG", source: replacedFixture };
  await ui.click('button[title="Close find"]');
  await ui.click(SOURCE);

  const editorMod = process.platform === "darwin" ? 4 : 2;
  await ui.shortcut("z", editorMod);
  await editorIs(sourceFixture);
  await ui.redo();
  await editorIs(replacedFixture);
  receipts.history = { undo: sourceFixture, redo: replacedFixture };

  await ui.shortcut("s");
  await waitFor(
    cdp,
    "replacement persisted",
    `window.__viewrightQaText.read(${JSON.stringify(filePath)}).content === ${JSON.stringify(replacedFixture)} && !(${DIRTY})`,
  );
  const saved = await disk(filePath);
  receipts.save = { content: saved.content, sourceSha256: saved.sourceSha256 };

  await ui.shortcut("w");
  await waitFor(
    cdp,
    "saved tab closed",
    `![...document.querySelectorAll('[data-vr-tab-path]')].some(el => el.dataset.vrTabPath === ${JSON.stringify(filePath)})`,
  );
  await ui.shortcut("t", 10);
  await waitFor(
    cdp,
    "saved tab reopened",
    `!![...document.querySelectorAll('[data-vr-tab-path]')].find(el => el.dataset.vrTabPath === ${JSON.stringify(filePath)} && el.getAttribute('aria-selected') === 'true')`,
  );
  await editorIs(replacedFixture);
  await waitFor(
    cdp,
    "reopened file clean & exact bytes",
    `!(${DIRTY}) && window.__viewrightQaText.read(${JSON.stringify(filePath)}).content === ${JSON.stringify(replacedFixture)} && window.__viewrightQaText.read(${JSON.stringify(filePath)}).sourceSha256 === ${JSON.stringify(saved.sourceSha256)}`,
  );
  receipts.reopen = { content: replacedFixture, sourceSha256: saved.sourceSha256, clean: true };

  // Return QA fixture to original disk state so this workflow leaves no user-visible mutation.
  await ui.replace(SOURCE, original);
  await editorIs(original);
  await ui.shortcut("s");
  await waitFor(
    cdp,
    "original text restored",
    `window.__viewrightQaText.read(${JSON.stringify(filePath)}).content === ${JSON.stringify(original)} && !(${DIRTY})`,
  );

  // Interactive HTML preview: the sandboxed frame runs the find itself, so regex support is proven
  // through the Find bar status the frame's result drives.
  await navigate("html");
  await waitFor(
    cdp,
    "interactive HTML preview ready",
    `!!document.querySelector('${ACTIVE} iframe[title="Interactive HTML preview"]')`,
  );
  await ui.shortcut("f");
  await waitFor(cdp, "HTML Find bar open", `!!document.querySelector(${JSON.stringify(FIND)})`);
  await toggle("Regex", true);
  await ui.replace(FIND_INPUT, "Loc[a-z]+ HTML");
  await waitFor(
    cdp,
    "HTML regex finds matches in the frame",
    `/^Match 1 of [0-9]+$/.test(document.querySelector(${JSON.stringify(`${FIND} [role="status"]`)})?.textContent ?? "")`,
  );
  await toggle("Regex", false);
  await statusIs("No matches");
  await ui.replace(FIND_INPUT, "Loc[a-z]+ HTML");
  await statusIs("No matches");
  await toggle("Regex", true);
  await ui.replace(FIND_INPUT, "(Local");
  await statusIs("Invalid regular expression");
  receipts.htmlRegex = {
    query: "Loc[a-z]+ HTML",
    regexOnMatches: true,
    regexOffLiteralMatchesNothing: true,
    invalidPattern: "Invalid regular expression",
  };
  await toggle("Regex", false);
  await ui.replace(FIND_INPUT, "");
  await ui.click('button[title="Close find"]');
  await waitFor(cdp, "HTML Find bar closed", `!document.querySelector(${JSON.stringify(FIND)})`);

  return {
    journey: "search-consolidation",
    filePath,
    sourceFixture,
    replacedFixture,
    receipts,
  };
}
