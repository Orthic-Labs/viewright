import JSZip from "jszip";
import {
  evaluate,
  evaluateJson,
  key,
  waitFor,
  waitForAnimationFrames,
  keyTap,
  insertText,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";


async function copyAsMarkdownViaPalette(cdp) {
  await evaluate(
    cdp,
    "capture clipboard",
    `(()=>{window.__vrCopied=null;const c=navigator.clipboard;const w=c.writeText.bind(c);c.writeText=(t)=>{window.__vrCopied=t;return Promise.resolve()};return true})()`,
  );
  await keyTap(cdp, { key: "p", code: "KeyP", windowsVirtualKeyCode: 80, modifiers: 10 });
  await waitFor(cdp, "palette open", `!!document.querySelector('[role="dialog"] input, [role="combobox"]')`);
  await insertText(cdp, "Copy as Markdown");
  await waitFor(cdp, "palette item", `!![...document.querySelectorAll('[role="option"]')].find((e)=>/Copy as Markdown/.test(e.textContent))`);
  await keyTap(cdp, { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await waitFor(cdp, "markdown copied", `typeof window.__vrCopied==='string'&&window.__vrCopied.length>0`);
  return evaluateJson(cdp, "copied markdown", `window.__vrCopied`);
}
export async function runDocxAuthoring(cdp, navigate) {
  const ui = workflowActions(cdp);
  await navigate("txt");
  await ui.button("New", "aside");
  await ui.button("New DOCX");
  const table = '[data-vr-pane-state="active"] .paged-editor__pages .layout-table';
  await waitFor(
    cdp,
    "new DOCX painted",
    `!!document.querySelector('[data-vr-pane-state="active"] .paged-editor__pages')`,
  );
  await ui.button("New", "aside");
  await key(cdp, "Escape", "Escape", 27);
  await waitForAnimationFrames(cdp, "sidebar returns focus before traversal", 3);
  for (let i = 0; i < 60; i++) {
    const label = await evaluateJson(
      cdp,
      "native toolbar focus",
      `document.activeElement?.getAttribute('aria-label')`,
    );
    if (label === "Insert table") break;
    await key(cdp, "Tab", "Tab", 9);
  }
  await waitFor(
    cdp,
    "native table trigger focus",
    `document.activeElement?.getAttribute('aria-label')==='Insert table'`,
  );
  await waitForAnimationFrames(cdp, "focused table control settles", 3);
  await ui.click('button[title="Insert table"]');
  await waitForAnimationFrames(cdp, "table menu opens", 3);
  await key(cdp, "ArrowDown", "ArrowDown", 40);
  await waitFor(
    cdp,
    "first table dimension focused",
    `document.activeElement?.getAttribute('aria-label')==='Insert 1 row by 1 column'`,
  );
  await key(cdp, "ArrowRight", "ArrowRight", 39);
  await key(cdp, "ArrowDown", "ArrowDown", 40);
  await waitFor(
    cdp,
    "native focus reaches two by two",
    `document.activeElement?.getAttribute('aria-label')==='Insert 2 rows by 2 columns'`,
  );
  await key(cdp, "ArrowRight", "ArrowRight", 39);
  await key(cdp, "ArrowRight", "ArrowRight", 39);
  await key(cdp, "ArrowDown", "ArrowDown", 40);
  await waitFor(
    cdp,
    "native focus reaches three by four",
    `document.activeElement?.getAttribute('aria-label')==='Insert 3 rows by 4 columns'`,
  );
  await key(cdp, "Enter", "Enter", 13);
  const rendered = `(()=>{const t=document.querySelector(${JSON.stringify(table)});return !!t&&t.querySelectorAll('.layout-table-row').length===3&&t.querySelectorAll('.layout-table-cell').length===12&&t.getBoundingClientRect().width>0;})()`;
  await waitFor(cdp, "inserted table visibly paints three rows & twelve cells", rendered);
  await ui.shortcut("s");
  await waitFor(
    cdp,
    "DOCX saved & clean",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath.endsWith('.docx')&&!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')&&!!window.__viewrightQaDocx`,
  );
  const path = await evaluateJson(
    cdp,
    "saved DOCX identity",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const saved = await evaluateJson(
    cdp,
    "saved DOCX byte readback",
    `window.__viewrightQaDocx.read(${JSON.stringify(path)})`,
  );
  const zip = await JSZip.loadAsync(Buffer.from(saved.contentBase64, "base64"));
  const xml = await zip.file("word/document.xml").async("string");
  if (
    (xml.match(/<w:tr(?:\s|>)/g) ?? []).length !== 3 ||
    (xml.match(/<w:tc(?:\s|>)/g) ?? []).length !== 12
  )
    throw new Error("Saved DOCX table dimensions differ from rendered table");
  await ui.shortcut("w");
  await waitFor(
    cdp,
    "saved DOCX closed",
    `![...document.querySelectorAll('[data-vr-tab-path]')].some(e=>e.dataset.vrTabPath===${JSON.stringify(path)})`,
  );
  await ui.shortcut("t", 10);
  await waitFor(
    cdp,
    "fresh DOCX reopen paints saved table",
    `${rendered}&&document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(path)}`,
  );
  await waitFor(
    cdp,
    "fresh reopen reads exact saved bytes",
    `window.__viewrightQaDocx?.read(${JSON.stringify(path)})?.sourceSha256===${JSON.stringify(saved.sourceSha256)}`,
  );
  const markdown = await copyAsMarkdownViaPalette(cdp);
  if (!/^\| .* \|$/m.test(markdown) || !/^\| (---\s\|\s?)+---? \|$|^\| --- /m.test(markdown))
    throw Error(`DOCX Copy as Markdown missing table: ${markdown.slice(0, 200)}`);
  const receipt = {
    status: "pass",
    name: "docx-keyboard-table-save-reopen",
    rows: 3,
    cells: 12,
    byteLength: saved.byteLength,
    sha256: saved.sourceSha256,
    outcomes: [
      "new-document",
      "native-grid-navigation",
      "native-insert",
      "painted-table",
      "saved-zip-dimensions",
      "fresh-reopen",
      "copy-as-markdown-table",
    ],
  };
  console.log(JSON.stringify({ event: "docx_authoring_completed", ...receipt }));
  return receipt;
}
