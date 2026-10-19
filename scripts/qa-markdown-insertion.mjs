import { writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import {
  evaluateJson,
  key,
  waitFor,
  waitForAnimationFrames,
  qaArtifactDir,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const CASES = [
  { kind: "heading", expected: "## Heading\n", rendered: "h2" },
  { kind: "bulleted-list", expected: "- Item one\n- Item two\n- Item three\n", rendered: "ul li" },
  {
    kind: "numbered-list",
    expected: "1. Item one\n2. Item two\n3. Item three\n",
    rendered: "ol li",
  },
  { kind: "quote", expected: "> Quote\n", rendered: "blockquote" },
  { kind: "divider", expected: "---\n", rendered: "hr" },
  {
    kind: "table",
    expected: "|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n|  |  |  |",
    rendered: "table",
  },
  {
    kind: "task-list",
    expected: "- [ ] task 1\n- [ ] task 2\n- [ ] task 3\n",
    rendered: 'input[type="checkbox"]',
  },
  { kind: "image", rendered: "img" },
  { kind: "code", expected: "```ts\n\n```\n", rendered: "pre code" },
  {
    kind: "mermaid",
    expected: "```mermaid\ngraph TD; A --> B;\n```\n",
    rendered: '[data-vr-protected-preview="mermaid"] svg',
  },
  { kind: "math-block", expected: "$$\n\n$$\n", rendered: '[data-vr-protected-preview="math"]' },
  { kind: "math-inline", expected: "$a^2 + b^2 = c^2$", rendered: ".katex" },
  {
    kind: "footnote",
    expected: "Reference[^1].\n\n[^1]: Footnote body.\n",
    rendered: 'sup[id="fnref-1"] a[href="#fn-1"]',
  },
];

export async function runMarkdownInsertion(cdp, navigate) {
  const ui = workflowActions(cdp);
  const editor = '[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]';
  const source = '[data-vr-pane-state="active"] .cm-content';
  const raw = 'button[aria-label="Show raw Markdown source"]';
  const live = 'button[aria-label="Show live editor"]';
  await navigate("md");
  await waitFor(
    cdp,
    "insertion document ready",
    `!!document.querySelector(${JSON.stringify(raw)})`,
  );
  const path = await evaluateJson(
    cdp,
    "insertion document identity",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const baseline = await evaluateJson(
    cdp,
    "insertion baseline",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  const logical = `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(path)}).logicalSource`;
  const assetRoot = resolve(qaArtifactDir(), "dist");
  writeFileSync(
    join(assetRoot, "qa-insert-image.gif"),
    Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"),
  );
  const imageUrl = await evaluateJson(
    cdp,
    "isolated image fixture URL",
    `new URL('/qa-insert-image.gif',location.href).href`,
  );
  async function save(expected) {
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "inserted document exact saved bytes",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content===${JSON.stringify(expected)}&&!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
    );
  }
  // Undo/redo must reach ProseMirror; if focus drifted (toast, save), native contenteditable undo
  // would bypass the core. Log the drift, then refocus the editor.
  async function ensureEditorFocus(step) {
    const sel = JSON.stringify(`${editor} .ProseMirror`);
    const probe = `(()=>{const e=document.querySelector(${sel})||document.querySelector(${JSON.stringify(editor)});return !!e&&e.contains(document.activeElement);})()`;
    if (await evaluateJson(cdp, `editor focus before ${step}`, probe)) return;
    const active = await evaluateJson(
      cdp,
      "active element on focus drift",
      `(()=>{const a=document.activeElement;return a?a.tagName+(a.getAttribute('aria-label')?'['+a.getAttribute('aria-label')+']':''):null;})()`,
    );
    console.log(JSON.stringify({ event: "insertion_focus", step, active }));
    await evaluateJson(
      cdp,
      `refocus editor for ${step}`,
      `(()=>{const e=document.querySelector(${sel})||document.querySelector(${JSON.stringify(editor)});e.focus();return true;})()`,
    );
    await waitFor(cdp, `editor focused for ${step}`, probe);
  }
  async function showLive() {
    if (
      await evaluateJson(
        cdp,
        "source drawer visible",
        `!!document.querySelector(${JSON.stringify(live)})`,
      )
    )
      await ui.click(live);
    await waitFor(
      cdp,
      "inserted live editor ready",
      `!!document.querySelector(${JSON.stringify(editor)})`,
    );
  }
  const filterIndex = process.argv.indexOf("--case");
  const filter = filterIndex < 0 ? null : process.argv[filterIndex + 1];
  const fixtures = CASES.filter((f) => !filter || f.kind === filter);
  if (!fixtures.length) throw Error(`Unknown insertion case ${filter}`);
  const receipts = [];
  if (!filter) {
    await ui.click(raw);
    await ui.replace(source, "");
    await save("");
    await showLive();
    async function openSlash() {
      await ui.click(`${editor} p`);
      await waitForAnimationFrames(cdp, "slash caret settles", 3);
      await cdp.send("Input.insertText", { text: "/" });
      await waitFor(
        cdp,
        "owned slash menu opens",
        `!!document.querySelector('[data-testid="markdown-insert-menu"]')`,
      );
    }
    const closed = `!document.querySelector('[data-testid="markdown-insert-menu"]')`;
    await openSlash();
    await ui.shortcut("n");
    await waitFor(
      cdp,
      "tab change closes slash menu",
      `${closed}&&document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath!==${JSON.stringify(path)}`,
    );
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "return does not revive stale menu",
      `${closed}&&document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath===${JSON.stringify(path)}`,
    );
    await openSlash();
    await ui.click(raw);
    await waitFor(cdp, "source drawer closes slash menu", closed);
    await showLive();
    await waitFor(cdp, "live return has no stale menu", closed);
    await openSlash();
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(
      cdp,
      "Escape restores editor focus",
      `${closed}&&document.activeElement===document.querySelector(${JSON.stringify(editor)})`,
    );
    // Filter-as-you-type, Enter inserts, Escape closes (hybrid editor slash menu).
    const menuKinds = `[...document.querySelectorAll('[data-testid="markdown-insert-menu"] [data-testid^="md-insert-"]')].map(e=>e.dataset.testid.replace('md-insert-',''))`;
    await openSlash();
    await cdp.send("Input.insertText", { text: "quo" });
    await waitFor(
      cdp,
      "slash menu filters to matching entries and keeps source untouched",
      `JSON.stringify(${menuKinds})==='["quote"]'&&${logical}===''`,
    );
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(cdp, "Escape closes filtered slash menu", `${closed}&&${logical}===''`);
    await openSlash();
    await cdp.send("Input.insertText", { text: "quo" });
    await waitFor(cdp, "slash menu refilters", `JSON.stringify(${menuKinds})==='["quote"]'`);
    await key(cdp, "Enter", "Enter", 13);
    await waitFor(
      cdp,
      "Enter inserts first filtered entry and removes the trigger",
      `${closed}&&${logical}.startsWith('> Quote')&&!${logical}.includes('/')`,
    );
    await ui.click(raw);
    await ui.replace(source, "");
    await save("");
    await showLive();
    await ui.click(`${editor} p`);
    await waitForAnimationFrames(cdp, "slash reset caret settles", 3);
    await cdp.send("Input.insertText", { text: "note" });
    await waitFor(cdp, "native text commits", `${logical}==='note'`);
    await cdp.send("Input.insertText", { text: "/" });
    await waitFor(
      cdp,
      "mid-line slash edits without opening menu",
      `${logical}==='note/'&&${closed}`,
    );
    console.log(JSON.stringify({ event: "insertion_ownership_completed", status: "pass" }));
  }
  for (const fixture of fixtures) {
    await showLive();
    await ui.click(raw);
    await ui.replace(source, "");
    await save("");
    await showLive();
    await ui.click(`${editor} p`);
    await waitForAnimationFrames(cdp, "empty paragraph caret settles", 3);
    await cdp.send("Input.insertText", { text: "/" });
    await waitFor(
      cdp,
      "slash opens insertion without editing source",
      `!!document.querySelector('[data-testid="markdown-insert-menu"]')&&${logical}===''`,
    );
    const kinds = await evaluateJson(
      cdp,
      "visible insertion inventory",
      `[...document.querySelectorAll('[data-testid="markdown-insert-menu"] [data-testid^="md-insert-"]')].map(e=>e.dataset.testid.replace('md-insert-','')).sort()`,
    );
    if (JSON.stringify(kinds) !== JSON.stringify(CASES.map((f) => f.kind).sort()))
      throw Error(`Incomplete insert menu: ${JSON.stringify(kinds)}`);
    if (fixture.kind === "math-inline")
      await waitFor(
        cdp,
        "saved notification remains visible during lower menu click",
        `!!document.querySelector('.vr-toast-row:not(.vr-toast-exit) button[aria-label="Dismiss notification"]')`,
      );
    await ui.click(`[data-testid="md-insert-${fixture.kind}"]`);
    let expected = fixture.expected;
    if (fixture.kind === "table") {
      await waitFor(
        cdp,
        "accessible table dimensions picker",
        `!!document.querySelector('[role="grid"][aria-label="Table dimensions"]')`,
      );
      await key(cdp, "Tab", "Tab", 9);
      await waitFor(
        cdp,
        "native table grid focus",
        `document.activeElement?.getAttribute('aria-label')==='2 rows by 2 columns'`,
      );
      await key(cdp, "ArrowRight", "ArrowRight", 39);
      await key(cdp, "ArrowDown", "ArrowDown", 40);
      await key(cdp, "ArrowDown", "ArrowDown", 40);
      await waitFor(
        cdp,
        "requested table dimensions",
        `document.querySelector('[data-testid="md-table-picker"]')?.textContent.includes('3 columns × 4 rows')`,
      );
      await key(cdp, "Enter", "Enter", 13);
    }
    if (fixture.kind === "image") {
      await waitFor(
        cdp,
        "image dialog opens",
        `document.querySelector('[role="dialog"][aria-labelledby="markdown-image-dialog-title"]')?.getAttribute('aria-modal')==='true'&&document.activeElement?.getAttribute('placeholder')==='e.g. Checkout flow diagram'`,
      );
      await key(cdp, "Escape", "Escape", 27);
      await waitFor(
        cdp,
        "image Escape leaves source unchanged",
        `!document.querySelector('[role="dialog"][aria-labelledby="markdown-image-dialog-title"]')&&${logical}===''&&document.activeElement===document.querySelector(${JSON.stringify(editor)})`,
      );
      await ui.click(`${editor} p`);
      await waitForAnimationFrames(cdp, "image caret settles", 3);
      await cdp.send("Input.insertText", { text: "/" });
      await ui.click('[data-testid="md-insert-image"]');
      await ui.replace('input[placeholder="e.g. Checkout flow diagram"]', "QA caption");
      await ui.replace('input[placeholder="https://example.com/image.png"]', imageUrl);
      await ui.button("Insert", '[role="dialog"]');
      expected = `![QA caption](${imageUrl})`;
    }
    console.log(
      JSON.stringify({
        event: "insertion_source_observed",
        kind: fixture.kind,
        source: await evaluateJson(cdp, "inserted source", logical),
      }),
    );
    await waitFor(cdp, `${fixture.kind} exact source`, `${logical}===${JSON.stringify(expected)}`);
    async function rendered() {
      await waitFor(
        cdp,
        `${fixture.kind} rendered`,
        `!!document.querySelector(${JSON.stringify(`${editor} ${fixture.rendered}`)})`,
      );
      if (fixture.kind === "table")
        await waitFor(
          cdp,
          "four by three table paints",
          `(()=>{const t=document.querySelector(${JSON.stringify(`${editor} table`)});return t.querySelectorAll('tr').length===4&&t.querySelectorAll('th').length===3&&t.querySelectorAll('td').length===9;})()`,
        );
      if (fixture.kind === "footnote")
        await waitFor(
          cdp,
          "footnote reference resolves to visible definition",
          `document.querySelector(${JSON.stringify(`${editor} sup a`)})?.textContent==='[1]'&&document.querySelector(${JSON.stringify(`${editor} [id="fn-1"]`)})?.textContent.includes('Footnote body.')`,
        );
      if (fixture.kind === "image")
        try {
          await waitFor(
          cdp,
          "saved image actually decodes",
          `(()=>{const i=document.querySelector(${JSON.stringify(`${editor} img[alt="QA caption"]`)});return !!i&&i.complete&&i.naturalWidth===1;})()`,
          );
        } catch (error) {
          const state = await evaluateJson(cdp, "image state on failure", `(()=>{const i=document.querySelector(${JSON.stringify(`${editor} img`)});return i?{src:i.getAttribute('src'),currentSrc:i.currentSrc,complete:i.complete,w:i.naturalWidth,alt:i.getAttribute('alt'),loading:i.loading,imgs:document.querySelectorAll(${JSON.stringify(`${editor} img`)}).length,wrapper:i.closest('[data-vr-image]')?.outerHTML?.slice(0,300),logical:${logical}}:null;})()`).catch(() => null);
          console.log(JSON.stringify({ event: "insertion_image_failure", state }));
          throw error;
        }
    }
    await rendered();
    await save(expected);
    await ensureEditorFocus("undo");
    await ui.shortcut("z", process.platform === "darwin" ? 4 : 2);
    await waitFor(cdp, "one insertion undo restores empty source", `${logical}===''`);
    await save("");
    await ensureEditorFocus("redo");
    await ui.redo();
    await waitFor(
      cdp,
      "redo restores exact inserted source",
      `${logical}===${JSON.stringify(expected)}`,
    );
    await save(expected);
    await navigate("md");
    await showLive();
    await rendered();
    await save(expected);
    const disk = await evaluateJson(
      cdp,
      "inserted saved hash",
      `window.__viewrightQaText.read(${JSON.stringify(path)})`,
    );
    const receipt = {
      kind: fixture.kind,
      status: "pass",
      sha256: disk.sourceSha256,
      outcomes: [
        "native-slash-menu",
        "exact-source",
        "render",
        "undo",
        "redo",
        "save",
        "fresh-reopen",
      ],
    };
    receipts.push(receipt);
    console.log(JSON.stringify({ event: "insertion_fixture_completed", ...receipt }));
  }
  // Links panel: the URL-first popover refuses an unsafe scheme and leaves the source untouched,
  // then writes one Markdown link from the address alone (no text or selection needed).
  const popover = '[data-testid="markdown-link-popover"]';
  const address = `${popover} input[aria-label="Address"]`;
  const linked = "[https://example.com/docs](https://example.com/docs)";
  await ui.click(raw);
  await ui.replace(source, "");
  await save("");
  await showLive();
  await ui.click(`${editor} p`);
  await waitForAnimationFrames(cdp, "link caret settles", 3);
  await ui.click('button[aria-label="Links"]');
  await waitFor(cdp, "link popover open", `!!document.querySelector(${JSON.stringify(popover)})`);
  await ui.replace(address, "javascript:alert(1)");
  await ui.button("Apply", popover);
  await waitFor(
    cdp,
    "unsafe link scheme refused inline",
    `document.querySelector(${JSON.stringify(`${popover} [role="alert"]`)})?.textContent.includes("active link schemes are not allowed")&&${logical}===''`,
  );
  await ui.replace(address, "https://example.com/docs");
  await ui.button("Apply", popover);
  await waitFor(cdp, "link source written once", `${logical}===${JSON.stringify(linked)}`);
  await waitFor(
    cdp,
    "link renders as an anchor",
    `!!document.querySelector(${JSON.stringify(`${editor} a[href="https://example.com/docs"]`)})`,
  );
  await save(linked);
  await ui.click('button[aria-label="Links"]');
  await waitFor(cdp, "link popover closed", `!document.querySelector(${JSON.stringify(popover)})`);
  await ui.click(raw);
  await ui.replace(source, baseline);
  await save(baseline);
  await showLive();
  return {
    status: "pass",
    fixtures: receipts,
    linkPopover: "unsafe scheme refused inline; valid address writes one link",
  };
}
