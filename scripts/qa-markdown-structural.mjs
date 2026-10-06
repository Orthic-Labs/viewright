import {
  evaluateJson,
  key,
  mouseClick,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

export async function runMarkdownStructural(cdp, navigate) {
  const ui = workflowActions(cdp);
  await navigate("md");
  const sourceButton = 'button[aria-label="Show raw Markdown source"]';
  const liveButton = 'button[aria-label="Show live editor"]';
  const editor = '[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]';
  const source = '[data-vr-pane-state="active"] .cm-content';
  await waitFor(
    cdp,
    "structural Markdown ready",
    `!!document.querySelector(${JSON.stringify(sourceButton)})`,
  );
  const path = await evaluateJson(
    cdp,
    "structural document identity",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const baseline = await evaluateJson(
    cdp,
    "structural disk baseline",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  const before = "first\n\nlast\n",
    inserted = "first\n\nmiddle\n\nlast\n";
  const logical = `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(path)}).logicalSource`;
  async function exact(text, label) {
    console.log(
      JSON.stringify({
        event: "structural_source_observed",
        label,
        source: await evaluateJson(cdp, label, logical),
      }),
    );
    await waitFor(cdp, label, `${logical}===${JSON.stringify(text)}`);
  }
  async function save(text) {
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "structural exact saved bytes",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content===${JSON.stringify(text)} && !document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
    );
  }
  await ui.click(sourceButton);
  await ui.replace(source, before);
  await save(before);
  await ui.click(liveButton);
  async function caretAfter(text) {
    const point = await evaluateJson(
      cdp,
      "rendered paragraph text bounds",
      `(()=>{const p=[...document.querySelectorAll(${JSON.stringify(`${editor} p`)})].find(p=>p.textContent===${JSON.stringify(text)});const range=document.createRange();range.selectNodeContents(p);const r=range.getBoundingClientRect();return {x:r.right+1,y:r.top+r.height/2};})()`,
    );
    await mouseClick(cdp, point.x, point.y);
    await waitFor(
      cdp,
      "native caret at paragraph end",
      `getSelection()?.isCollapsed && getSelection()?.anchorNode?.textContent===${JSON.stringify(text)} && getSelection()?.anchorOffset===${text.length}`,
    );
  }
  await caretAfter("first");
  await waitForAnimationFrames(cdp, "original paragraph caret settles", 2);
  await cdp.send("Input.insertText", { text: "!" });
  await exact("first!\n\nlast\n", "native single-paragraph typing updates source");
  await waitFor(
    cdp,
    "native typing marks document dirty",
    `!!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
  );
  await waitForAnimationFrames(cdp, "repeat typing caret settles", 2);
  await cdp.send("Input.insertText", { text: "?" });
  await exact("first!?\n\nlast\n", "repeated native typing keeps exact source");
  await caretAfter("last");
  await waitForAnimationFrames(cdp, "shifted paragraph caret settles", 2);
  await cdp.send("Input.insertText", { text: "~" });
  await exact("first!?\n\nlast~\n", "typing in shifted later paragraph keeps exact source");
  await waitForAnimationFrames(cdp, "later paragraph deletion caret settles", 2);
  await key(cdp, "Backspace", "Backspace", 8);
  await exact("first!?\n\nlast\n", "later paragraph deletion preserves earlier edits");
  await caretAfter("first!?");
  await waitForAnimationFrames(cdp, "first paragraph deletion caret settles", 2);
  await key(cdp, "Backspace", "Backspace", 8);
  await exact("first!\n\nlast\n", "repeated typing first deletion is exact");
  await waitForAnimationFrames(cdp, "typed character caret settles", 2);
  await key(cdp, "Backspace", "Backspace", 8);
  await exact(before, "typing then deleting restores exact saved source");
  await waitFor(
    cdp,
    "reverting typed character clears dirty without saving",
    `!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]') && window.__viewrightQaText.read(${JSON.stringify(path)}).content===${JSON.stringify(before)}`,
  );
  await caretAfter("first");
  await waitForAnimationFrames(cdp, "native caret selection settles", 2);
  await key(cdp, "Enter", "Enter", 13);
  console.log(
    JSON.stringify({
      event: "structural_after_enter",
      state: await evaluateJson(
        cdp,
        "Enter DOM & core",
        `({source:${logical},html:document.querySelector(${JSON.stringify(editor)}).innerHTML,anchor:getSelection()?.anchorNode?.parentElement?.outerHTML,offset:getSelection()?.anchorOffset})`,
      ),
    }),
  );
  await waitForAnimationFrames(cdp, "new paragraph caret settles", 2);
  await cdp.send("Input.insertText", { text: "middle" });
  await exact(inserted, "Enter & typing inserts one complete paragraph");
  await save(inserted);
  await waitFor(
    cdp,
    "three rendered paragraphs",
    `JSON.stringify([...document.querySelectorAll(${JSON.stringify(`${editor} p`)})].map(p=>p.textContent))===JSON.stringify(['first','middle','last'])`,
  );
  const history = [];
  for (let i = 0; i < 3; i++) {
    await ui.shortcut("z", process.platform === "darwin" ? 4 : 2);
    const text = await evaluateJson(cdp, "structural undo source", logical);
    history.push(text);
    if (text === before) break;
  }
  await exact(before, "undo restores complete original document");
  await save(before);
  for (let i = 0; i < history.length; i++)
    await ui.shortcut("z", process.platform === "darwin" ? 12 : 10);
  await exact(inserted, "redo restores inserted paragraph");
  await save(inserted);
  await caretAfter("middle");
  for (let i = 0; i < 6; i++) await key(cdp, "ArrowLeft", "ArrowLeft", 37, 8);
  await waitFor(cdp, "native middle paragraph selection", `getSelection()?.toString()==='middle'`);
  await waitForAnimationFrames(cdp, "native deletion selection settles", 2);
  await key(cdp, "Backspace", "Backspace", 8);
  await waitForAnimationFrames(cdp, "empty paragraph caret settles", 2);
  await key(cdp, "Backspace", "Backspace", 8);
  await exact(before, "native deletion removes middle paragraph only");
  await save(before);
  await navigate("md");
  await waitFor(
    cdp,
    "fresh structural reopen",
    `JSON.stringify([...document.querySelectorAll(${JSON.stringify(`${editor} p`)})].map(p=>p.textContent))===JSON.stringify(['first','last'])`,
  );
  await save(before);
  await ui.click(sourceButton);
  await ui.replace(source, baseline);
  await save(baseline);
  await ui.click(liveButton);
  const receipt = {
    status: "pass",
    name: "native-paragraph-insert-delete",
    undoSteps: history.length,
    outcomes: [
      "repeated typing & shifted block editing",
      "type/delete returns clean without save",
      "Enter/type",
      "exact three paragraphs",
      "undo/redo",
      "native selection/delete",
      "exact saved bytes",
      "fresh reopen",
      "restore",
    ],
  };
  console.log(
    JSON.stringify({ event: "journey_completed", journey: "markdown-structural", ...receipt }),
  );
  return receipt;
}
