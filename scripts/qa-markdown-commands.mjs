import {
  evaluateJson,
  key,
  mouseDoubleClick,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Commands must preserve real browser selection, source bytes & shared history through persistence.
const CASES = [
  { name: "bold", button: 'button[aria-label^="Bold ("]', rendered: "strong", first: "**Alpha**" },
  { name: "italic", button: 'button[aria-label^="Italic ("]', rendered: "em", first: "*Alpha*" },
  {
    name: "strike",
    button: 'button[aria-label="Strikethrough"]',
    rendered: "s",
    first: "~~Alpha~~",
  },
  { name: "code", button: 'button[aria-label="Inline code"]', rendered: "code", first: "`Alpha`" },
  {
    name: "highlight",
    button: 'button[aria-label="Highlight"]',
    rendered: "mark",
    first: "==Alpha==",
  },
  { name: "quote", button: 'button[aria-label="Quote"]', rendered: "blockquote", first: "> Alpha" },
  {
    name: "bullet-list",
    button: 'button[aria-label="Bullet list"]',
    rendered: "ul",
    first: "- Alpha",
  },
  {
    name: "ordered-list",
    button: 'button[aria-label="Ordered list"]',
    rendered: "ol",
    first: "1. Alpha",
  },
  {
    name: "task-list",
    button: 'button[aria-label="Task list"]',
    rendered: 'input[type="checkbox"]',
    first: "- [ ] Alpha",
  },
];

CASES.push({
  name: "bold-keyboard-enter",
  button: 'button[aria-label^="Bold ("]',
  keyboard: "Enter",
  rendered: "strong",
  first: "**Alpha**",
});
CASES.push({
  name: "bold-keyboard-space",
  button: 'button[aria-label^="Bold ("]',
  keyboard: " ",
  rendered: "strong",
  first: "**Alpha**",
});
CASES.push({
  name: "bold-backward-selection",
  button: 'button[aria-label^="Bold ("]',
  backward: true,
  rendered: "strong",
  first: "**Alpha**",
});
for (let level = 1; level <= 6; level++) {
  CASES.push({
    name: `heading-${level}`,
    heading: level,
    rendered: `h${level}`,
    first: `${"#".repeat(level)} Alpha`,
  });
}
CASES.push({
  name: "move-block-down",
  button: 'button[aria-label="Move block down"]',
  rendered: "p",
  expected: "Beta café 😀\n\nAlpha\n\nGamma\n",
});
CASES.push({
  name: "move-block-up",
  button: 'button[aria-label="Move block up"]',
  rendered: "p",
  initial: "Beta café 😀\n\nAlpha\n\nGamma\n",
  expected: "Alpha\n\nBeta café 😀\n\nGamma\n",
});

CASES.push({
  name: "move-block-down-keyboard",
  moveKey: "ArrowDown",
  rendered: "p",
  expected: "Beta café 😀\n\nAlpha\n\nGamma\n",
});
CASES.push({
  name: "move-block-up-keyboard",
  moveKey: "ArrowUp",
  rendered: "p",
  initial: "Beta café 😀\n\nAlpha\n\nGamma\n",
  expected: "Alpha\n\nBeta café 😀\n\nGamma\n",
});

CASES.push({
  name: "move-block-first-edge",
  moveKey: "ArrowUp",
  edgeButton: 'button[aria-label="Move block up"]',
  noChange: true,
  rendered: "p",
  expected: "Alpha\n\nBeta café 😀\n\nGamma\n",
});
CASES.push({
  name: "move-block-last-edge",
  moveKey: "ArrowDown",
  edgeButton: 'button[aria-label="Move block down"]',
  noChange: true,
  rendered: "p",
  initial: "Beta café 😀\n\nGamma\n\nAlpha\n",
  expected: "Beta café 😀\n\nGamma\n\nAlpha\n",
});

export async function runMarkdownCommands(cdp, navigate) {
  const ui = workflowActions(cdp);
  const editor = '[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]';
  const source = '[data-vr-pane-state="active"] .cm-content';
  const sourceButton = 'button[aria-label="Show raw Markdown source"]';
  const liveButton = 'button[aria-label="Show live editor"]';
  const original = "Alpha\n\nBeta café 😀\n\nGamma\n";
  const receipts = [];
  await navigate("md");
  await waitFor(
    cdp,
    "Markdown commands document ready",
    `!!document.querySelector('[data-vr-tab-path][aria-selected="true"]')`,
  );
  const path = await evaluateJson(
    cdp,
    "command document path",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const baseline = await evaluateJson(
    cdp,
    "command baseline",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  async function save(expected) {
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "command exact disk bytes",
      `window.__viewrightQaText.read(${JSON.stringify(path)})?.content===${JSON.stringify(expected)}&&!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
    );
  }
  async function live() {
    if (
      await evaluateJson(
        cdp,
        "command source visible",
        `!!document.querySelector(${JSON.stringify(liveButton)})`,
      )
    )
      await ui.click(liveButton);
    await waitFor(
      cdp,
      "command live editor",
      `!!document.querySelector(${JSON.stringify(editor)})`,
    );
  }
  async function replaceSource(text) {
    await live();
    await ui.click(sourceButton);
    await ui.replace(source, text);
    await save(text);
    await live();
  }
  console.log(
    JSON.stringify({ event: "journey_started", journey: "markdown-command-persistence" }),
  );
  const caseFlag = process.argv.indexOf("--case");
  const caseName = caseFlag < 0 ? null : process.argv[caseFlag + 1];
  const fixtures = CASES.filter((fixture) => !caseName || fixture.name.includes(caseName));
  if (!fixtures.length) throw Error(`No workflow fixture matches ${caseName}`);
  for (const fixture of fixtures) {
    const before = fixture.initial ?? original;
    await replaceSource(before);
    const point = await evaluateJson(
      cdp,
      "select command word",
      `(()=>{const p=[...document.querySelectorAll(${JSON.stringify(`${editor} p`)})].find(p=>p.textContent==='Alpha');p.scrollIntoView({block:'center'});const r=p.getBoundingClientRect();return {x:r.left+15,y:r.top+9};})()`,
    );
    await mouseDoubleClick(cdp, point.x, point.y);
    if (fixture.backward) {
      await key(cdp, "End", "End", 35);
      await key(cdp, "Home", "Home", 36, 8);
    }
    await waitFor(
      cdp,
      "real browser word selection",
      `window.getSelection()?.toString()==='Alpha'`,
    );
    if (fixture.edgeButton)
      await waitFor(
        cdp,
        "edge move button disabled",
        `document.querySelector(${JSON.stringify(fixture.edgeButton)})?.disabled === true`,
      );
    if (fixture.edgeButton) {
      await waitFor(
        cdp,
        "edge accessible name differs from tooltip",
        `(()=>{const button=document.querySelector(${JSON.stringify(fixture.edgeButton)});return button?.title&&button.title!==button.getAttribute('aria-label');})()`,
      );
      await ui.click(fixture.edgeButton);
    }
    if (fixture.moveKey) {
      await waitForAnimationFrames(cdp);
      await waitForAnimationFrames(cdp);
      await key(
        cdp,
        fixture.moveKey,
        fixture.moveKey,
        fixture.moveKey === "ArrowDown" ? 40 : 38,
        1,
      );
    } else if (fixture.heading) {
      await ui.click('button[title="Paragraph style"]');
      await ui.button(
        { 1: "Title", 2: "Heading", 3: "Subheading" }[fixture.heading] ??
          `Heading ${fixture.heading}`,
        '[role="menu"]',
      );
    } else if (fixture.keyboard) {
      let focused = false;
      for (let step = 0; step < 50; step++) {
        await key(cdp, "Tab", "Tab", 9, 8);
        focused = await evaluateJson(
          cdp,
          "keyboard toolbar focus",
          `document.activeElement===document.querySelector(${JSON.stringify(fixture.button)})`,
        );
        if (focused) break;
      }
      if (!focused) throw Error(`Keyboard cannot reach ${fixture.name}`);
      await waitFor(
        cdp,
        "keyboard focus preserves selected word",
        `window.getSelection()?.toString()==='Alpha'`,
      );
      const code = fixture.keyboard === " " ? "Space" : "Enter";
      const virtualKey = fixture.keyboard === " " ? 32 : 13;
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: fixture.keyboard,
        code,
        windowsVirtualKeyCode: virtualKey,
        text: fixture.keyboard === " " ? " " : "\r",
      });
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: fixture.keyboard,
        code,
        windowsVirtualKeyCode: virtualKey,
      });
      console.log(
        JSON.stringify({
          event: "command_keyboard_activated",
          name: fixture.name,
          state: await evaluateJson(
            cdp,
            "keyboard command result",
            `({active:document.activeElement?.getAttribute('aria-label'),selection:window.getSelection()?.toString(),html:document.querySelector(${JSON.stringify(editor)})?.innerHTML})`,
          ),
        }),
      );
    } else await ui.click(fixture.button);
    await waitFor(
      cdp,
      `${fixture.name} rendered command`,
      `!!document.querySelector(${JSON.stringify(`${editor} ${fixture.rendered}`)})`,
    );
    if (
      [
        "bold",
        "italic",
        "strike",
        "code",
        "highlight",
        "bold-keyboard-enter",
        "bold-keyboard-space",
        "bold-backward-selection",
      ].includes(fixture.name)
    ) {
      await waitFor(
        cdp,
        "formatting preserves whole selected word",
        `window.getSelection()?.toString()==='Alpha'`,
      );
    }
    const changed = fixture.expected ?? before.replace("Alpha", fixture.first);
    await save(changed);
    if (!fixture.noChange) {
      await ui.shortcut("z", process.platform === "darwin" ? 4 : 2);
      await save(before);
      if (
        [
          "bold",
          "italic",
          "strike",
          "code",
          "highlight",
          "bold-keyboard-enter",
          "bold-keyboard-space",
          "bold-backward-selection",
        ].includes(fixture.name)
      ) {
        await waitFor(
          cdp,
          "undo preserves whole selected word",
          `window.getSelection()?.toString()==='Alpha'`,
        );
      }
      await ui.shortcut("z", process.platform === "darwin" ? 12 : 10);
      await save(changed);
      if (
        [
          "bold",
          "italic",
          "strike",
          "code",
          "highlight",
          "bold-keyboard-enter",
          "bold-keyboard-space",
          "bold-backward-selection",
        ].includes(fixture.name)
      ) {
        await waitFor(
          cdp,
          "redo preserves whole selected word",
          `window.getSelection()?.toString()==='Alpha'`,
        );
      }
    }
    await navigate("md");
    await live();
    await waitFor(
      cdp,
      `${fixture.name} reopens rendered`,
      `!!document.querySelector(${JSON.stringify(`${editor} ${fixture.rendered}`)})`,
    );
    const disk = await evaluateJson(
      cdp,
      "command persisted SHA",
      `window.__viewrightQaText.read(${JSON.stringify(path)})`,
    );
    if (disk.content !== changed || !disk.sourceSha256)
      throw Error(`Command persistence changed ${fixture.name}`);
    const receipt = {
      name: fixture.name,
      status: "pass",
      sha256: disk.sourceSha256,
      outcomes: fixture.noChange
        ? [
            "native-selection",
            "disabled-edge-control",
            "keyboard-no-change",
            "save",
            "reload",
            "neighbor-exact",
          ]
        : [
            "native-selection",
            "toolbar-command",
            "render",
            "undo",
            "redo",
            "save",
            "reload",
            "neighbor-exact",
          ],
    };
    receipts.push(receipt);
    console.log(JSON.stringify({ event: "command_fixture_completed", ...receipt }));
  }
  await replaceSource(baseline);
  await key(cdp, "Escape", "Escape", 27);
  console.log(
    JSON.stringify({
      event: "journey_completed",
      journey: "markdown-command-persistence",
      fixtures: receipts.length,
    }),
  );
  return { status: "pass", fixtures: receipts };
}
