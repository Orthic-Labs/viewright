import {
  evaluateJson,
  key,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const BASE_ROWS = [
  ["A", "B"],
  ["one", "two"],
  ["three", "four"],
];
const CASES = [
  {
    name: "row-before",
    menu: "Row",
    action: "Insert above",
    rows: [BASE_ROWS[0], ["", ""], ...BASE_ROWS.slice(1)],
  },
  {
    name: "row-after",
    menu: "Row",
    action: "Insert below",
    rows: [...BASE_ROWS.slice(0, 2), ["", ""], BASE_ROWS[2]],
  },
  { name: "row-delete", menu: "Row", action: "Delete row", rows: [BASE_ROWS[0], BASE_ROWS[2]] },
  {
    name: "column-before",
    menu: "Column",
    action: "Insert before",
    rows: BASE_ROWS.map((row) => ["", ...row]),
  },
  {
    name: "column-after",
    menu: "Column",
    action: "Insert after",
    rows: BASE_ROWS.map((row) => [row[0], "", row[1]]),
  },
  {
    name: "column-delete",
    menu: "Column",
    action: "Delete column",
    rows: BASE_ROWS.map((row) => [row[1]]),
  },
  { name: "align-left", menu: "Align", action: "Left", rows: BASE_ROWS, alignment: "left" },
  { name: "align-center", menu: "Align", action: "Center", rows: BASE_ROWS, alignment: "center" },
  { name: "align-right", menu: "Align", action: "Right", rows: BASE_ROWS, alignment: "right" },
  { name: "table-delete", menu: "Table", action: "Delete table", rows: [] },
];

CASES.push({
  name: "tab-appends-row",
  key: "Tab",
  cell: "tbody tr:last-child td:last-child",
  rows: [...BASE_ROWS, ["", ""]],
});

CASES.push({
  name: "row-before-keyboard",
  cell: "tbody tr:first-child th:first-child",
  menu: "Row",
  action: "Insert above",
  keyboard: true,
  rows: [["", ""], ...BASE_ROWS],
});
CASES.push({
  name: "row-before-keyboard-space",
  cell: "tbody tr:first-child th:first-child",
  menu: "Row",
  action: "Insert above",
  keyboard: true,
  space: true,
  rows: [["", ""], ...BASE_ROWS],
});
CASES.push({
  name: "exact-source-range",
  menu: "Table",
  action: "Open exact table source",
  sourceRange: true,
  noChange: true,
  rows: BASE_ROWS,
});

function tableDocument(rows, alignment = rows[0].map(() => null)) {
  const lines = rows.map((row) => `| ${row.join(" | ")} |`);
  lines.splice(
    1,
    0,
    `| ${alignment.map((value) => (value === "left" ? ":---" : value === "right" ? "---:" : value === "center" ? ":---:" : "---")).join(" | ")} |`,
  );
  return `Before neighbor café 😀\n\n${lines.join("\n")}\n\nAfter neighbor untouched\n`;
}
CASES.push(
  {
    name: "alignment-vector-insert",
    menu: "Column",
    action: "Insert after",
    rows: BASE_ROWS.map((row) => [row[0], "", row[1]]),
    alignment: ["left", null, "right"],
    initialAlignment: ["left", "right"],
    initial: tableDocument(BASE_ROWS, ["left", "right"]),
    exactSource: true,
  },
  {
    name: "alignment-vector-delete",
    menu: "Column",
    action: "Delete column",
    rows: BASE_ROWS.map((row) => [row[1]]),
    alignment: ["right"],
    initialAlignment: ["left", "right"],
    initial: tableDocument(BASE_ROWS, ["left", "right"]),
    exactSource: true,
  },
);
for (const spec of [
  {
    name: "minimum-row-boundary",
    menu: "Row",
    action: "Delete row",
    initialRows: [["A"], ["one"]],
    reason: "Cannot delete row: table has minimum rows",
  },
  {
    name: "minimum-column-boundary",
    menu: "Column",
    action: "Delete column",
    initialRows: [["A"], ["one"]],
    reason: "Cannot delete column: table has minimum columns",
  },
  {
    name: "maximum-row-boundary",
    menu: "Row",
    action: "Insert above",
    initialRows: Array.from({ length: 200 }, (_, r) => [`r${r}a`, `r${r}b`]),
    reason: "Cannot add row: maximum rows reached",
  },
  {
    name: "maximum-column-boundary",
    menu: "Column",
    action: "Insert before",
    initialRows: Array.from({ length: 3 }, (_, r) =>
      Array.from({ length: 50 }, (_, c) => `r${r}c${c}`),
    ),
    reason: "Cannot add column: maximum columns reached",
  },
])
  CASES.push({
    ...spec,
    rows: spec.initialRows,
    initial: tableDocument(spec.initialRows),
    noChange: true,
  });

export async function runMarkdownTables(cdp, navigate) {
  const ui = workflowActions(cdp);
  const editor = '[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]';
  const source = '[data-vr-pane-state="active"] .cm-content';
  const defaultBefore =
    "Before neighbor café 😀\n\n| A | B |\n| --- | --- |\n| one | two |\n| three | four |\n\nAfter neighbor untouched\n";
  await navigate("md");
  await waitFor(cdp, "table document ready", `!!document.querySelector(${JSON.stringify(editor)})`);
  const path = await evaluateJson(
    cdp,
    "table document path",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const baseline = await evaluateJson(
    cdp,
    "table baseline",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  async function enter() {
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
  }
  async function live() {
    if (
      await evaluateJson(
        cdp,
        "table source open",
        `!!document.querySelector('button[aria-label="Show live editor"]')`,
      )
    )
      await ui.click('button[aria-label="Show live editor"]');
    await waitFor(cdp, "table live editor", `!!document.querySelector(${JSON.stringify(editor)})`);
  }
  async function save(expected) {
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "table disk source",
      `window.__viewrightQaText.read(${JSON.stringify(path)})?.content===${JSON.stringify(expected)}&&!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
    );
  }
  async function rows(expected, alignment) {
    await waitFor(
      cdp,
      "table exact rendered cells",
      `(()=>{const root=document.querySelector(${JSON.stringify(editor)}); const table=root.querySelector('table');const actual=table?[...table.rows].map(row=>[...row.cells].map(cell=>cell.textContent.trim())):[];const canonicalHeader=!table||[...table.rows].every((row,index)=>[...row.cells].every(cell=>cell.tagName===(index===0?'TH':'TD')));return canonicalHeader&&JSON.stringify(actual)===${JSON.stringify(JSON.stringify(expected))}&&(!${JSON.stringify(alignment ?? null)}||(Array.isArray(${JSON.stringify(alignment ?? null)})?[...table.rows].every(row=>[...row.cells].every((cell,index)=>getComputedStyle(cell).textAlign===(${JSON.stringify(alignment ?? null)}[index]??'left'))):getComputedStyle(table.rows[0].cells[0]).textAlign===${JSON.stringify(alignment ?? null)}));})()`,
    );
  }
  const receipts = [];
  const caseFlag = process.argv.indexOf("--case");
  const caseName = caseFlag < 0 ? null : process.argv[caseFlag + 1];
  const fixtures = CASES.filter((f) => !caseName || f.name.includes(caseName));
  if (!fixtures.length) throw Error(`No table fixture matches ${caseName}`);
  for (const fixture of fixtures) {
    const before = fixture.initial ?? defaultBefore;
    const originalRows = fixture.initialRows ?? BASE_ROWS;
    await live();
    await ui.click('button[aria-label="Show raw Markdown source"]');
    await ui.replace(source, before);
    await save(before);
    await live();
    await rows(originalRows, fixture.initialAlignment);
    await ui.click(`${editor} p`);
    await waitFor(
      cdp,
      "table controls absent outside table",
      `!document.querySelector('button[aria-label="Row"]')&&!document.querySelector('button[aria-label="Column"]')`,
    );
    await ui.click(`${editor} ${fixture.cell ?? "tbody tr:nth-child(2) td:first-child"}`);
    await waitForAnimationFrames(cdp, "table selection settled", 4);
    await waitFor(
      cdp,
      "table controls visible",
      `!!document.querySelector('button[aria-label="Table"]')`,
    );
    // bogusyogi/viewright#374: record the core revision and projection counters before the command so a
    // failed `before === changed` below says whether the commit was skipped or ran as a no-op.
    const probeExpr = `(() => { const m = window.__viewrightQaMarkdown; return { revision: m?.snapshot(${JSON.stringify(path)})?.revision ?? null, counters: m?.projectionCounters?.() ?? null, composing: m?.renderedSelection(${JSON.stringify(path)})?.composing ?? null }; })()`;
    const probeBefore = await evaluateJson(cdp, "table command probe before", probeExpr);
    if (fixture.key) {
      await key(cdp, "End", "End", 35);
      await waitForAnimationFrames(cdp, "last cell caret settled", 4);
      await key(cdp, "Tab", "Tab", 9);
    } else {
      if (fixture.keyboard) {
        let focused = false;
        for (let step = 0; step < 60; step++) {
          await key(cdp, "Tab", "Tab", 9, 8);
          focused = await evaluateJson(
            cdp,
            "Row keyboard focus",
            `document.activeElement===document.querySelector('button[aria-label="Row"]')`,
          );
          if (focused) break;
        }
        if (!focused) throw Error("Keyboard cannot reach table Row menu");
        await enter();
        await waitFor(
          cdp,
          "keyboard menu first item focus",
          `document.activeElement?.getAttribute('role')==='menuitem'&&document.activeElement?.textContent.trim()==='Insert above'`,
        );
      } else await ui.click(`button[aria-label="${fixture.menu}"]`);
      if (fixture.reason)
        await waitFor(
          cdp,
          "bounded table command disabled",
          `(()=>{const item=[...document.querySelectorAll('[role="menu"] button')].find(el=>el.textContent.trim()===${JSON.stringify(fixture.action)});return item?.disabled&&item.title===${JSON.stringify(fixture.reason)};})()`,
        );
      if (fixture.keyboard && fixture.space) {
        await cdp.send("Input.dispatchKeyEvent", {
          type: "keyDown",
          key: " ",
          code: "Space",
          windowsVirtualKeyCode: 32,
          text: " ",
        });
        await cdp.send("Input.dispatchKeyEvent", {
          type: "keyUp",
          key: " ",
          code: "Space",
          windowsVirtualKeyCode: 32,
        });
      } else if (fixture.keyboard) await enter();
      else await ui.button(fixture.action, '[role="menu"]');
    }
    const probeAfter = await evaluateJson(cdp, "table command probe after", probeExpr);
    // Diagnosis for #374: no revision change and no counter change = the commit gate skipped it
    // (MarkdownEditor.tsx dispatchTransaction); fallback counter up with the revision unchanged = the
    // commit ran as a no-op; revision up = the core took the change.
    console.log(
      JSON.stringify({
        event: "table_command_probe",
        name: fixture.name,
        before: probeBefore,
        after: probeAfter,
        diagnosis:
          probeBefore.revision !== probeAfter.revision
            ? "core-took-change"
            : probeBefore.counters?.fallback !== probeAfter.counters?.fallback
              ? "commit-ran-as-noop"
              : probeAfter.composing
                ? "commit-skipped-view-composing"
                : "commit-skipped-or-not-dispatched",
      }),
    );
    console.log(
      JSON.stringify({
        event: "table_command_applied",
        name: fixture.name,
        state: await evaluateJson(
          cdp,
          "table command state",
          `({rows:[...document.querySelectorAll(${JSON.stringify(`${editor} table tr`)})].map(row=>[...row.cells].map(cell=>cell.textContent.trim())),active:document.activeElement?.getAttribute('aria-label'),selection:window.getSelection()?.toString()})`,
        ),
      }),
    );
    if (fixture.sourceRange) {
      const tableSource = before.split("\n\n")[1];
      await waitFor(
        cdp,
        "exact native table source selection",
        `window.getSelection()?.toString()===${JSON.stringify(tableSource)}`,
      );
      await live();
    }
    await rows(fixture.rows, fixture.alignment);
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "table command saved",
      `!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
    );
    const changed = await evaluateJson(
      cdp,
      "table changed disk",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
    );
    if (fixture.exactSource && changed !== tableDocument(fixture.rows, fixture.alignment))
      throw Error(
        `Table ${fixture.name} lost exact alignment-vector source: ${JSON.stringify(changed)}`,
      );
    if (fixture.noChange && changed !== before)
      throw Error(`Table ${fixture.name} changed bytes despite disabled/no-change command`);
    if (
      (!fixture.noChange && changed === before) ||
      !changed.startsWith("Before neighbor café 😀\n\n") ||
      !changed.endsWith("\n\nAfter neighbor untouched\n")
    )
      throw Error(`Table ${fixture.name} changed neighboring source: ${JSON.stringify({ before, changed })}`);
    if (!fixture.noChange) {
      if (fixture.keyboard) {
        await ui.click(`${editor} tbody tr:first-child th:first-child`);
        await waitForAnimationFrames(cdp, "document focus before history", 4);
      }
      await ui.shortcut("z", process.platform === "darwin" ? 4 : 2);
      await rows(originalRows, fixture.initialAlignment);
      await save(before);
      await ui.redo();
      await rows(fixture.rows, fixture.alignment);
      await save(changed);
    }
    await navigate("md");
    await live();
    await rows(fixture.rows, fixture.alignment);
    const disk = await evaluateJson(
      cdp,
      "table reloaded disk",
      `window.__viewrightQaText.read(${JSON.stringify(path)})`,
    );
    if (disk.content !== changed || !disk.sourceSha256)
      throw Error(`Table ${fixture.name} did not persist`);
    receipts.push({
      name: fixture.name,
      status: "pass",
      sha256: disk.sourceSha256,
      outcomes: fixture.sourceRange
        ? ["cell-selection", "native-source-range", "no-change", "save", "reload"]
        : fixture.noChange
          ? ["disabled-command", "reason", "no-change", "rendered-cells", "save", "reload"]
          : [
              "cell-selection",
              "table-command",
              "rendered-cells",
              "neighbor-exact",
              "single-undo",
              "redo",
              "save",
              "reload",
            ],
    });
    console.log(JSON.stringify({ event: "table_fixture_completed", ...receipts.at(-1) }));
  }
  await ui.click('button[aria-label="Show raw Markdown source"]');
  await ui.replace(source, baseline);
  await save(baseline);
  await live();
  return { status: "pass", fixtures: receipts };
}
