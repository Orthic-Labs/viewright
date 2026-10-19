// #350: CJK / IME composition journey for the Markdown live editor.
// Drives real composition through CDP (Input.imeSetComposition -> Input.insertText) and asserts
// the compositionstart/compositionend contract in markdown/MarkdownEditor.tsx: composing text is
// never committed to the source; the commit lands once at the caret; one undo removes the whole
// composed word (coalesceKey "hybrid:ime"); save writes exact UTF-8 bytes.
import { createHash } from "node:crypto";
import {
  evaluateJson,
  key,
  waitFor,
  waitForAnimationFrames,
  insertText,
  interceptRequests,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const FIXTURE =
  "# Heading\n\nParagraph\n\n- Item\n\n| Name | Value |\n| --- | --- |\n| Cell | One |\n";
const BLOCKS = [
  { name: "heading", selector: "h1", anchor: "Heading" },
  { name: "paragraph", selector: "p", anchor: "Paragraph" },
  { name: "list", selector: "li", anchor: "Item" },
  { name: "table", selector: "td", anchor: "Cell" },
];
const SCRIPTS = [
  { name: "japanese", steps: ["にほ", "にほんご"], commit: "日本語" },
  { name: "chinese", steps: ["zhong", "zhongwen"], commit: "中文" },
  { name: "korean", steps: ["하", "한국", "한국어"], commit: "한국어" },
];

export async function runMarkdownIme(cdp, navigate) {
  const ui = workflowActions(cdp),
    editor = '[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]',
    live = 'button[aria-label="Show live editor"]',
    mod = process.platform === "darwin" ? 4 : 2;
  const interception = await interceptRequests(
    cdp,
    [{ urlPattern: "*/@fs/*ime-e2e-*.md", requestStage: "Request" }],
    ({ url }) => {
      const name = decodeURIComponent(new URL(url).pathname.split("/").at(-1));
      if (!/^ime-e2e-\d+\.md$/.test(name)) return { action: "continue" };
      return {
        action: "fulfill",
        status: 200,
        headers: { "Content-Type": "text/markdown; charset=utf-8" },
        body: FIXTURE,
      };
    },
  );
  let path = "";
  const logical = () =>
    `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(path)}).logicalSource`;
  const source = () => evaluateJson(cdp, "ime logical source", logical());
  const exact = (text, label) =>
    waitFor(cdp, label, `${logical()}===${JSON.stringify(text)}`, 8_000);
  const count = (haystack, needle) => haystack.split(needle).length - 1;
  async function open(id) {
    await navigate(`corpus&file=ime-e2e-${id}.md`);
    if (
      await evaluateJson(cdp, "ime source visible", `!!document.querySelector(${JSON.stringify(live)})`)
    )
      await ui.click(live);
    await waitFor(
      cdp,
      "ime document paints",
      `document.querySelector(${JSON.stringify(editor)})?.querySelector('h1')?.textContent==='Heading'`,
      30_000,
    );
    path = await evaluateJson(
      cdp,
      "ime document identity",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
    );
    await exact(FIXTURE, "ime fixture opened exactly");
  }
  const receipts = [];
  let id = 0;
  for (const script of SCRIPTS) {
    for (const block of BLOCKS) {
      await open(++id);
      const base = await source();
      if (count(base, block.anchor) !== 1) throw Error(`ime anchor not unique: ${block.anchor}`);
      await ui.click(`${editor} ${block.selector}`);
      await key(cdp, "End", "End", 35);
      // Composition: partial text must stay out of the source at every step.
      for (const text of script.steps) {
        await cdp.send("Input.imeSetComposition", {
          text,
          selectionStart: text.length,
          selectionEnd: text.length,
        });
        await waitForAnimationFrames(cdp, "ime composition paints", 2);
        const during = await source();
        if (during !== base)
          throw Error(
            `${script.name}/${block.name}: composing "${text}" leaked into source: ${JSON.stringify(during)}`,
          );
      }
      // Commit: replaces the composition with the final text.
      await insertText(cdp, script.commit);
      await waitFor(
        cdp,
        `${script.name}/${block.name} committed once`,
        `${logical()}.split(${JSON.stringify(script.commit)}).length===2`,
        8_000,
      );
      const after = await source();
      const expected = base.replace(block.anchor, block.anchor + script.commit);
      // Tables may re-pad columns on serialize, so compare the cell text rather than whole bytes there.
      if (block.name === "table") {
        if (!after.includes(block.anchor + script.commit))
          throw Error(`${script.name}/table: commit not at caret: ${JSON.stringify(after)}`);
      } else if (after !== expected) {
        throw Error(
          `${script.name}/${block.name}: expected ${JSON.stringify(expected)} got ${JSON.stringify(after)}`,
        );
      }
      for (const text of script.steps)
        if (text !== script.commit && after.includes(text))
          throw Error(`${script.name}/${block.name}: intermediate "${text}" persisted`);
      const caret = await evaluateJson(
        cdp,
        "ime caret after commit",
        `(()=>{const s=getSelection();return !!s&&s.isCollapsed&&!!s.anchorNode&&(s.anchorNode.textContent||'').slice(0,s.anchorOffset).endsWith(${JSON.stringify(script.commit)});})()`,
      );
      if (!caret) throw Error(`${script.name}/${block.name}: caret not after committed text`);
      // Save writes the exact UTF-8 bytes.
      await ui.shortcut("s");
      await waitFor(
        cdp,
        `${script.name}/${block.name} saved`,
        `window.__viewrightQaText.read(${JSON.stringify(path)}).content===${JSON.stringify(after)}&&!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
        15_000,
      );
      const disk = await evaluateJson(
        cdp,
        "ime saved read",
        `window.__viewrightQaText.read(${JSON.stringify(path)})`,
      );
      const sha = createHash("sha256").update(Buffer.from(after, "utf8")).digest("hex");
      if (/^[0-9a-f]{64}$/.test(disk.sourceSha256 ?? "") && disk.sourceSha256 !== sha)
        throw Error(`${script.name}/${block.name}: saved bytes differ from exact UTF-8`);
      // One undo removes the whole composed word.
      await ui.shortcut("z", mod);
      await exact(base, `${script.name}/${block.name} one undo removes whole composed word`);
      receipts.push({ script: script.name, block: block.name, status: "pass" });
      console.log(JSON.stringify({ event: "ime_case_completed", ...receipts.at(-1) }));
    }
  }
  await interception.stop();
  await navigate("md");
  return {
    status: "pass",
    cases: receipts,
    outcomes: ["no-intermediate-commit", "single-commit-at-caret", "one-step-undo", "exact-utf8-save"],
  };
}
