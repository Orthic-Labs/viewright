import { runDocumentCorpus } from "./qa-document-corpus.mjs";
import { runMarkdownCommands } from "./qa-markdown-commands.mjs";
import { runMarkdownStructural } from "./qa-markdown-structural.mjs";
import { runSourceMap } from "./qa-source-map.mjs";
import { evaluateJson, mouseClick, waitFor } from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE_TAB = '[data-vr-tab-path][aria-selected="true"]';
const SOURCE_BUTTON = 'button[aria-label="Show raw Markdown source"]';
const LIVE_BUTTON = 'button[aria-label="Show live editor"]';
const SOURCE = '[data-vr-pane-state="active"] .cm-content';
const EDITOR = '[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]';

async function markdownSession(cdp, navigate, label) {
  const ui = workflowActions(cdp);
  await navigate("md");
  await waitFor(cdp, `${label} tab`, `!!document.querySelector(${JSON.stringify(ACTIVE_TAB)})`);
  const path = await evaluateJson(
    cdp,
    `${label} path`,
    `document.querySelector(${JSON.stringify(ACTIVE_TAB)}).dataset.vrTabPath`,
  );
  const baseline = await evaluateJson(
    cdp,
    `${label} baseline`,
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  async function save(expected) {
    await ui.shortcut("s");
    await waitFor(
      cdp,
      `${label} exact saved bytes`,
      `window.__viewrightQaText.read(${JSON.stringify(path)})?.content===${JSON.stringify(expected)}&&!document.querySelector(${JSON.stringify(`${ACTIVE_TAB} [data-vr-tab-dirty-indicator]`)})`,
    );
  }
  async function source() {
    if (
      !(await evaluateJson(
        cdp,
        `${label} source visible`,
        `!!document.querySelector(${JSON.stringify(SOURCE)})`,
      ))
    )
      await ui.click(SOURCE_BUTTON);
    await waitFor(
      cdp,
      `${label} source editor`,
      `!!document.querySelector(${JSON.stringify(SOURCE)})`,
    );
  }
  async function live() {
    if (
      await evaluateJson(
        cdp,
        `${label} live button`,
        `!!document.querySelector(${JSON.stringify(LIVE_BUTTON)})`,
      )
    )
      await ui.click(LIVE_BUTTON);
    await waitFor(
      cdp,
      `${label} rendered editor`,
      `!!document.querySelector(${JSON.stringify(EDITOR)})`,
    );
  }
  async function replace(text) {
    await source();
    await ui.replace(SOURCE, text);
    await save(text);
    await live();
  }
  async function restore() {
    await replace(baseline);
  }
  return { ui, path, baseline, save, source, live, replace, restore };
}

export async function runMarkdownOutcomeExtensions(cdp, navigate) {
  const receipts = [];

  // MarkdownView.test.tsx: far-left pointer selects one rendered visual line.
  {
    const session = await markdownSession(cdp, navigate, "Markdown visual-line selection");
    const body = `${"First visual line ".repeat(32)}second visual line\n`;
    await session.replace(`# Selection fixture\n\n${body}\nNext paragraph\n`);
    const target = await evaluateJson(
      cdp,
      "visual line selection geometry",
      `(()=>{const p=[...document.querySelectorAll(${JSON.stringify(`${EDITOR} p`)})].find(el=>el.textContent?.startsWith('First visual line'));if(!p||!p.firstChild)throw Error('selection fixture paragraph missing');const text=p.firstChild;const chars=[];for(let i=0;i<text.length;i++){const r=document.createRange();r.setStart(text,i);r.setEnd(text,i+1);const box=r.getBoundingClientRect();chars.push({i,top:Math.round(box.top),left:box.left,right:box.right,height:box.height});}const groups=[];for(const c of chars){let g=groups.find(x=>x.top===c.top);if(!g){g={top:c.top,from:c.i,to:c.i+1,left:c.left,right:c.right,height:c.height};groups.push(g);}else{g.to=c.i+1;g.right=c.right;}}const line=groups[0];if(!line||groups.length<2)throw Error('selection fixture did not wrap');return {expected:text.data.slice(line.from,line.to),x:Math.max(2,line.left-8),y:line.top+Math.max(2,line.height/2),groups:groups.length};})()`,
    );
    await mouseClick(cdp, target.x, target.y);
    await waitFor(
      cdp,
      "native visual-line selection",
      `window.getSelection()?.toString()===${JSON.stringify(target.expected)}`,
    );
    await session.save(`# Selection fixture\n\n${body}\nNext paragraph\n`);
    await session.restore();
    receipts.push({
      name: "rendered-side-click-visual-line",
      status: "pass",
      assertions: [
        "wrapped paragraph produces multiple client rects",
        "far-left native pointer selects first visual line only",
        "exact disk bytes unchanged",
        "baseline restoration",
      ],
    });
  }

  // Source/render/save preserves authored setext bytes through reopen.
  {
    const session = await markdownSession(cdp, navigate, "Markdown setext serializer");
    const edited = "Title!\n======\n\nTail neighbor\n";
    await session.replace(edited);
    await waitFor(
      cdp,
      "setext heading rendered",
      `!!document.querySelector(${JSON.stringify(`${EDITOR} h1`)})`,
    );
    await waitFor(
      cdp,
      "setext source preservation",
      `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(session.path)})?.logicalSource===${JSON.stringify(edited)}`,
    );
    await session.save(edited);
    await navigate("md");
    await waitFor(
      cdp,
      "setext heading reopen",
      `!!document.querySelector(${JSON.stringify(`${EDITOR} h1`)} )`,
    );
    await session.save(edited);
    await session.restore();
    receipts.push({
      name: "setext-heading-byte-preservation",
      status: "pass",
      assertions: [
        "rendered h1",
        "native source entry",
        "setext underline preserved",
        "exact save/reopen",
        "baseline restoration",
      ],
    });
  }

  // markdownHybridCallout.test.ts: semantic callouts render as protected frames while ordinary
  // blockquotes remain editable, with source bytes surviving save/reopen.
  {
    const session = await markdownSession(cdp, navigate, "Markdown callout semantics");
    const edited = [
      "# Before",
      "",
      "> [!NOTE] NOTE",
      "> Note body",
      "",
      "> [!TIP] TIP",
      "> Tip body",
      "",
      "> [!IMPORTANT] IMPORTANT",
      "> Important body",
      "",
      "> [!WARNING] WARNING",
      "> Warning body",
      "",
      "> [!CAUTION] CAUTION",
      "> Caution body",
      "",
      "> [!NOPE] ordinary quote",
      "",
      "After paragraph",
      "",
    ].join("\n");
    await session.replace(edited);
    const expectedTitles = ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"];
    await waitFor(
      cdp,
      "five semantic callout frames",
      `document.querySelectorAll(${JSON.stringify(`${EDITOR} [data-vr-protected-preview="raw"]`)}).length===5`,
    );
    await waitFor(
      cdp,
      "callout labels and bodies",
      `(()=>{const frames=[...document.querySelectorAll(${JSON.stringify(`${EDITOR} [data-vr-protected-preview="raw"]`)} )];return ${JSON.stringify(expectedTitles)}.every((title,i)=>frames[i]?.textContent?.includes(title)&&frames[i]?.textContent?.includes(title[0]+title.slice(1).toLowerCase()+" body"));})()`,
    );
    await waitFor(
      cdp,
      "ordinary bracketed quote stays editable",
      `([...document.querySelectorAll(${JSON.stringify(`${EDITOR} blockquote`)} )].some((node)=>node.textContent?.includes("[!NOPE] ordinary quote")))`,
    );
    await waitFor(
      cdp,
      "callout surroundings render",
      `!!document.querySelector(${JSON.stringify(`${EDITOR} h1`)})&&[...document.querySelectorAll(${JSON.stringify(`${EDITOR} p`)} )].some((node)=>node.textContent?.includes("After paragraph"))`,
    );
    await session.save(edited);
    await navigate("md");
    await session.live();
    await waitFor(
      cdp,
      "callout source survives reopen",
      `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(session.path)})?.logicalSource===${JSON.stringify(edited)}`,
    );
    await session.save(edited);
    await session.restore();
    receipts.push({
      name: "semantic-callout-render-source-reopen",
      status: "pass",
      assertions: [
        "five native semantic callout frames",
        "exact type labels and bodies",
        "ordinary bracketed quote remains editable",
        "surrounding heading and paragraph render",
        "exact save/reopen bytes",
        "baseline restoration",
      ],
    });
  }

  // MarkdownEditor.test.tsx: rendered task checkbox commits the source transition.
  {
    const session = await markdownSession(cdp, navigate, "Markdown task checkbox");
    const before = "- [ ] pending task\n\nTail neighbor\n";
    const after = "- [x] pending task\n\nTail neighbor\n";
    await session.replace(before);
    await waitFor(
      cdp,
      "unchecked task rendered",
      `document.querySelector(${JSON.stringify(`${EDITOR} input[type="checkbox"]`)})?.checked===false`,
    );
    await session.ui.click(`${EDITOR} input[type="checkbox"]`);
    await waitFor(
      cdp,
      "task checkbox exact source",
      `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(session.path)})?.logicalSource===${JSON.stringify(after)}`,
    );
    await waitFor(
      cdp,
      "checked task rendered",
      `document.querySelector(${JSON.stringify(`${EDITOR} input[type="checkbox"]`)})?.checked===true`,
    );
    await session.save(after);
    await session.source();
    await session.ui.click(SOURCE);
    await session.ui.shortcut("z", process.platform === "darwin" ? 4 : 2);
    await waitFor(
      cdp,
      "task undo source",
      `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(session.path)})?.logicalSource===${JSON.stringify(before)}`,
    );
    await session.save(before);
    await session.ui.shortcut("z", process.platform === "darwin" ? 12 : 10);
    await waitFor(
      cdp,
      "task redo source",
      `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(session.path)})?.logicalSource===${JSON.stringify(after)}`,
    );
    await session.save(after);
    await session.live();
    await navigate("md");
    await waitFor(
      cdp,
      "checked task reopen",
      `document.querySelector(${JSON.stringify(`${EDITOR} input[type="checkbox"]`)})?.checked===true`,
    );
    await session.save(after);
    await session.restore();
    receipts.push({
      name: "rendered-task-checkbox-source-history",
      status: "pass",
      assertions: [
        "native checkbox click",
        "exact logical source",
        "rendered checked state",
        "undo/redo",
        "save/reopen",
        "baseline restoration",
      ],
    });
  }

  // MarkdownRawBlockEditor: protected source drafts stay local on Cancel and commit on Done.
  {
    const session = await markdownSession(cdp, navigate, "Markdown protected raw draft");
    const beforeBlock = '<div data-custom="keep">raw **source**</div>';
    const editedBlock = '<div data-custom="keep">raw **edited**</div>';
    const before = `${beforeBlock}\n\nTail neighbor\n`;
    const edited = `${editedBlock}\n\nTail neighbor\n`;
    await session.replace(before);
    await waitFor(
      cdp,
      "raw protected preview",
      `!!document.querySelector(${JSON.stringify(`${EDITOR} [data-vr-protected-preview="raw"]`)})`,
    );
    await session.ui.click('button[title="Edit raw block"]');
    await waitFor(
      cdp,
      "raw protected editor",
      `!!document.querySelector(${JSON.stringify('[data-testid="markdown-raw-block-editor"]')})`,
    );
    await session.ui.replace('textarea[aria-label="Protected Markdown source"]', editedBlock);
    await session.ui.button("Cancel", '[data-testid="markdown-raw-block-editor"]');
    await waitFor(
      cdp,
      "raw draft cancel closes",
      `!document.querySelector(${JSON.stringify('[data-testid="markdown-raw-block-editor"]')})`,
    );
    await waitFor(
      cdp,
      "raw draft cancel exact source",
      `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(session.path)})?.logicalSource===${JSON.stringify(before)}`,
    );
    await session.save(before);
    await session.ui.click('button[title="Edit raw block"]');
    await waitFor(
      cdp,
      "raw protected editor reopen",
      `!!document.querySelector(${JSON.stringify('[data-testid="markdown-raw-block-editor"]')})`,
    );
    await session.ui.replace('textarea[aria-label="Protected Markdown source"]', editedBlock);
    await session.ui.button("Done", '[data-testid="markdown-raw-block-editor"]');
    await waitFor(
      cdp,
      "raw draft done exact source",
      `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(session.path)})?.logicalSource===${JSON.stringify(edited)}`,
    );
    await session.save(edited);
    await session.live();
    await navigate("md");
    await waitFor(
      cdp,
      "raw draft done reopen",
      `!!document.querySelector(${JSON.stringify(`${EDITOR} [data-vr-protected-preview="raw"]`)})`,
    );
    await session.save(edited);
    await session.restore();
    receipts.push({
      name: "raw-protected-draft-cancel-done",
      status: "pass",
      assertions: [
        "native protected Edit",
        "Cancel leaves exact source bytes",
        "Done commits exact source bytes",
        "save/reopen",
        "baseline restoration",
      ],
    });
  }

  // ProtectedBlockHost editors: native draft fields commit their format-specific source while
  // preserving authored fence/mode bytes through save and reopen.
  for (const fixture of [
    {
      name: "code-fallback-done",
      before: "    const value = 1;\n\nTail neighbor\n",
      edited: "    const value = 2;\n\nTail neighbor\n",
      preview: `${EDITOR} [data-vr-protected-preview]`,
      editButton: 'button[title="Edit code-raw-fallback block"]',
      editor: '[data-testid="markdown-code-editor"]',
      field: '[data-testid="md-code-content"]',
    },
    {
      name: "math-done",
      before: "$$x^2$$\n\nTail neighbor\n",
      edited: "$$x^3$$\n\nTail neighbor\n",
      preview: `${EDITOR} [data-vr-protected-preview="math"]`,
      editButton: 'button[title="Edit math block"]',
      editor: '[data-testid="markdown-math-editor"]',
      field: '[data-testid="md-math-value"]',
      value: "x^3",
    },
    {
      name: "mermaid-done",
      before: "~~~mermaid\nflowchart LR\n A --> B\n~~~\n\nTail neighbor\n",
      edited: "~~~mermaid\nflowchart LR\n A --> C\n~~~\n\nTail neighbor\n",
      preview: `${EDITOR} [data-vr-protected-preview="mermaid"]`,
      editButton: 'button[title="Edit mermaid block"]',
      editor: '[data-testid="markdown-mermaid-editor"]',
      field: '[data-testid="md-mermaid-content"]',
      value: "flowchart LR\n A --> C",
    },
  ]) {
    const session = await markdownSession(cdp, navigate, `Markdown ${fixture.name}`);
    await session.replace(fixture.before);
    await waitFor(
      cdp,
      `${fixture.name} preview`,
      `!!document.querySelector(${JSON.stringify(fixture.preview)})`,
    );
    await session.ui.click(fixture.editButton);
    await waitFor(
      cdp,
      `${fixture.name} editor`,
      `!!document.querySelector(${JSON.stringify(fixture.editor)})`,
    );
    await session.ui.replace(fixture.field, fixture.value ?? "const value = 2;");
    await session.ui.button("Done", fixture.editor);
    try {
      await waitFor(
        cdp,
        `${fixture.name} exact source`,
        `window.__viewrightQaMarkdown.snapshot(${JSON.stringify(session.path)})?.logicalSource===${JSON.stringify(fixture.edited)}`,
      );
    } catch (error) {
      const observed = await evaluateJson(
        cdp,
        `${fixture.name} exact-source diagnostics`,
        `(()=>{const snapshot=window.__viewrightQaMarkdown.snapshot(${JSON.stringify(session.path)});return {logicalSource:snapshot?.logicalSource,rawSource:snapshot?.rawSource,revision:snapshot?.revision};})()`,
      );
      throw Error(
        `${error.message}: ${JSON.stringify({
          fixture: fixture.name,
          expected: fixture.edited,
          observed,
        })}`,
      );
    }
    await session.save(fixture.edited);
    await navigate("md");
    await waitFor(
      cdp,
      `${fixture.name} reopen`,
      `!!document.querySelector(${JSON.stringify(fixture.preview)})`,
    );
    await session.save(fixture.edited);
    await session.restore();
    receipts.push({
      name: fixture.name,
      status: "pass",
      assertions: [
        "native protected editor",
        "format-preserving Done",
        "exact save/reopen",
        "restore",
      ],
    });
  }

  // codeFenceModel/codeFenceProjection/mermaidModel: tilde variants exercise native,
  // malformed-protected, and Mermaid routes through source entry and reopen.
  for (const fixture of [
    {
      name: "tilde-native-indented",
      source: " ~~~js\nconsole.log(1)\n~~~\n\nTail neighbor\n",
      selector: `${EDITOR} pre code`,
      text: "console.log(1)",
    },
    {
      name: "tilde-unterminated",
      source: "~~~ts\nconst value = 1;\nTail neighbor\n",
      selector: `${EDITOR} [data-vr-protected-preview], ${EDITOR} pre`,
    },
    {
      name: "tilde-mermaid",
      source: "~~~mermaid\nflowchart LR\n A --> B\n~~~\n\nTail neighbor\n",
      selector: `${EDITOR} [data-vr-protected-preview="mermaid"]`,
    },
  ]) {
    const session = await markdownSession(cdp, navigate, `Markdown ${fixture.name}`);
    await session.replace(fixture.source);
    await waitFor(
      cdp,
      `${fixture.name} rendered`,
      `!!document.querySelector(${JSON.stringify(fixture.selector)})`,
    );
    if (fixture.text)
      await waitFor(
        cdp,
        `${fixture.name} content`,
        `document.querySelector(${JSON.stringify(fixture.selector)})?.textContent?.includes(${JSON.stringify(fixture.text)})`,
      );
    await session.save(fixture.source);
    await navigate("md");
    await waitFor(
      cdp,
      `${fixture.name} reopen`,
      `!!document.querySelector(${JSON.stringify(fixture.selector)})`,
    );
    await session.save(fixture.source);
    await session.restore();
    receipts.push({
      name: fixture.name,
      status: "pass",
      assertions: ["native source entry", "rendered route", "exact save/reopen", "restore"],
    });
  }

  // codeFenceModel/codeFenceProjection: authored edge forms stay lossless through render/reopen.
  for (const fixture of [
    {
      name: "empty-fence",
      source: "```\n```\n\nTail neighbor\n",
      selector: `${EDITOR} pre code`,
    },
    {
      name: "longer-closing-fence",
      source: "```ts\nconst value = 1;\n````\n\nTail neighbor\n",
      selector: `${EDITOR} pre code`,
    },
    {
      name: "unterminated-fence",
      source: "```ts\nconst value = 1;\nTail neighbor\n",
      selector: `${EDITOR} [data-vr-protected-preview], ${EDITOR} pre`,
    },
    {
      name: "irregular-info-line",
      source: "```ts   {#fixture}\nconst value = 1;\n```\n\nTail neighbor\n",
      selector: `${EDITOR} pre code`,
    },
  ]) {
    const session = await markdownSession(cdp, navigate, `Markdown ${fixture.name}`);
    await session.replace(fixture.source);
    await waitFor(
      cdp,
      `${fixture.name} rendered`,
      `!!document.querySelector(${JSON.stringify(fixture.selector)})`,
    );
    await session.save(fixture.source);
    await navigate("md");
    await waitFor(
      cdp,
      `${fixture.name} reopen`,
      `!!document.querySelector(${JSON.stringify(fixture.selector)})`,
    );
    await session.save(fixture.source);
    await session.restore();
    receipts.push({
      name: `code-fence-${fixture.name}`,
      status: "pass",
      assertions: ["native source entry", "rendered fence outcome", "exact save/reopen", "restore"],
    });
  }

  // markdownTable.test.ts: table parser/serializer keeps uneven rows and escaped pipes exact.
  for (const fixture of [
    {
      name: "escaped-pipe",
      source:
        "| Name | Notes |\n| --- | --- |\n| one | **bold** _italic_ `code \\| pipe` |\n\nTail neighbor\n",
      cell: "bold italic code | pipe",
      inlineMarks: true,
    },
    {
      name: "uneven-row",
      source: "| Name | Value | Notes |\n| --- | --- | --- |\n| only |\n\nTail neighbor\n",
      cell: "only",
      cellCount: 3,
    },
    {
      name: "multiline-cell",
      source:
        "| Name | Notes |\n| --- | --- |\n| one | first line<br>second line |\n\nTail neighbor\n",
      cell: "first line",
    },
  ]) {
    const session = await markdownSession(cdp, navigate, `Markdown table ${fixture.name}`);
    await session.replace(fixture.source);
    await waitFor(
      cdp,
      `${fixture.name} table rendered`,
      `!!document.querySelector(${JSON.stringify(`${EDITOR} table`)})&&[...document.querySelectorAll(${JSON.stringify(`${EDITOR} td`)})].some(cell=>cell.textContent?.includes(${JSON.stringify(fixture.cell)}))`,
    );
    if (fixture.inlineMarks)
      await waitFor(
        cdp,
        `${fixture.name} inline marks`,
        `(()=>{const table=document.querySelector(${JSON.stringify(`${EDITOR} table`)});const cell=[...table.querySelectorAll('td')].find(node=>node.textContent?.includes('bold'));return cell?.querySelector('strong')?.textContent==='bold'&&cell.querySelector('em')?.textContent==='italic'&&cell.querySelector('code')?.textContent==='code | pipe';})()`,
      );
    if (fixture.cellCount)
      await waitFor(
        cdp,
        `${fixture.name} padded cells`,
        `document.querySelectorAll(${JSON.stringify(`${EDITOR} table td`)}).length===${fixture.cellCount}`,
      );
    await session.save(fixture.source);
    await navigate("md");
    await waitFor(
      cdp,
      `${fixture.name} table reopen`,
      `!!document.querySelector(${JSON.stringify(`${EDITOR} table`)})`,
    );
    await session.save(fixture.source);
    await session.restore();
    receipts.push({
      name: `table-${fixture.name}`,
      status: "pass",
      assertions: ["native source entry", "rendered table cell", "exact save/reopen", "restore"],
    });
  }

  console.log(
    JSON.stringify({
      event: "journey_completed",
      journey: "markdown-outcome-extensions",
      fixtures: receipts,
    }),
  );
  return { status: "pass", fixtures: receipts };
}

// One registered journey owns Markdown parser/render/serializer, command, and
// projection outcomes. Each child journey uses native browser input and only
// read-only QA observers for source/map assertions.
export async function runMarkdownConsolidation(cdp, navigate) {
  const started = Date.now();
  const journeys = [
    ["markdown-document-corpus", runDocumentCorpus],
    ["markdown-command-persistence", runMarkdownCommands],
    ["markdown-source-map-lifecycle", runSourceMap],
    ["markdown-structural-editing", runMarkdownStructural],
    ["markdown-outcome-extensions", runMarkdownOutcomeExtensions],
  ];
  const receipts = {};
  let fixtureCount = 0;
  for (const [name, run] of journeys) {
    const result = await run(cdp, navigate);
    if (!result || result.status !== "pass")
      throw new Error(`Markdown consolidation journey did not pass: ${name}`);
    receipts[name] = result;
    fixtureCount += Array.isArray(result.fixtures) ? result.fixtures.length : 1;
  }
  const receipt = {
    status: "pass",
    journey: "markdown-consolidation",
    journeys: journeys.map(([name]) => name),
    fixtureCount,
    elapsedMs: Date.now() - started,
    outcomes: [
      "native source entry",
      "rendered structure",
      "native commands",
      "read-only source-map equivalence",
      "shared undo/redo",
      "exact saved bytes",
      "fresh reopen",
      "baseline restoration",
    ],
    receipts,
  };
  console.log(JSON.stringify({ event: "journey_completed", ...receipt }));
  return receipt;
}
