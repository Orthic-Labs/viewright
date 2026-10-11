import {
  evaluate,
  evaluateJson,
  key,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import {
  MIXED,
  STRUCTURAL_EDITS,
  HEADINGS,
  HEADING_EDITS,
  DEFS,
  DEFINITION_EDITS,
} from "./qa-source-map-fixtures.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

// Browser input drives every edit; compiled-app observer exposes read-only comparison data.
export async function runSourceMap(cdp, navigate) {
  const ui = workflowActions(cdp);
  const source = '[data-vr-pane-state="active"] .cm-content';
  const rawToggle = 'button[aria-label="Show raw Markdown source"]';
  const commandModifier = process.platform === "darwin" ? 4 : 2;
  await navigate("md");
  await waitFor(
    cdp,
    "source-map app ready",
    `!!document.querySelector('button[aria-label="Show raw Markdown source"]')`,
  );
  const path = await evaluateJson(
    cdp,
    "source-map path",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const original = await evaluateJson(
    cdp,
    "source-map original",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  const typingBefore =
    "# Heading\n\nAlpha paragraph\n\n- first\n- second\n\n> quoted\n\n| A | B |\n| --- | --- |\n| one | two |\n\nTail neighbor\n";
  let currentFixture = null;
  // Read-only probes. Each is a boolean expression that `until` and `waitFor` poll.
  const coreIs = (value) =>
    `window.__viewrightQaMarkdown?.snapshot(${JSON.stringify(path)})?.logicalSource===${JSON.stringify(value)}`;
  const caretIs = (from, to) =>
    `(()=>{const s=window.__viewrightQaMarkdown?.sourceSelection();return !!s&&s.anchor===${from}&&s.head===${to};})()`;
  const focused = `document.activeElement===document.querySelector(${JSON.stringify(source)})`;
  const mounted = `!!document.querySelector(${JSON.stringify(source)})`;
  const liveMode = `!!document.querySelector(${JSON.stringify(rawToggle)})`;
  async function inspect(expected) {
    try {
      await waitFor(
        cdp,
        "source-map exact core",
        `window.__viewrightQaMarkdown?.snapshot(${JSON.stringify(path)})?.logicalSource===${JSON.stringify(expected)}`,
      );
    } catch (error) {
      const actual = await evaluateJson(
        cdp,
        "source-map actual core",
        `window.__viewrightQaMarkdown?.snapshot(${JSON.stringify(path)})?.logicalSource ?? null`,
      ).catch(() => null);
      throw Error(
        `${error.message}: ${JSON.stringify({ fixture: currentFixture, expected, actual })}`,
      );
    }
    const result = await evaluateJson(
      cdp,
      "incremental map matches fresh full parse",
      `(()=>{
      const api=window.__viewrightQaMarkdown, snapshot=api.snapshot(${JSON.stringify(path)}), fresh=api.freshMap(${JSON.stringify(path)});
      function structure(map){const indexes=new Map(map.nodes.map((n,i)=>[n.id,i]));return {logicalSource:map.logicalSource,topLevelStartIndex:map.topLevelStartIndex,nodes:map.nodes.map(({id,parentId,...n})=>({...n,parent:parentId===null?-1:indexes.get(parentId)}))};}
      const actual=structure(snapshot.sourceMap), expected=structure(fresh);const firstDifference=actual.nodes.findIndex((n,i)=>JSON.stringify(n)!==JSON.stringify(expected.nodes[i]));
      return {difference:firstDifference<0?null:{index:firstDifference,actual:actual.nodes[firstDifference],expected:expected.nodes[firstDifference]},matches:JSON.stringify(actual)===JSON.stringify(expected),unique:new Set(snapshot.sourceMap.nodes.map(n=>n.id)).size===snapshot.sourceMap.nodes.length,revision:snapshot.revision,nodes:snapshot.sourceMap.nodes};
    })()`,
    );
    if (!result.matches || !result.unique)
      throw Error(`Source-map oracle mismatch: ${JSON.stringify(result)}`);
    return result;
  }
  // Acts only while `ready` is false, then waits for it. A failed attempt repeats only while
  // `repeatWhile` still proves the action had no effect. Idempotent actions keep the default.
  async function until(label, ready, act, repeatWhile = "true") {
    for (let attempt = 1; ; attempt++) {
      if (await evaluate(cdp, label, `Boolean(${ready})`)) return;
      if (attempt > 1)
        console.log(JSON.stringify({ event: "source_map_action_retry", label, attempt }));
      await act();
      try {
        await waitFor(cdp, label, ready, 6_000);
        return;
      } catch (error) {
        // The action may land just after this wait's deadline. Re-read the condition before judging.
        if (await evaluate(cdp, label, `Boolean(${ready})`)) return;
        const untouched = await evaluate(cdp, label, `Boolean(${repeatWhile})`);
        if (attempt >= 3 || !untouched) throw error;
      }
    }
  }
  // Source mode is ready once its editor is mounted. The raw toggle is pressed only while the
  // page still shows live mode, so a repeat cannot switch back.
  async function enterSource() {
    await until("source editor mounted", mounted, async () => {
      if (await evaluate(cdp, "source-map live mode", liveMode)) await ui.click(rawToggle);
    });
  }
  // Absolute caret placement: select all, then walk from the document start. Repeating it changes
  // no text.
  async function placeCaret(from, to, length) {
    await cdp.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "a",
      code: "KeyA",
      modifiers: commandModifier,
      commands: ["selectAll"],
    });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA" });
    if (from === length) await key(cdp, "ArrowRight", "ArrowRight", 39);
    else {
      await key(cdp, "ArrowLeft", "ArrowLeft", 37);
      for (let i = 0; i < from; i++) await key(cdp, "ArrowRight", "ArrowRight", 39);
    }
    for (let i = from; i < to; i++) await key(cdp, "ArrowRight", "ArrowRight", 39, 8);
  }
  const typingEdits = [
    { token: "Alpha", insert: " revised" },
    { token: "first", insert: " item" },
    { token: "quoted", insert: " passage" },
    { token: "Heading", insert: " title" },
    { token: "two", insert: " cells" },
  ];
  const fixtureFlag = process.argv.indexOf("--case");
  const filter = fixtureFlag < 0 ? null : process.argv[fixtureFlag + 1];
  const fixtures = [
    { name: "stateful-typing", before: typingBefore, edits: typingEdits },
    ...STRUCTURAL_EDITS.map(([name, from, to, insert]) => ({
      name,
      before: MIXED,
      edits: [{ from, to, insert }],
    })),
    ...HEADING_EDITS.map(([name, from, to, insert]) => ({
      name: `heading: ${name}`,
      before: HEADINGS,
      edits: [{ from, to, insert }],
    })),
    ...DEFINITION_EDITS.map(([name, from, to, insert]) => ({
      name: `definition: ${name}`,
      before: DEFS,
      edits: [{ from, to, insert }],
    })),
    {
      name: "hidden-list-heading collision",
      before: "# Alpha\n\n- # Beta\n- item\n\npara\n\n# Gamma\n",
      edits: [{ from: 26, to: 26, insert: "# Beta\n\n" }],
      headingIds: ["alpha", "beta-1", "gamma"],
    },
  ].filter((f) => !filter || f.name.includes(filter));
  if (!fixtures.length) throw Error(`No source-map fixture matches ${filter}`);
  const receipts = [];
  for (const fixture of fixtures) {
    currentFixture = fixture.name;
    await enterSource();
    await until("source document replaced", coreIs(fixture.before), () =>
      ui.replace(source, fixture.before),
    );
    await ui.shortcut("s");
    // The setup save must land before the first keystroke, so a late save cannot overwrite the edit.
    await waitFor(
      cdp,
      "source-map setup saved bytes",
      `window.__viewrightQaText.read(${JSON.stringify(path)})?.content===${JSON.stringify(fixture.before)}`,
    );
    await waitForAnimationFrames(cdp, "source-map setup settled", 3);
    let text = fixture.before;
    await inspect(text);
    const edits = fixture.edits;
    for (const edit of edits) {
      await sleep(800); // Deliberate pauses keep each workflow edit independently undoable.
      const previous = await inspect(text),
        offset = edit.from ?? text.indexOf(edit.token) + edit.token.length;
      const end = edit.to ?? offset;
      const base = text.slice(0, offset) + text.slice(end);
      const expected = text.slice(0, offset) + edit.insert + text.slice(end);
      await until("source editor focused", focused, () => ui.click(source));
      console.log(JSON.stringify({ event: "source_map_position", offset }));
      await until("source caret placed", caretIs(offset, end), () =>
        placeCaret(offset, end, text.length),
      );
      const selection = await evaluateJson(
        cdp,
        "native source cursor",
        "window.__viewrightQaMarkdown.sourceSelection()",
      );
      console.log(JSON.stringify({ event: "source_map_native_selection", selection, offset, end }));
      if (selection.anchor !== offset || selection.head !== end)
        throw Error(
          `Native cursor mismatch ${JSON.stringify(selection)} expected ${offset}:${end}`,
        );
      if (end > offset) {
        const selected = await evaluateJson(
          cdp,
          "native source selection",
          "window.getSelection().toString()",
        );
        if (selected !== text.slice(offset, end))
          throw Error(
            `Native selection mismatch: ${JSON.stringify({ selected, expected: text.slice(offset, end) })}`,
          );
        // Backspace may repeat only while the document still holds the pre-delete text.
        await until(
          "source selection deleted",
          coreIs(base),
          () => key(cdp, "Backspace", "Backspace", 8),
          coreIs(text),
        );
      }
      await waitForAnimationFrames(cdp, "source cursor DOM settled", 4);
      if (edit.insert) {
        await until("source caret before insert", caretIs(offset, offset), () =>
          placeCaret(offset, offset, base.length),
        );
        const typeInsert = async () => {
          let payload = edit.insert;
          if (offset === text.length) {
            while (payload.startsWith("\n")) {
              await cdp.send("Input.dispatchKeyEvent", {
                type: "keyDown",
                key: "Enter",
                code: "Enter",
                windowsVirtualKeyCode: 13,
                text: "\r",
              });
              await cdp.send("Input.dispatchKeyEvent", {
                type: "keyUp",
                key: "Enter",
                code: "Enter",
                windowsVirtualKeyCode: 13,
              });
              payload = payload.slice(1);
            }
          }
          const trailingNewline = payload.endsWith("\n");
          await cdp.send("Input.insertText", {
            text: payload + (trailingNewline ? "" : ""),
          });
          if (trailingNewline) await key(cdp, "Backspace", "Backspace", 8);
        };
        // A lost insert leaves the document at `base`, so it may be typed again. Any partial
        // result fails instead of being retyped on top of itself.
        await until("source insert applied", coreIs(expected), typeInsert, coreIs(base));
      }
      const oldText = text;
      text = expected;
      const next = await inspect(text);
      if (
        fixture.headingIds &&
        JSON.stringify(next.nodes.filter((n) => n.kind === "heading").map((n) => n.headingId)) !==
          JSON.stringify(fixture.headingIds)
      )
        throw Error("Hidden list heading did not consume its slug");
      const counts = new Map();
      const fingerprint = (node) => `${node.kind}\0${node.rawHash}\0${node.semanticKey}`;
      for (const node of [...previous.nodes, ...next.nodes])
        counts.set(fingerprint(node), (counts.get(fingerprint(node)) ?? 0) + 1);
      const delta = edit.insert.length - (end - offset);
      for (const node of previous.nodes) {
        if (node.parentId !== null || (node.range.to >= offset && node.range.from <= end)) continue;
        const mappedFrom = node.range.from + (node.range.from > end ? delta : 0);
        const candidate = next.nodes.find(
          (n) =>
            n.parentId === null &&
            n.range.from === mappedFrom &&
            fingerprint(n) === fingerprint(node),
        );
        if (!candidate || counts.get(fingerprint(node)) > 2) continue;
        if (candidate.id !== node.id) throw Error(`Unaffected ${node.kind} block lost identity`);
        const descendants = (nodes, parent) => {
          const result = [];
          for (const n of nodes)
            if (n.parentId === parent) {
              result.push(n, ...descendants(nodes, n.id));
            }
          return result;
        };
        const oldChildren = descendants(previous.nodes, node.id),
          newChildren = descendants(next.nodes, candidate.id);
        if (
          oldChildren.length === newChildren.length &&
          oldChildren.every(
            (n, i) =>
              fingerprint(n) === fingerprint(newChildren[i]) && counts.get(fingerprint(n)) <= 2,
          )
        ) {
          if (oldChildren.some((n, i) => n.id !== newChildren[i].id))
            throw Error("Unaffected nested node lost identity");
        }
      }
      if (fixture.name === "Enter mid-paragraph") {
        const affected = previous.nodes.find(
          (n) => n.parentId === null && n.range.from <= offset && n.range.to >= end,
        );
        if (!affected) throw Error("Split paragraph was not mapped");
        const survivors = new Set(next.nodes.map((n) => n.id));
        if (
          previous.nodes.some(
            (n) =>
              !survivors.has(n.id) &&
              (n.range.from < affected.range.from || n.range.to > affected.range.to),
          )
        )
          throw Error("Paragraph split changed an outside node identity");
      }
      // Undo may repeat only while the edit is still applied. Redo may repeat only while it is undone.
      await until(
        "source undo applied",
        coreIs(oldText),
        () => ui.shortcut("z", commandModifier),
        coreIs(text),
      );
      await inspect(oldText);
      await until("source redo applied", coreIs(text), () => ui.redo(), coreIs(oldText));
      await inspect(text);
      await ui.shortcut("s");
      await waitFor(
        cdp,
        "source-map saved bytes",
        `window.__viewrightQaText.read(${JSON.stringify(path)}).content===${JSON.stringify(text)}`,
      );
    }
    const oldOrigin = await evaluateJson(
      cdp,
      "source-map navigation identity",
      "performance.timeOrigin",
    );
    await navigate("md");
    await waitFor(
      cdp,
      "source-map fresh browsing context",
      `performance.timeOrigin!==${oldOrigin}`,
    );
    await inspect(text);
    await waitForAnimationFrames(cdp, "source-map reload", 3);
    receipts.push({ name: fixture.name, status: "pass", edits: edits.length });
    console.log(JSON.stringify({ event: "source_map_fixture_completed", ...receipts.at(-1) }));
  }
  await enterSource();
  await until("source document restored", coreIs(original), () => ui.replace(source, original));
  await ui.shortcut("s");
  await waitFor(
    cdp,
    "source-map restored",
    `window.__viewrightQaText.read(${JSON.stringify(path)})?.content===${JSON.stringify(original)}`,
  );
  return {
    status: "pass",
    fixtures: receipts,
    outcomes: [
      "native-source-input",
      "incremental-full-map-equivalence",
      "unique-node-identities",
      "downstream-identity",
      "undo",
      "redo",
      "exact-save",
      "reload",
      "restore",
    ],
  };
}
