import { setTimeout as sleep } from "node:timers/promises";
import {
  evaluateJson,
  key,
  mouseDoubleClick,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const ACTIVE = '[data-vr-pane-state="active"]';
const SOURCE = `${ACTIVE} .cm-content`;
const TOGGLE = 'button[aria-label="Toggle source"]';
const TAB = '[data-vr-tab-path][aria-selected="true"]';

/**
 * Consolidates HTML source, preview, find, and authored mutation outcomes into one native
 * browser story. All edits go through CodeMirror or the child contenteditable; no app callback
 * or mutation planner is mocked here.
 */
export async function runHtmlConsolidation(cdp, navigate) {
  const ui = workflowActions(cdp);
  const child = `document.querySelector('iframe[title="HTML preview"]')?.contentDocument`;
  const fixture = `<!doctype html><html><head><meta charset="utf-8"><title>HTML consolidation</title></head><body><main><p id="consolidation-target" data-keep="authored">Original café</p><p>Needle one</p><p>Needle two</p><p id="untouched">Untouched &amp; exact.</p></main></body></html>`;
  const edited = fixture.replace("Original café", "Changed café");

  await navigate("html");
  await waitFor(cdp, "HTML consolidation tab", `!!document.querySelector(${JSON.stringify(TAB)})`);
  const path = await evaluateJson(
    cdp,
    "HTML consolidation path",
    `document.querySelector(${JSON.stringify(TAB)}).dataset.vrTabPath`,
  );
  const baseline = await evaluateJson(
    cdp,
    "HTML consolidation baseline",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  await waitFor(cdp, "HTML source toggle", `!!document.querySelector(${JSON.stringify(TOGGLE)})`);

  async function openSource() {
    if (
      !(await evaluateJson(
        cdp,
        "HTML source open",
        `!!document.querySelector(${JSON.stringify(SOURCE)})`,
      ))
    )
      await ui.click(TOGGLE);
    await waitFor(cdp, "HTML source editor", `!!document.querySelector(${JSON.stringify(SOURCE)})`);
  }

  async function save(expected, label = "HTML consolidation") {
    await ui.click(TAB);
    await ui.shortcut("s");
    try {
      await waitFor(
        cdp,
        `${label} exact save`,
        `window.__viewrightQaText.read(${JSON.stringify(path)})?.content === ${JSON.stringify(expected)} && !document.querySelector(${JSON.stringify(`${TAB} [data-vr-tab-dirty-indicator]`)})`,
        8_000,
      );
    } catch (error) {
      const debug = await evaluateJson(
        cdp,
        `${label} save diff`,
        `(() => {
          const expected = ${JSON.stringify(expected)};
          const record = window.__viewrightQaText.read(${JSON.stringify(path)});
          const actual = record?.content ?? null;
          let firstDiff = -1;
          if (typeof actual === 'string') {
            const limit = Math.min(expected.length, actual.length);
            firstDiff = [...Array(limit).keys()].find((index) => expected[index] !== actual[index]) ??
              (expected.length === actual.length ? -1 : limit);
          }
          return {
            label: ${JSON.stringify(label)},
            expected,
            actual,
            expectedLength: expected.length,
            actualLength: typeof actual === 'string' ? actual.length : null,
            firstDiff,
            expectedSlice: firstDiff >= 0 ? expected.slice(Math.max(0, firstDiff - 80), firstDiff + 160) : null,
            actualSlice: firstDiff >= 0 && typeof actual === 'string' ? actual.slice(Math.max(0, firstDiff - 80), firstDiff + 160) : null,
            sourceSha256: record?.sourceSha256 ?? null,
            dirty: !!document.querySelector(${JSON.stringify(`${TAB} [data-vr-tab-dirty-indicator]`)}),
          };
        })()`,
      );
      throw new Error(`${error.message}: ${JSON.stringify(debug)}`);
    }
  }

  async function openSafePreview() {
    if (
      await evaluateJson(
        cdp,
        "HTML source drawer state",
        `!!document.querySelector(${JSON.stringify(SOURCE)})`,
      )
    )
      await ui.click(TOGGLE);
    try {
      await waitFor(
        cdp,
        "HTML preview mode mount",
        `!!document.querySelector('iframe[title="HTML preview"], iframe[title="Interactive HTML preview"]')`,
        8_000,
      );
    } catch (error) {
      const debug = await evaluateJson(
        cdp,
        "HTML preview mode debug",
        `(() => ({
          sourceOpen: !!document.querySelector(${JSON.stringify(SOURCE)}),
          safe: !!document.querySelector('iframe[title="HTML preview"]'),
          interactive: !!document.querySelector('iframe[title="Interactive HTML preview"]'),
          frames: [...document.querySelectorAll('iframe')].map((frame) => ({
            title: frame.title,
            rect: frame.getBoundingClientRect().toJSON(),
          })),
        }))()`,
      );
      throw new Error(`${error.message}: ${JSON.stringify(debug)}`);
    }
    const interactive = await evaluateJson(
      cdp,
      "HTML interactive mode",
      `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
    );
    if (interactive) {
      await waitFor(
        cdp,
        "HTML preview mode switch",
        `!!document.querySelector('button[role="switch"][aria-checked="true"]')`,
        8_000,
      );
      await ui.click('button[role="switch"][aria-checked="true"]');
    }
    await waitFor(
      cdp,
      "HTML safe preview",
      `!!document.querySelector('iframe[title="HTML preview"]')`,
      8_000,
    );
    await waitFor(
      cdp,
      "HTML preview text",
      `(${child})?.body?.textContent.includes("${"Untouched & exact."}")`,
    );
    await waitForAnimationFrames(cdp, "HTML preview paint", 4);
  }

  async function runNativeFixture({
    name,
    fixture: sourceText,
    selector,
    replacement,
    expected,
    split = false,
  }) {
    await openSource();
    await ui.replace(SOURCE, sourceText);
    await save(sourceText, `${name} initial`);
    await openSafePreview();
    await openEditor(selector);
    if (split) {
      await replaceEditor("First");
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
      try {
        await waitFor(
          cdp,
          `${name} native split block`,
          `(${child})?.querySelectorAll('.ProseMirror > div > p').length === 2 && (${child})?.querySelector('.ProseMirror > div > p:first-child')?.textContent === "First" && (${child})?.querySelector('.ProseMirror > div > p:last-child')?.textContent === ""`,
          8_000,
        );
      } catch (error) {
        const debug = await evaluateJson(
          cdp,
          `${name} split editor diagnostics`,
          `(() => {
            const doc = ${child};
            const editor = doc?.querySelector('.ProseMirror');
            const selection = doc?.getSelection?.();
            return {
              editor: editor?.outerHTML?.slice(0, 4000) ?? null,
              activeElement: doc?.activeElement
                ? {
                    tagName: doc.activeElement.tagName,
                    className: doc.activeElement.className,
                    contentEditable: doc.activeElement.getAttribute('contenteditable'),
                  }
                : null,
              selection: selection
                ? {
                    anchorNode: selection.anchorNode?.nodeName ?? null,
                    anchorOffset: selection.anchorOffset,
                    focusNode: selection.focusNode?.nodeName ?? null,
                    focusOffset: selection.focusOffset,
                    text: selection.toString(),
                  }
                : null,
            };
          })()`,
        );
        throw new Error(`${error.message}: ${JSON.stringify(debug)}`);
      }
      await cdp.send("Input.insertText", { text: "Second" });
      await waitFor(
        cdp,
        `${name} native split typing`,
        `(${child})?.querySelectorAll('.ProseMirror > div > p').length === 2 && (${child})?.querySelector('.ProseMirror')?.textContent === "FirstSecond"`,
      );
    } else {
      await replaceEditor(replacement);
    }
    await ui.click('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Done"]');
    await waitFor(
      cdp,
      `${name} live child result`,
      `!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]') && (${child})?.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(split ? "First" : replacement)})`,
    );
    await save(expected, name);
    const savedFixture = await evaluateJson(
      cdp,
      `${name} persisted bytes`,
      `window.__viewrightQaText.read(${JSON.stringify(path)})`,
    );
    if (savedFixture.content !== expected)
      throw new Error(`${name} changed unrelated authored bytes`);
    await navigate("html");
    await openSafePreview();
    await waitFor(
      cdp,
      `${name} fresh reopen`,
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content === ${JSON.stringify(expected)} && (${child})?.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(split ? "First" : replacement)})`,
    );
    const reopenedFixture = await evaluateJson(
      cdp,
      `${name} reopened bytes and SHA`,
      `window.__viewrightQaText.read(${JSON.stringify(path)})`,
    );
    if (
      reopenedFixture.content !== expected ||
      reopenedFixture.sourceSha256 !== savedFixture.sourceSha256
    )
      throw new Error(`${name} changed persisted source identity on reopen`);
    return {
      name,
      status: "pass",
      sourceSha256: reopenedFixture.sourceSha256,
      assertions: [
        "source-native-input",
        "actual-child-editor",
        split ? "innerFromDoc-keeps-every-block" : "innerFromDoc-preserves-wrapper",
        "exact-persisted-source",
        "fresh-reopen",
      ],
    };
  }

  async function find(term, count) {
    await ui.shortcut("f");
    await waitFor(
      cdp,
      "HTML Find input",
      `!!document.querySelector('input[aria-label="Find text"]')`,
    );
    await ui.replace('input[aria-label="Find text"]', term);
    await waitFor(
      cdp,
      `HTML Find ${term}`,
      `document.querySelector('[data-vr-find-placement]')?.textContent.includes(${JSON.stringify(`1 / ${count}`)})`,
    );
    await waitFor(
      cdp,
      `HTML Find ${term} painted matches`,
      `(() => {
        const frame = document.querySelector('iframe[title="HTML preview"]');
        const preview = frame?.contentDocument;
        const spans = preview ? [...preview.querySelectorAll('.vr-find-span')] : [];
        if (spans.length > 0) {
          const active = spans.filter((span) => span.classList.contains('vr-find-span-active'));
          const view = preview.defaultView;
          const entries = spans.map((span) => {
            const range = preview.createRange();
            range.selectNodeContents(span);
            const rect = range.getBoundingClientRect();
            const style = view?.getComputedStyle(span);
            return {
              text: span.textContent,
              width: rect.width,
              height: rect.height,
              display: style?.display,
              visibility: style?.visibility,
              background: style?.backgroundColor,
            };
          });
          return active.length === 1 && entries.length === ${count} && entries.every((entry) =>
            entry.text === ${JSON.stringify(term)} && entry.width > 0 && entry.height > 0 &&
            entry.display !== 'none' && entry.visibility !== 'hidden' &&
            entry.background !== 'rgba(0, 0, 0, 0)'
          );
        }
        const source = [...document.querySelectorAll('${ACTIVE} .cm-vr-searchMatch')];
        return source.length === ${count} && source.every((match) => {
          const rect = match.getBoundingClientRect();
          const style = getComputedStyle(match);
          return rect.width > 0 && rect.height > 0 && style.display !== 'none' &&
            style.visibility !== 'hidden' && match.textContent?.includes(${JSON.stringify(term)});
        });
      })()`,
      8_000,
    );
    return evaluateJson(
      cdp,
      "HTML Find visible matches",
      `(() => {
        const frame = document.querySelector('iframe[title="HTML preview"]');
        const preview = frame?.contentDocument;
        const spans = preview ? [...preview.querySelectorAll('.vr-find-span')] : [];
        return spans.length > 0 ? spans.length : document.querySelectorAll('${ACTIVE} .cm-vr-searchMatch').length;
      })()`,
    );
  }

  async function closeFind() {
    await key(cdp, "Escape", "Escape", 27);
    await waitFor(
      cdp,
      "HTML Find dismissed",
      `!document.querySelector('input[aria-label="Find text"]')`,
    );
  }

  async function openEditor(selector) {
    await waitFor(
      cdp,
      "HTML prior child editor retired",
      `!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]') && !(${child})?.querySelector('.ProseMirror')`,
      8_000,
    );
    try {
      await waitFor(
        cdp,
        "HTML editor target",
        `(${child})?.querySelector(${JSON.stringify(selector)})`,
        8_000,
      );
    } catch (error) {
      const debug = await evaluateJson(
        cdp,
        "HTML editor target debug",
        `(() => {
          const frame = document.querySelector('iframe[title="HTML preview"]');
          const preview = frame?.contentDocument;
          const activePane = document.querySelector('[data-vr-pane-state="active"]');
          const sourceEditor = document.querySelector(${JSON.stringify(SOURCE)});
          return {
            selector: ${JSON.stringify(selector)},
            frame: frame ? {
              title: frame.title,
              readyState: preview?.readyState,
              rect: frame.getBoundingClientRect().toJSON(),
            } : null,
            childMarkup: preview?.documentElement?.outerHTML?.slice(0, 6000) ?? null,
            targetMarkup: preview?.querySelector(${JSON.stringify(selector)})?.outerHTML ?? null,
            activePaneMarkup: activePane?.outerHTML?.slice(0, 4000) ?? null,
            sourceText: sourceEditor?.textContent?.slice(0, 1200) ?? null,
          };
        })()`,
      );
      throw new Error(`${error.message}: ${JSON.stringify(debug)}`);
    }
    const point = await evaluateJson(
      cdp,
      "HTML native editor target",
      `(() => { const frame=document.querySelector('iframe[title="HTML preview"]'); const el=frame.contentDocument.querySelector(${JSON.stringify(selector)}); el.scrollIntoView({block:'center',behavior:'instant'}); const a=frame.getBoundingClientRect(), b=el.getBoundingClientRect(); return {x:a.left+b.left+Math.min(16,b.width/2),y:a.top+b.top+b.height/2}; })()`,
    );
    // HtmlViewer ignores repeated native dblclick gestures inside its 500ms dedupe window.
    await sleep(550);
    await mouseDoubleClick(cdp, point.x, point.y);
    try {
      await waitFor(
        cdp,
        "HTML actual child editor",
        `!!(${child})?.querySelector('.ProseMirror') && !!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]')`,
        8_000,
      );
    } catch (error) {
      const debug = await evaluateJson(
        cdp,
        "HTML child editor open debug",
        `(() => {
          const frame = document.querySelector('iframe[title="HTML preview"]');
          const preview = frame?.contentDocument;
          const target = preview?.querySelector(${JSON.stringify(selector)});
          const toolbar = document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]');
          const active = preview?.activeElement;
          const selection = preview?.getSelection?.();
          return {
            pointer: ${JSON.stringify(point)},
            toolbarMarkup: toolbar?.outerHTML?.slice(0, 3000) ?? null,
            childMarkup: preview?.documentElement?.outerHTML?.slice(0, 6000) ?? null,
            targetMarkup: target?.outerHTML ?? null,
            targetRect: target?.getBoundingClientRect?.().toJSON?.() ?? null,
            activeElement: active?.outerHTML?.slice(0, 1200) ?? active?.nodeName ?? null,
            selection: selection ? {
              rangeCount: selection.rangeCount,
              anchor: selection.anchorNode?.parentElement?.outerHTML?.slice(0, 800) ?? null,
              focus: selection.focusNode?.parentElement?.outerHTML?.slice(0, 800) ?? null,
            } : null,
          };
        })()`,
      );
      throw new Error(`${error.message}: ${JSON.stringify(debug)}`);
    }
  }

  async function replaceEditor(text) {
    const point = await evaluateJson(
      cdp,
      "HTML child editor focus",
      `(() => { const frame=document.querySelector('iframe[title="HTML preview"]'); const el=frame.contentDocument.querySelector('.ProseMirror'); el.focus(); const a=frame.getBoundingClientRect(), b=el.getBoundingClientRect(); return {x:a.left+b.left+12,y:a.top+b.top+b.height/2}; })()`,
    );
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: point.x,
      y: point.y,
      button: "left",
      buttons: 1,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: point.x,
      y: point.y,
      button: "left",
    });
    await cdp.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "a",
      code: "KeyA",
      modifiers: process.platform === "darwin" ? 4 : 2,
      commands: ["selectAll"],
    });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA" });
    await cdp.send("Input.insertText", { text });
    await waitFor(
      cdp,
      "HTML child native typing",
      `(${child})?.querySelector('.ProseMirror')?.textContent === ${JSON.stringify(text)}`,
    );
  }

  await openSource();
  await ui.replace(SOURCE, fixture);
  await save(fixture);
  await openSafePreview();

  const previewMatches = await find("Needle", 2);
  if (previewMatches !== 2)
    throw new Error(`HTML preview Find expected 2 matches, got ${previewMatches}`);
  await ui.click(TOGGLE);
  await waitFor(
    cdp,
    "HTML Find closes on source transition",
    `!document.querySelector('input[aria-label="Find text"]') && !!document.querySelector(${JSON.stringify(SOURCE)})`,
  );
  const sourceMatches = await find("Needle", 2);
  if (sourceMatches !== 2)
    throw new Error(`HTML source Find expected 2 matches, got ${sourceMatches}`);
  await closeFind();
  await ui.click(TOGGLE);
  await openSafePreview();

  await openEditor("#consolidation-target");
  await replaceEditor("Discarded draft");
  await ui.click('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Cancel"]');
  await waitFor(
    cdp,
    "HTML Cancel closes editor",
    `!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]') && (${child})?.querySelector('#consolidation-target')?.textContent === "Original café"`,
  );
  if (
    (await evaluateJson(
      cdp,
      "HTML Cancel keeps disk",
      `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
    )) !== fixture
  )
    throw new Error("HTML Cancel wrote authored bytes");

  await openEditor("#consolidation-target");
  await replaceEditor("Changed café");
  await ui.click('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Done"]');
  await waitFor(
    cdp,
    "HTML Done retires editor",
    `!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]') && (${child})?.querySelector('#consolidation-target')?.textContent === "Changed café"`,
  );
  await save(edited);

  await ui.shortcut("z");
  await waitFor(
    cdp,
    "HTML undo rendered",
    `(${child})?.querySelector('#consolidation-target')?.textContent === "Original café"`,
  );
  await save(fixture);
  await ui.shortcut("z", 10);
  await waitFor(
    cdp,
    "HTML redo rendered",
    `(${child})?.querySelector('#consolidation-target')?.textContent === "Changed café"`,
  );
  await save(edited);

  const savedBeforeReopen = await evaluateJson(
    cdp,
    "HTML persisted source and SHA before reopen",
    `window.__viewrightQaText.read(${JSON.stringify(path)})`,
  );
  await navigate("html");
  await openSafePreview();
  await waitFor(
    cdp,
    "HTML exact reopened source",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content === ${JSON.stringify(edited)} && (${child})?.querySelector('#consolidation-target')?.textContent === "Changed café"`,
  );
  const saved = await evaluateJson(
    cdp,
    "HTML saved source and SHA",
    `window.__viewrightQaText.read(${JSON.stringify(path)})`,
  );
  if (saved.content !== edited || saved.sourceSha256 !== savedBeforeReopen.sourceSha256)
    throw new Error("HTML reopen changed persisted source identity");

  const wrapperFixtures = [
    {
      name: "wrapper-single-block",
      fixture: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<div id="wrap"><p id="consolidation-target" data-keep="authored">Original café</p></div>',
      ),
      selector: "#consolidation-target",
      replacement: "Wrapped café",
      expected: edited
        .replace(
          '<p id="consolidation-target" data-keep="authored">Changed café</p>',
          '<div id="wrap"><p id="consolidation-target" data-keep="authored">Wrapped café</p></div>',
        )
        .replace("Changed café", "Wrapped café"),
    },
    {
      name: "wrapper-nested-divs",
      fixture: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<div id="outer"><div class="inner"><p id="consolidation-target" data-keep="authored">Original café</p></div></div>',
      ),
      selector: "#consolidation-target",
      replacement: "Nested café",
      expected: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<div id="outer"><div class="inner"><p id="consolidation-target" data-keep="authored">Nested café</p></div></div>',
      ),
    },
    {
      name: "wrapper-list-items",
      fixture: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<ul id="items"><li id="consolidation-target" data-keep="authored">Original café</li><li>Next</li></ul>',
      ),
      selector: "#consolidation-target",
      replacement: "List café",
      expected: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<ul id="items"><li id="consolidation-target" data-keep="authored"><p>List café</p></li><li>Next</li></ul>',
      ),
    },
    {
      name: "wrapper-table-cell",
      fixture: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<table id="grid"><tbody><tr><td id="consolidation-target" data-keep="authored">Original café</td><td>Next</td></tr></tbody></table>',
      ),
      selector: "#consolidation-target",
      replacement: "Cell café",
      expected: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<table id="grid"><tbody><tr><td id="consolidation-target" data-keep="authored">Cell café</td><td>Next</td></tr></tbody></table>',
      ),
    },
    {
      name: "wrapper-split-blocks",
      fixture: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<div id="split">Original café</div>',
      ),
      selector: "#split",
      split: true,
      expected: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<div id="split"><p>First</p><p>Second</p></div>',
      ),
    },
  ];
  const wrapperReceipts = [];
  for (const spec of wrapperFixtures) wrapperReceipts.push(await runNativeFixture(spec));

  const parseErrorFixtures = [
    {
      name: "parse-error-before-target",
      fixture: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<p>&kitten; &#xZZ;</p><p id="consolidation-target" data-keep="authored">Original café</p>',
      ),
      selector: "#consolidation-target",
      replacement: "Before-safe café",
      expected: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<p>&kitten; &#xZZ;</p><p id="consolidation-target" data-keep="authored">Before-safe café</p>',
      ),
    },
    {
      name: "parse-error-after-target",
      fixture: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<p id="consolidation-target" data-keep="authored">Original café</p><p>tail &#xZZ; bad</p>',
      ),
      selector: "#consolidation-target",
      replacement: "After-safe café",
      expected: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<p id="consolidation-target" data-keep="authored">After-safe café</p><p>tail &#xZZ; bad</p>',
      ),
    },
    {
      name: "parse-error-both-sides",
      fixture: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<p>&kitten;</p><p id="consolidation-target" data-keep="authored">Original café</p><p>tail &#xZZ;</p>',
      ),
      selector: "#consolidation-target",
      replacement: "Both-safe café",
      expected: fixture.replace(
        '<p id="consolidation-target" data-keep="authored">Original café</p>',
        '<p>&kitten;</p><p id="consolidation-target" data-keep="authored">Both-safe café</p><p>tail &#xZZ;</p>',
      ),
    },
  ];
  const parseErrorReceipts = [];
  for (const spec of parseErrorFixtures) parseErrorReceipts.push(await runNativeFixture(spec));
  await openSource();
  await ui.replace(SOURCE, baseline);
  await save(baseline);

  return {
    status: "pass",
    path,
    workflows: {
      sourcePreviewFind: { status: "pass", previewMatches, sourceMatches, staleFindClosed: true },
      nativeChildMutation: {
        status: "pass",
        cancelNoWrite: true,
        done: true,
        undo: true,
        redo: true,
      },
      exactPersistence: {
        status: "pass",
        contentLength: saved.content.length,
        sourceSha256: saved.sourceSha256,
        reopened: true,
      },
      wrappers: wrapperReceipts,
      parseErrorsPreserved: parseErrorReceipts,
    },
  };
}
