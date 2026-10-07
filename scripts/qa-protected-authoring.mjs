import {
  evaluateJson,
  mouseMove,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const fixtures = [
  {
    kind: "code-raw-fallback",
    block: "    first\n      second",
    field: '[data-testid="md-code-content"]',
    draft: "edited\n  second",
    expected: "    edited\n      second",
    cancel: '[data-testid="md-code-cancel"]',
    done: '[data-testid="md-code-done"]',
  },
  {
    kind: "math",
    block: "$$x + y$$",
    field: '[data-testid="md-math-value"]',
    draft: "x + 1",
    expected: "$$x + 1$$\n",
    cancel: '[data-testid="md-math-cancel"]',
    done: '[data-testid="md-math-done"]',
  },
  {
    kind: "mermaid",
    block: "```mermaid\nflowchart LR\n A --> B\n```",
    field: '[data-testid="md-mermaid-content"]',
    draft: "flowchart LR\n A --> C",
    expected: "```mermaid\nflowchart LR\n A --> C\n```\n",
    cancel: '[data-testid="md-mermaid-cancel"]',
    done: '[data-testid="md-mermaid-done"]',
  },
];

export async function runProtectedAuthoring(cdp, navigate) {
  const ui = workflowActions(cdp);
  const source = '[data-vr-pane-state="active"] .cm-content';
  const live = 'button[aria-label="Show live editor"]';
  const raw = 'button[aria-label="Show raw Markdown source"]';
  console.log(JSON.stringify({ event: "journey_started", journey: "protected-authoring" }));
  await navigate("md");
  await waitFor(
    cdp,
    "selected document ready",
    `!!document.querySelector('[data-vr-tab-path][aria-selected="true"]')`,
  );
  const path = await evaluateJson(
    cdp,
    "protected corpus path",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const baseline = await evaluateJson(
    cdp,
    "protected baseline",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  async function showLive() {
    if (await evaluateJson(cdp, "source open", `!!document.querySelector(${JSON.stringify(live)})`))
      await ui.click(live);
    await waitFor(
      cdp,
      "live Markdown",
      `!!document.querySelector('[aria-label="Markdown Hybrid editor"]')`,
    );
  }
  async function save(expected) {
    await ui.shortcut("s");
    try {
      await waitFor(
        cdp,
        "protected exact disk bytes",
        `window.__viewrightQaText.read(${JSON.stringify(path)}).content===${JSON.stringify(expected)} && !document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
        8000,
      );
    } catch (error) {
      throw Error(
        `${error.message}: ${JSON.stringify(await evaluateJson(cdp, "protected disk diff", `({expected:${JSON.stringify(expected)},disk:window.__viewrightQaText.read(${JSON.stringify(path)}),text:document.body.innerText.slice(-1000)})`))}`,
      );
    }
  }
  async function open(kind) {
    const selector = `[data-vr-protected-preview="${kind}"]`;
    await waitFor(
      cdp,
      "protected preview",
      `!!document.querySelector(${JSON.stringify(selector)})`,
    );
    const p = await evaluateJson(
      cdp,
      "protected hover",
      `(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`,
    );
    await mouseMove(cdp, p.x, p.y);
    await waitForAnimationFrames(cdp, "protected hover", 3);
    await ui.click(`${selector} button[title^="Edit"]`);
  }
  const receipts = [];
  for (const f of fixtures) {
    await showLive();
    await ui.click(raw);
    const original = `# Protected corpus\n\n${f.block}\n\nUntouched café 😀.\n`;
    await ui.replace(source, original);
    await save(original);
    await showLive();
    await open(f.kind);
    await ui.replace(f.field, f.draft);
    await ui.click(f.cancel);
    await waitFor(
      cdp,
      "Cancel removes draft field",
      `!document.querySelector(${JSON.stringify(f.field)})`,
    );
    await save(original);
    await open(f.kind);
    await ui.replace(f.field, f.draft);
    await ui.click(f.done);
    await waitFor(
      cdp,
      "Done removes draft field",
      `!document.querySelector(${JSON.stringify(f.field)})`,
    );
    // Source ranges exclude final separator newline. Serializer may own one newline itself.
    const edited = original.replace(f.block, () =>
      f.kind === "mermaid" || f.kind === "math" ? f.expected.replace(/\n$/, "") : f.expected,
    );
    await save(edited);
    await ui.click(raw);
    await ui.click(source);
    await ui.shortcut("z", process.platform === "darwin" ? 4 : 2);
    await save(original);
    await ui.shortcut("z", process.platform === "darwin" ? 12 : 10);
    await save(edited);
    await navigate("md");
    await showLive();
    await waitFor(
      cdp,
      "reopened protected preview",
      `!!document.querySelector('[data-vr-protected-preview="${f.kind}"]')`,
    );
    const disk = await evaluateJson(
      cdp,
      "protected saved SHA",
      `window.__viewrightQaText.read(${JSON.stringify(path)})`,
    );
    if (disk.content !== edited) throw Error("Protected reload lost bytes");
    receipts.push({
      kind: f.kind,
      status: "pass",
      sha256: disk.sourceSha256,
      outcomes: ["cancel-no-write", "done", "undo", "redo", "save", "reload", "sibling-byte-exact"],
    });
    console.log(JSON.stringify({ event: "protected_fixture_completed", ...receipts.at(-1) }));
  }
  await ui.click(raw);
  await ui.replace(source, baseline);
  await save(baseline);
  await showLive();
  console.log(
    JSON.stringify({
      event: "journey_completed",
      journey: "protected-authoring",
      fixtures: receipts.length,
    }),
  );
  return { status: "pass", fixtures: receipts };
}
