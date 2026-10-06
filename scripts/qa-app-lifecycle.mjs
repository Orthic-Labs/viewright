import { evaluateJson, waitFor } from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";
const ACTIVE = '[data-vr-pane-state="active"]';
const DIRTY = `!!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`;
const sourceExpr = `(()=>{const el=[...document.querySelectorAll('${ACTIVE} .cm-content')].find(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;});return el?[...el.querySelectorAll('.cm-line')].map(e=>e.textContent).join(String.fromCharCode(10)):null;})()`;
export async function runAppLifecycle(cdp, navigate, { restoreMarkdown = true } = {}) {
  const ui = workflowActions(cdp);
  await navigate("txt");
  const path = () =>
    evaluateJson(
      cdp,
      "active document path",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath`,
    );
  const drafts = [];
  for (const [index, body] of [
    "Session one\n\ncafé 😀",
    "Session two\n\nsecond body\n",
  ].entries()) {
    if (index === 0) {
      await ui.button("New", "aside");
      await ui.button("New text");
    } else await ui.shortcut("n");
    await waitFor(
      cdp,
      "new text document",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath.startsWith('untitled:')&&!!document.querySelector('${ACTIVE} .cm-content')`,
    );
    const p = await path();
    await ui.replace(`${ACTIVE} .cm-content`, body);
    await waitFor(
      cdp,
      "exact local draft persisted",
      `localStorage.getItem(${JSON.stringify("vr.draft.")}+${JSON.stringify(p)})===${JSON.stringify(body)}&&${DIRTY}`,
    );
    const label = await evaluateJson(
      cdp,
      "live draft title",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]').innerText`,
    );
    if (!label.includes(index ? "Session two" : "Session one"))
      throw Error(`Draft title not live: ${label}`);
    drafts.push({ path: p, body, label });
  }
  await waitFor(
    cdp,
    "active session persisted",
    `localStorage.getItem('vr.session.active')===${JSON.stringify(drafts[1].path)}`,
  );
  const emptyUrl = await evaluateJson(
    cdp,
    "session-only launch URL",
    `(()=>{const u=new URL(location.href);u.searchParams.set('doc','empty');return u.toString();})()`,
  );
  const removeDialogHandler = cdp.on("Page.javascriptDialogOpening", ({ type }) => {
    if (type === "beforeunload")
      void cdp
        .send("Page.handleJavaScriptDialog", { accept: true })
        .catch((error) =>
          console.log(JSON.stringify({ event: "qa_unload_dialog_failed", message: String(error) })),
        );
  });
  try {
    await cdp.send("Page.navigate", { url: emptyUrl });
  } finally {
    removeDialogHandler();
  }
  await waitFor(
    cdp,
    "saved active draft restores",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(drafts[1].path)}&&${sourceExpr}===${JSON.stringify(drafts[1].body)}&&${DIRTY}`,
  );
  for (const d of drafts) {
    await ui.click(`[data-vr-tab-path="${d.path}"]`);
    await waitFor(
      cdp,
      "restored draft bytes & dirty state",
      `${sourceExpr}===${JSON.stringify(d.body)}&&${DIRTY}`,
    );
  }
  await ui.button("New", "aside");
  await ui.button("New Markdown");
  await waitFor(
    cdp,
    "new Markdown rendered editor",
    `!!document.querySelector('${ACTIVE} [aria-label="Markdown Hybrid editor"]')`,
  );
  await ui.click('button[aria-label="Show raw Markdown source"]');
  const markdown = "# Session notebook\n\nPersisted café 😀\n";
  await ui.replace(`${ACTIVE} .cm-content`, markdown);
  await ui.click('button[aria-label="Show live editor"]');
  await waitFor(
    cdp,
    "new Markdown heading rendered",
    `document.querySelector('${ACTIVE} h1')?.textContent==='Session notebook'`,
  );
  if (restoreMarkdown) {
    const markdownPath = await path();
    await waitFor(
      cdp,
      "Markdown draft & active session persisted",
      `localStorage.getItem('vr.session.active')===${JSON.stringify(markdownPath)}&&localStorage.getItem('vr.draft.'+${JSON.stringify(markdownPath)})===${JSON.stringify(markdown)}`,
    );
    const remove = cdp.on("Page.javascriptDialogOpening", ({ type }) => {
      if (type === "beforeunload") void cdp.send("Page.handleJavaScriptDialog", { accept: true });
    });
    try {
      await cdp.send("Page.navigate", { url: emptyUrl });
    } finally {
      remove();
    }
    await waitFor(
      cdp,
      "untitled Markdown restores its rendered format & exact draft",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(markdownPath)}&&document.querySelector('${ACTIVE} h1')?.textContent==='Session notebook'&&window.__viewrightQaMarkdown.snapshot(${JSON.stringify(markdownPath)})?.logicalSource===${JSON.stringify(markdown)}&&${DIRTY}`,
    );
  }
  await waitFor(
    cdp,
    "narrow status hides counts",
    `document.querySelector('[data-vr-stats]')?.getBoundingClientRect().width===0&&document.querySelector('[data-vr-stats]')?.textContent==='6 words'&&document.querySelector('[data-vr-doc-status]')?.innerText.includes('Save')`,
  );
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await waitFor(
    cdp,
    "live Markdown word count",
    `document.querySelector('[data-vr-doc-status]')?.innerText.includes('6 words')`,
  );
  await ui.button("6 words", "[data-vr-doc-status]");
  await waitFor(
    cdp,
    "live Markdown character count",
    `document.querySelector('[data-vr-doc-status]')?.innerText.includes('38 chars')`,
  );
  await ui.button("38 chars", "[data-vr-doc-status]");
  await waitFor(
    cdp,
    "live reading time",
    `document.querySelector('[data-vr-doc-status]')?.innerText.includes('~1 min read')`,
  );
  await ui.button("~1 min read", "[data-vr-doc-status]");
  await ui.shortcut("s");
  await waitFor(
    cdp,
    "new Markdown saved via Save As",
    `(()=>{const p=document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath;return p&&!p.startsWith('untitled:')&&window.__viewrightQaText.read(p)?.content===${JSON.stringify(markdown)}&&!(${DIRTY});})()`,
  );
  const savedPath = await path();
  if (!savedPath.endsWith(".md")) throw Error(`Markdown save extension lost: ${savedPath}`);
  await ui.shortcut("w");
  await waitFor(
    cdp,
    "saved Markdown tab closed",
    `![...document.querySelectorAll('[data-vr-tab-path]')].some(e=>e.dataset.vrTabPath===${JSON.stringify(savedPath)})`,
  );
  await ui.shortcut("t", 10);
  await waitFor(
    cdp,
    "saved Markdown fresh reopen",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(savedPath)}&&document.querySelector('${ACTIVE} h1')?.textContent==='Session notebook'&&!(${DIRTY})`,
  );
  await ui.click('button[aria-label="Show raw Markdown source"]');
  await waitFor(
    cdp,
    "reopened Markdown exact bytes",
    `${sourceExpr}===${JSON.stringify(markdown)}&&!(${DIRTY})`,
  );
  await ui.click('button[aria-label="Show live editor"]');
  await ui.button("New", "aside");
  await ui.button("Open file…");
  const openedPath = "D:\\ViewRight QA\\source-notes.md";
  async function openedSource() {
    await waitFor(
      cdp,
      "brokered file active",
      `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(openedPath)}`,
    );
    if (
      !(await evaluateJson(
        cdp,
        "brokered source view",
        `!!document.querySelector('${ACTIVE} .cm-content')`,
      ))
    )
      await ui.click('button[aria-label="Show raw Markdown source"]');
  }
  await openedSource();
  await waitFor(
    cdp,
    "brokered Markdown source route",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(openedPath)}&&${sourceExpr}.startsWith('# Source editor QA')&&window.__viewrightQaText.read(${JSON.stringify(openedPath)})?.content===window.__viewrightQaMarkdown?.snapshot(${JSON.stringify(openedPath)})?.logicalSource`,
  );
  await ui.shortcut("w");
  await waitFor(
    cdp,
    "brokered file closed",
    `![...document.querySelectorAll('[data-vr-tab-path]')].some(e=>e.dataset.vrTabPath===${JSON.stringify(openedPath)})`,
  );
  await ui.shortcut("o");
  await openedSource();
  await waitFor(
    cdp,
    "keyboard brokered Markdown route",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(openedPath)}&&${sourceExpr}.startsWith('# Source editor QA')&&window.__viewrightQaText.read(${JSON.stringify(openedPath)})?.content===window.__viewrightQaMarkdown?.snapshot(${JSON.stringify(openedPath)})?.logicalSource`,
  );
  for (const d of drafts) {
    await ui.click(`[data-vr-tab-path="${d.path}"]`);
    await ui.shortcut("w");
    await waitFor(
      cdp,
      "discard fixture draft prompt",
      `!!document.querySelector('[role="alertdialog"][aria-label="Save changes?"]')`,
    );
    await ui.button("Don't save", '[role="alertdialog"]');
    await waitFor(
      cdp,
      "fixture draft closed",
      `![...document.querySelectorAll('[data-vr-tab-path]')].some(e=>e.dataset.vrTabPath===${JSON.stringify(d.path)})`,
    );
  }
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  const receipt = {
    status: "pass",
    drafts,
    savedPath,
    outcomes: [
      "new-text-menu",
      "native-new-shortcut",
      "live-title",
      "draft-persistence",
      "active-session-restore",
      "exact-dirty-draft-restore",
      "new-markdown-menu",
      "rendered-heading",
      ...(restoreMarkdown ? ["untitled-markdown-format-restoration"] : []),
      "save-as",
      "fresh-saved-reopen",
      "word-character-reading-stats",
      "brokered-open-menu",
      "brokered-open-shortcut",
    ],
  };
  console.log(JSON.stringify({ event: "app_lifecycle_workflow_completed", ...receipt }));
  return receipt;
}
