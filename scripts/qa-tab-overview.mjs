import {
  evaluateJson,
  key,
  mouseClick,
  waitFor,
  keyTap,
  insertText,
} from "./qa-browser-functional-helpers.mjs";

// Full app workflow: fixtures enter through IPC mocks; all actions use browser input,
// & assertions read actual selection, rendered pane ownership & remaining documents.
export async function checkTabOverview(cdp) {
  async function click(selector) {
    const rect = await evaluateJson(
      cdp,
      `locate ${selector}`,
      `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('Missing control: ' + ${JSON.stringify(selector)});
      const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`,
    );
    await mouseClick(cdp, rect.x, rect.y);
  }
  async function open() {
    await click('button[aria-label="Show all tabs"]');
    await waitFor(
      cdp,
      "overview search receives real focus",
      `document.activeElement?.getAttribute('aria-label') === 'Search open tabs'`,
    );
  }
  async function search(value) {
    await click('input[aria-label="Search open tabs"]');
    await keyTap(cdp, { key: "a", code: "KeyA", commands: ["selectAll"], modifiers: process.platform === "darwin" ? 4 : 2 });
    await key(cdp, "Backspace", "Backspace", 8);
    if (value) await insertText(cdp, value);
  }
  const before = await evaluateJson(
    cdp,
    "overview baseline",
    `(() => ({
    paths: [...document.querySelectorAll('[data-vr-tab-path]')].map(el => el.dataset.vrTabPath),
    mdPath: document.querySelector('[data-vr-tab-path$=".md"]')?.dataset.vrTabPath,
    mdTitle: document.querySelector('[data-vr-tab-path$=".md"]')?.getAttribute("aria-label")?.replace(/ — Unsaved edits$/, ""),
  }))()`,
  );
  if (!before.mdPath || before.paths.length < 5)
    throw new Error("Overview workflow needs Markdown + four blank buffers");

  await open();
  await waitFor(
    cdp,
    "overview lists every document & has no unfiltered bulk action",
    `
    document.querySelectorAll('[data-vr-ov-row]').length === ${before.paths.length} &&
    document.querySelector('.vr-ov-sum')?.textContent.trim() === '${before.paths.length} of ${before.paths.length} tabs' &&
    !document.querySelector('.vr-ov-close') &&
    ![...document.querySelectorAll('.vr-ov-chip')].some(el => /^(PDF|Word|Images|HTML) /.test(el.textContent))`,
  );
  await search("NO-SUCH-DOCUMENT");
  await waitFor(
    cdp,
    "no-match state cannot bulk close",
    `
    document.querySelectorAll('[data-vr-ov-row]').length === 0 &&
    document.querySelector('.vr-ov-empty')?.textContent === 'No open tabs match' &&
    !document.querySelector('.vr-ov-close')`,
  );
  // Display-title search is case-insensitive; Enter must activate real Markdown pane.
  await search(before.mdTitle.toUpperCase());
  try {
    await waitFor(
      cdp,
      "search finds exact Markdown document",
      `
      document.querySelectorAll('[data-vr-ov-row]').length === 1 &&
      document.querySelector('[data-vr-ov-row]')?.title === ${JSON.stringify(before.mdPath)}`,
    );
  } catch (error) {
    const rows = await evaluateJson(
      cdp,
      "overview rows at search timeout",
      `({query:document.querySelector('.vr-ov-body input, [data-vr-ov] input, input[type=search]')?.value,rows:[...document.querySelectorAll('[data-vr-ov-row]')].map(r=>({title:r.title,text:r.textContent.slice(0,60)}))})`,
    );
    throw new Error(`${error.message}: ${JSON.stringify({ expected: before.mdPath, title: before.mdTitle, ...rows })}`);
  }
  await key(cdp, "Enter", "Enter", 13);
  await waitFor(
    cdp,
    "Enter activates document & closes overview",
    `
    !document.querySelector('[aria-label="Search open tabs"]') &&
    document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath === ${JSON.stringify(before.mdPath)} &&
    !!document.querySelector('[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]')`,
  );

  await open();
  await key(cdp, "Escape", "Escape", 27);
  await waitFor(
    cdp,
    "Escape dismisses overview & restores opener focus",
    `
    !document.querySelector('[aria-label="Search open tabs"]') &&
    document.activeElement?.getAttribute('aria-label') === 'Show all tabs'`,
  );
  await open();
  await click("[data-vr-ov-row]");
  await waitFor(
    cdp,
    "row click closes overview & activates first document",
    `
    !document.querySelector('[aria-label="Search open tabs"]') &&
    document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath === ${JSON.stringify(before.paths[0])}`,
  );

  await open();
  const textChip = await evaluateJson(
    cdp,
    "Text chip selector",
    `(() => {
    const chips = [...document.querySelectorAll('.vr-ov-chip')];
    const index = chips.findIndex(el => /^Text \\d+$/.test(el.textContent.trim()));
    return index < 0 ? null : { index: index + 1, count: Number(chips[index].textContent.trim().slice(5)) };
  })()`,
  );
  // The chip counts every open text buffer; the workflow needs at least the four it created.
  if (!textChip || textChip.count < 4 || textChip.count >= before.paths.length)
    throw new Error(`Text format chip missing or wrong: ${JSON.stringify(textChip)}`);
  const textCount = textChip.count;
  await click(`.vr-ov-chip:nth-child(${textChip.index})`);
  await waitFor(
    cdp,
    "type filter isolates the text buffers",
    `
    document.querySelectorAll('[data-vr-ov-row]').length === ${textCount} &&
    [...document.querySelectorAll('[data-vr-ov-row]')].every(el => el.title !== ${JSON.stringify(before.mdPath)}) &&
    document.querySelector('.vr-ov-close')?.textContent.trim() === 'Close ${textCount} text files'`,
  );
  const filteredPaths = await evaluateJson(
    cdp,
    "filtered document identities",
    `[...document.querySelectorAll('[data-vr-ov-row]')].map(el => el.title)`,
  );
  const remainingPaths = before.paths.filter((path) => !filteredPaths.includes(path));
  await click(".vr-ov-close");
  await waitFor(
    cdp,
    "bulk close actually removes only filtered documents",
    `
    !document.querySelector('[aria-label="Search open tabs"]') &&
    JSON.stringify([...document.querySelectorAll('[data-vr-tab-path]')].map(el => el.dataset.vrTabPath)) === ${JSON.stringify(JSON.stringify(remainingPaths))} &&
    document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath === ${JSON.stringify(before.mdPath)} &&
    !!document.querySelector('[data-vr-pane-state="active"] [aria-label="Markdown Hybrid editor"]')`,
  );
  // Refill independent close-X workflow, observing state after each command.
  for (let count = remainingPaths.length + 1; count <= before.paths.length; count += 1) {
    await key(cdp, "n", "KeyN", 78, 2);
    await waitFor(
      cdp,
      `new buffer ${count}`,
      `document.querySelectorAll('[data-vr-tab-path]').length === ${count}`,
    );
  }
  return {
    status: "pass",
    initialTabs: before.paths.length,
    filteredClosed: textCount,
    remainingPaths,
  };
}
