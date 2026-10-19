import { readFileSync } from "node:fs";
import {
  evaluateJson,
  key,
  mouseClick,
  mouseDoubleClick,
  waitFor,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Whole documents exercise parser → projection → user input → shared history → saver → loader.
// Untouched syntax must survive byte-exact, not merely produce familiar-looking DOM.
const CORPUS = [
  ...[
    ["protected", "../src/documents/markdown/fixtures/hybrid-roundtrip/protected-syntax.md"],
    ["architecture", "../docs/ARCHITECTURE.md"],
    ["features", "../docs/FEATURES.md"],
    ["plan", "../docs/plans/2026-06-26-prosemirror-three-phase-editor.md"],
  ].map(([name, path]) => ({
    name: `whole-document-${name}`,
    body: readFileSync(new URL(path, import.meta.url), "utf8"),
    selectors: ["h1", "p"],
  })),
  {
    name: "wrapped-prose-protected-neighbors",
    body: "Status:\npartially wired.\n\n`file`, 40 bytes\n`hash`:\n\n~~~js\nconst protectedValue = 'café';\n~~~\n\n```mermaid\nflowchart LR\n A --> B\n```\n\n<div data-custom='keep'>raw **bytes**</div>\n",
    selectors: ["p", "code", "pre", "[data-vr-protected-preview]"],
  },
  {
    name: "inline-marks",
    target: "p",
    starts: "Text ",
    change: ["café 😀.", "café 😀.!"],
    body: "# Heading *em*\n\nText **strong** _italic_ ~~strike~~ `code` ==highlight== café 😀.\n",
    selectors: ["h1", "strong", "em", "s", "code"],
  },
  {
    name: "lists",
    target: "li",
    starts: "first",
    change: ["* first\n", "* first!\n"],
    body: "* first\n* second\n\n1) one\n2) two\n\n- [ ] todo\n- [x] done\n\n> quoted text\n",
    selectors: ["ul", "ol", "blockquote", 'input[type="checkbox"]'],
  },
  {
    name: "table",
    body: "| Name | Value |\n| :--- | ---: |\n| café | 42 |\n| 😀 | 7 |\n",
    selectors: ["table", "th", "td"],
  },
  {
    name: "native-code",
    target: "pre code",
    starts: "const untouched",
    change: ["const untouched = 'café';", "const untouched = 'café';!"],
    body: "```ts\nconst untouched = 'café';\nconsole.log(untouched);\n```\n\n~~~python\nprint('tilde')\n~~~\n",
    selectors: ["pre", "code"],
  },
  {
    name: "protected-code",
    body: "    indented code\n      keep spacing\n\n```unknown-language\nraw payload\n```\n",
    selectors: ["pre"],
  },
  {
    name: "frontmatter",
    body: "---\ntitle: Corpus\ncategory: fixture\n---\n\n## One\n\n### Two\n",
    selectors: ["h2", "h3"],
  },
  {
    name: "links-images",
    body: '[link](https://example.com "untouched title")\n\n![alt](data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7 "image title")\n',
    selectors: ["a", "img"],
  },
  { name: "math", body: "$x^2$\n\n$$\nx^2 + y^2 = z^2\n$$\n", selectors: [".katex"] },
  {
    name: "mermaid",
    body: "```mermaid\nflowchart LR\n A --> B\n```\n",
    selectors: ['[data-vr-protected-preview="mermaid"]'],
  },
  {
    name: "raw-html",
    body: '<div data-custom="keep">\n<span>raw **source**</span>\n</div>\n',
    selectors: ["[data-vr-protected-preview]"],
  },
  {
    name: "callout",
    body: "> [!NOTE]\n> Keep this warning.\n\n---\n\n## Repeated\n\n## Repeated\n",
    selectors: ["h2"],
  },
  {
    name: "quote-edit",
    body: "> quoted text\n",
    selectors: ["blockquote"],
    target: "blockquote p",
    starts: "quoted text",
    change: ["quoted text", "quoted text!"],
  },
  {
    name: "highlight-nested-multiple",
    body: "Hello ==world==, ==**bold**==, ==one== & ==two==.\n",
    selectors: ["mark", "strong"],
  },
  {
    name: "abbreviations",
    body: "*[HTML]: Hyper Text Markup Language\nUse HTML.\n",
    selectors: ['abbr[title="Hyper Text Markup Language"]'],
  },
  {
    name: "definition-lists",
    body: "Term\n:   Definition\nOther\n:   Another definition\n",
    selectors: ["dl", "dt", "dd"],
  },
  {
    name: "wiki-links",
    body: "[[note.md]] [[note.md#heading]] [[note.md#heading|Display]] [[#intro]]\n\n## Intro\n",
    selectors: ['a[href="note.md"]', 'a[href="note.md#heading"]', 'a[href="#intro"]'],
  },
  {
    name: "citations",
    body: "See [@knuth74] & [@knuth74 p.12].\n\n[bibliography]\n",
    selectors: ['[data-vr-citation="knuth74"]'],
  },
  { name: "blank-lines", body: "paragraph\n\n\nnext\n\n\n", selectors: ["p"] },
];

CORPUS.push(
  {
    name: "plus-list-marker",
    body: "+ foo\n+ bar\n",
    target: "li",
    starts: "foo",
    change: ["+ foo\n", "+ foo!\n"],
    selectors: ["ul"],
  },
  {
    name: "ordered-paren-marker",
    body: "1) foo\n2) bar\n",
    target: "li",
    starts: "foo",
    change: ["1) foo\n", "1) foo!\n"],
    selectors: ["ol"],
  },
  {
    name: "underscore-em-trivia",
    body: "before _em_ after\n",
    target: "p",
    starts: "before ",
    left: 8,
    change: ["before ", "before !"],
    selectors: ["em"],
  },
  {
    name: "underscore-strong-trivia",
    body: "before __strong__ after\n",
    target: "p",
    starts: "before ",
    left: 12,
    change: ["before ", "before !"],
    selectors: ["strong"],
  },
  {
    name: "literal-underscore-trivia",
    body: "call foo_bar and *italic*\n",
    target: "p",
    starts: "call ",
    redoStarts: "call! ",
    left: 19,
    change: ["call ", "call! "],
    selectors: ["em"],
  },
  {
    name: "literal-asterisk-trivia",
    body: "2 * 3 and _em_\n",
    target: "p",
    starts: "2 * 3",
    left: 3,
    change: ["and ", "and! "],
    selectors: ["em"],
  },
  {
    name: "snake-case-trivia",
    body: "snake_case_name with *em*\n",
    target: "p",
    starts: "snake_case",
    left: 3,
    change: ["with ", "with! "],
    selectors: ["em"],
  },
  {
    name: "untouched-delimiter-trivia",
    body: "* foo\n* bar\n\n1) one\n2) two\n\n_em_ and __strong__\n",
    selectors: ["ul", "ol", "em", "strong"],
  },
  {
    name: "untouched-tilde-fence",
    body: "~~~js\nconsole.log(1)\n~~~\n\nfoo bar\n",
    target: "p",
    starts: "foo bar",
    change: ["foo bar", "foo bar!"],
    selectors: ["pre", "code"],
  },
);

export async function runDocumentCorpus(cdp, navigate) {
  const ui = workflowActions(cdp);
  const receipts = [];
  const sourceButton = 'button[aria-label="Show raw Markdown source"]';
  const liveButton = 'button[aria-label="Show live editor"]';
  const editor = '[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]';
  const source = '[data-vr-pane-state="active"] .cm-content';
  async function live() {
    if (
      await evaluateJson(
        cdp,
        "source visible",
        `!!document.querySelector(${JSON.stringify(liveButton)})`,
      )
    )
      await ui.click(liveButton);
    await waitFor(cdp, "live editor ready", `!!document.querySelector(${JSON.stringify(editor)})`);
  }
  async function save(expected, path) {
    await ui.shortcut("s");
    try {
      await waitFor(
      cdp,
      "exact persisted corpus bytes",
      `window.__viewrightQaText.read(${JSON.stringify(path)})?.content === ${JSON.stringify(expected)} && !document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
      );
    } catch (error) {
      const actual = await evaluateJson(
        cdp,
        "persisted corpus bytes on failure",
        `({ content: window.__viewrightQaText.read(${JSON.stringify(path)})?.content ?? null, dirty: !!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]'), editorHasBang: (document.querySelector(${JSON.stringify(editor)})?.textContent ?? '').includes('Corpus anchor!'), activeIsEditor: !!document.activeElement?.closest?.(${JSON.stringify(editor)}) })`,
      );
      const content = actual?.content ?? "";
      let at = 0;
      while (at < Math.min(content.length, expected.length) && content[at] === expected[at]) at += 1;
      console.log(JSON.stringify({ event: "corpus_save_mismatch", path, dirty: actual?.dirty, editorHasBang: actual?.editorHasBang, activeIsEditor: actual?.activeIsEditor, expectedLength: expected.length, actualLength: content.length, firstDiff: at, expectedAround: expected.slice(Math.max(0, at - 40), at + 40), actualAround: content.slice(Math.max(0, at - 40), at + 40) }));
      throw error;
    }
  }
  console.log(JSON.stringify({ event: "journey_started", journey: "markdown-document-corpus" }));
  await navigate("md");
  await waitFor(
    cdp,
    "selected document ready",
    `!!document.querySelector('[data-vr-tab-path][aria-selected="true"]')`,
  );
  const path = await evaluateJson(
    cdp,
    "corpus path",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const baseline = await evaluateJson(
    cdp,
    "corpus baseline",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  const caseFlag = process.argv.indexOf("--case");
  const caseName = caseFlag < 0 ? null : process.argv[caseFlag + 1];
  const fixtures = CORPUS.filter((fixture) => !caseName || fixture.name.includes(caseName));
  if (!fixtures.length) throw Error(`No workflow fixture matches ${caseName}`);
  for (const fixture of fixtures) {
    await live();
    await ui.click(sourceButton);
    const original = fixture.name.startsWith("whole-document-")
      ? `${fixture.body}\n\nCorpus anchor\n`
      : fixture.name === "frontmatter"
        ? fixture.body.replace("---\n\n## One", "---\n\nCorpus anchor\n\n## One")
        : `Corpus anchor\n\n${fixture.body}`;
    await ui.replace(source, original);
    await save(original, path);
    await live();
    for (const selector of fixture.selectors)
      await waitFor(
        cdp,
        `${fixture.name} rendered ${selector}`,
        `!!document.querySelector(${JSON.stringify(`${editor} ${selector}`)})`,
      );
    if (fixture.name === "wrapped-prose-protected-neighbors")
      await waitFor(
        cdp,
        "source-wrapped paragraphs flow without hard breaks",
        `(()=>{const paragraphs=[...document.querySelectorAll(${JSON.stringify(`${editor} p`)})];return paragraphs.some(p=>p.textContent==='Status: partially wired.'&&!p.querySelector('br'))&&paragraphs.some(p=>p.textContent==='file, 40 bytes hash:'&&!p.querySelector('br'));})()`,
      );
    if (fixture.name === "highlight-nested-multiple") {
      await waitFor(
        cdp,
        // @rightkit/doc-render highlights within one text run: ==**bold**== stays literal around bold.
        "nested & multiple highlights render text",
        `(() => {const root=document.querySelector(${JSON.stringify(editor)});const marks=[...root.querySelectorAll('mark')];const bold=root.querySelector('strong');return ['world','one','two'].every(text=>marks.some(m=>m.textContent===text))&&!marks.some(m=>m.contains(bold))&&bold?.textContent==='bold';})()`,
      );
    }
    if (fixture.name === "table") {
      await waitFor(
        cdp,
        "rendered table preserves column alignment",
        `(() => {const th=[...document.querySelectorAll(${JSON.stringify(`${editor} th`)})];return th.length===2&&getComputedStyle(th[0]).textAlign==='left'&&getComputedStyle(th[1]).textAlign==='right';})()`,
      );
    }
    const targetSelector = `${editor} ${fixture.target ?? "p"}`;
    const targetStart = fixture.starts ?? "Corpus anchor";
    const change = fixture.change ?? ["Corpus anchor", "Corpus anchor!"];
    const point = await evaluateJson(
      cdp,
      "corpus typing caret",
      `(() => {const p=[...document.querySelectorAll(${JSON.stringify(targetSelector)})].find(e=>e.textContent.startsWith(${JSON.stringify(targetStart)}));if(!p)throw Error('Missing corpus typing target');p.scrollIntoView({block:'center',behavior:'instant'});const r=p.getBoundingClientRect();return {x:r.left+30,y:r.top+Math.min(9,r.height/2)};})()`,
    );
    if (fixture.name === "native-code") {
      await mouseDoubleClick(cdp, point.x, point.y);
      await waitFor(
        cdp,
        "native code remains editable without protected draft",
        `!document.querySelector('[data-testid="md-code-content"]') && !!document.querySelector(${JSON.stringify(editor)})`,
      );
    } else await mouseClick(cdp, point.x, point.y);
    // Under load the click can land before the editor takes focus; typing then goes nowhere.
    await waitFor(
      cdp,
      "corpus editor focused before typing",
      `!!document.activeElement?.closest?.(${JSON.stringify(editor)})`,
    );
    await key(cdp, "End", "End", 35);
    for (let offset = 0; offset < (fixture.left ?? 0); offset++)
      await key(cdp, "ArrowLeft", "ArrowLeft", 37);
    await cdp.send("Input.insertText", { text: "!" });
    await waitFor(
      cdp,
      "typed corpus edit reached the markdown core",
      `(window.__viewrightQaMarkdown.snapshot(${JSON.stringify(path)})?.logicalSource ?? '').includes(${JSON.stringify(change[1])})`,
    );
    const edited = original.replace(change[0], () => change[1]);
    await save(edited, path);
    await ui.shortcut("z", process.platform === "darwin" ? 4 : 2);
    await waitFor(
      cdp,
      "undo restores rendered content",
      `document.querySelector(${JSON.stringify(editor)})?.textContent.includes(${JSON.stringify(targetStart)})`,
    );
    await save(original, path);
    await ui.redo();
    await waitFor(
      cdp,
      "redo restores rendered content",
      `document.querySelector(${JSON.stringify(editor)})?.textContent.includes(${JSON.stringify(fixture.redoStarts ?? targetStart)})`,
    );
    await save(edited, path);
    await navigate("md");
    await live();
    await waitFor(
      cdp,
      "reload restores edited corpus",
      `document.querySelector(${JSON.stringify(editor)})?.textContent.includes(${JSON.stringify(fixture.redoStarts ?? targetStart)})`,
    );
    const disk = await evaluateJson(
      cdp,
      "reopened corpus SHA",
      `window.__viewrightQaText.read(${JSON.stringify(path)})`,
    );
    if (disk.content !== edited) throw new Error(`Corpus ${fixture.name} changed bytes on reload`);
    receipts.push({
      name: fixture.name,
      status: "pass",
      bytes: Buffer.byteLength(edited),
      sha256: disk.sourceSha256,
      outcomes: ["render", "type", "undo", "redo", "save", "reload", "untouched-source-exact"],
    });
    console.log(JSON.stringify({ event: "corpus_fixture_completed", ...receipts.at(-1) }));
  }
  await ui.click(sourceButton);
  await ui.replace(source, baseline);
  await save(baseline, path);
  await live();
  console.log(
    JSON.stringify({
      event: "journey_completed",
      journey: "markdown-document-corpus",
      fixtures: receipts.length,
    }),
  );
  return { status: "pass", fixtures: receipts };
}
