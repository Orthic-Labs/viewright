import { setTimeout as sleep } from "node:timers/promises";
import {
  evaluateJson,
  key,
  mouseClick,
  mouseDoubleClick,
  waitFor,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

export async function runHtmlAuthoring(cdp, navigate) {
  const cases = [
    {
      name: "text-and-rename",
      tag: "p",
      attrs: `id="author-target" data-keep='authored'`,
      inner: "Original café",
    },
    {
      name: "uppercase-authored-tag",
      tag: "P",
      attrs: `id="author-target" class='hero' data-id="7"`,
      inner: "Original café",
    },
    {
      name: "nested-inline-byte-preservation",
      tag: "p",
      attrs: `id="author-target" data-keep='authored'`,
      inner: "Original <em>café</em>",
      renameOnly: true,
    },
    {
      name: "comment-and-rename",
      tag: "p",
      attrs: 'id="author-target" class="hero" data-id="7" style="margin:0"',
      inner: "Original café",
      body: '<div class=a><!--c1--><p id="author-target" class="hero" data-id="7" style="margin:0">Original café</p><!--c2--><p>Two</p></div><!--later-->',
    },
  ];
  const target = '<p id="author-target" data-keep="authored">Original café</p>';
  const grid =
    '<table id="grid"><tbody><tr><td id="author-target">Original café</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table>';
  const list =
    '<ul id="list"><li>First</li><li id="author-target">Original café</li><li>Last</li></ul>';
  cases.push(
    {
      name: "wrap-block",
      body: target,
      after: `<div>${target}</div>`,
      menu: "More",
      action: "Wrap block",
      render: "div > p#author-target",
    },
    {
      name: "delete-block",
      body: `<p>Before</p>\n  ${target}\n  <p>After</p>`,
      after: "<p>Before</p>\n  \n  <p>After</p>",
      menu: "More",
      action: "Delete block",
      absent: "#author-target",
    },
    {
      name: "move-up",
      body: `<p>Before</p>${target}<p>After</p>`,
      after: `${target}<p>Before</p><p>After</p>`,
      button: "Move block up",
      action: "move",
      render: "body > p:first-child#author-target",
    },
    {
      name: "move-down",
      body: `<p>Before</p>${target}<p>After</p>`,
      after: `<p>Before</p><p>After</p>${target}`,
      button: "Move block down",
      action: "move",
      render: "body > p:nth-child(3)#author-target",
    },
    {
      name: "list-insert",
      body: list,
      after: list.replace("</li><li>Last", "</li><li></li><li>Last"),
      menu: "Item",
      action: "Insert list item",
      render: "#list li:nth-child(3):empty",
    },
    {
      name: "list-delete",
      body: list,
      after: list.replace('<li id="author-target">Original café</li>', ""),
      menu: "Item",
      action: "Delete list item",
      absent: "#author-target",
    },
    {
      name: "table-row-insert",
      body: grid,
      after: grid.replace("</tr><tr>", "</tr><tr><td></td><td></td></tr><tr>"),
      menu: "Row",
      action: "Insert table row below",
      render: "#grid tr:nth-child(3)",
    },
    {
      name: "table-row-delete",
      body: grid,
      after: grid.replace('<tr><td id="author-target">Original café</td><td>B</td></tr>', ""),
      menu: "Row",
      action: "Delete table row",
      absent: "#author-target",
    },
    {
      name: "table-column-insert",
      body: grid,
      after: grid
        .replace("</td><td>B", "</td><td></td><td>B")
        .replace("<td>C</td><td>D", "<td>C</td><td></td><td>D"),
      menu: "Column",
      action: "Insert table column",
      render: "#grid tr:first-child td:nth-child(3)",
    },
    {
      name: "table-column-delete",
      body: grid,
      after: grid
        .replace('<td id="author-target">Original café</td>', "")
        .replace("<td>C</td>", ""),
      menu: "Column",
      action: "Delete table column",
      absent: "#author-target",
    },
  );
  const nested = '<table id="nested"><tbody><tr><td>N</td></tr></tbody></table>';
  const outer = grid.replace("<td>B</td>", `<td>B${nested}</td>`);
  const span =
    '<table id="grid"><tbody><tr><td colspan="2">A1</td><td id="author-target">Original café</td></tr><tr><td>B1</td><td>B2</td><td>B3</td></tr></tbody></table>';
  const rowSpan =
    '<table id="grid"><tbody><tr><td rowspan="2">R1</td><td id="author-target">Original café</td></tr><tr><td>C2</td></tr></tbody></table>';
  cases.push(
    {
      name: "unwrap-nested-block",
      body: '<div id="author-target" style="padding:20px"><p>Original café</p></div>',
      after: "<p>Original café</p>",
      inset: 2,
      menu: "More",
      action: "Unwrap block",
      absent: "#author-target",
      render: "body > p:first-child",
    },
    {
      name: "table-nested-column-insert",
      body: outer,
      after: outer
        .replace("</td><td>B", "</td><td></td><td>B")
        .replace("<td>C</td><td>D", "<td>C</td><td></td><td>D"),
      menu: "Column",
      action: "Insert table column",
      render: "#nested tr:first-child td:only-child",
    },
    {
      name: "table-nested-column-delete",
      body: outer,
      after: outer
        .replace('<td id="author-target">Original café</td>', "")
        .replace("<td>C</td>", ""),
      menu: "Column",
      action: "Delete table column",
      render: "#nested tr:first-child td:only-child",
      absent: "#author-target",
    },
    {
      name: "table-colspan-insert",
      body: span,
      after: span
        .replace("Original café</td></tr>", "Original café</td><td></td></tr>")
        .replace("B3</td></tr>", "B3</td><td></td></tr>"),
      menu: "Column",
      action: "Insert table column",
      render: "#grid tr:nth-child(2) td:nth-child(4)",
    },
    {
      name: "table-colspan-delete",
      body: span,
      after: span
        .replace('<td id="author-target">Original café</td>', "")
        .replace("<td>B3</td>", ""),
      menu: "Column",
      action: "Delete table column",
      absent: "#author-target",
      render: '#grid tr:first-child td[colspan="2"]',
    },
    {
      name: "table-rowspan-insert",
      body: rowSpan,
      after: rowSpan
        .replace("Original café</td></tr>", "Original café</td><td></td></tr>")
        .replace("C2</td></tr>", "C2</td><td></td></tr>"),
      menu: "Column",
      action: "Insert table column",
      render: "#grid tr:nth-child(2) td:nth-child(2)",
    },
  );
  cases.push(
    {
      name: "extra-compact-delete",
      body: `<p>Before</p>${target}<p>After</p>`,
      after: "<p>Before</p><p>After</p>",
      menu: "More",
      action: "Delete block",
      absent: "#author-target",
    },
    {
      name: "extra-whitespace-move",
      body: `\n  <p>Before</p>\n  ${target}\n  <p>After</p>\n`,
      after: `\n  ${target}\n  <p>Before</p>\n  <p>After</p>\n`,
      button: "Move block up",
      action: "move",
      render: "body > p:first-child#author-target",
    },
  );
  for (const [label, tag] of [
    ["Paragraph", "p"],
    ["Heading", "h2"],
    ["Bulleted list", "ul"],
    ["Quote", "blockquote"],
    ["Code block", "pre"],
    ["Divider", "hr"],
    ["Table", "table"],
  ])
    cases.push({
      name: `sibling-insert-${tag}`,
      body: target,
      after: `${target}${tag === "hr" ? "<hr>" : `<${tag}></${tag}>`}`,
      menu: "+ Insert",
      action: label,
      render: `#author-target + ${tag}`,
    });
  cases.push({
    name: "draft-table-column-insert",
    body: grid,
    after: grid
      .replace("Original café", "Edited café")
      .replace("</td><td>B", "</td><td></td><td>B")
      .replace("<td>C</td><td>D", "<td>C</td><td></td><td>D"),
    draftText: "Edited café",
    menu: "Column",
    action: "Insert table column",
    render: "#grid tr:first-child td:nth-child(3)",
  });
  const blockCell = grid.replace(
    '<td id="author-target">Original café</td>',
    '<td id="author-target" style="padding:20px"><p>Original café</p></td>',
  );
  for (const [name, body, inset] of [
    ["draft-block-cell-column-insert", blockCell, 2],
    [
      "draft-header-cell-column-insert",
      grid.replace(
        '<td id="author-target">Original café</td>',
        '<th id="author-target">Original café</th>',
      ),
      20,
    ],
  ])
    cases.push({
      name,
      body,
      inset,
      after: body
        .replace("Original café", "Edited café")
        .replace("</td><td>B", "</td><td></td><td>B")
        .replace("</th><td>B", "</th><th></th><td>B")
        .replace(
          "<td>C</td><td>D",
          name.includes("header") ? "<td>C</td><th></th><td>D" : "<td>C</td><td></td><td>D",
        ),
      draftText: "Edited café",
      menu: "Column",
      action: "Insert table column",
      render: "#grid tr:first-child td:last-child",
    });
  for (const [label, tag] of [
    ["Bold", "strong"],
    ["Italic", "em"],
    ["Inline code", "code"],
    ["Strikethrough", "s"],
    ["Underline", "u"],
  ])
    cases.push({
      name: `format-${tag}`,
      body: target,
      after: target.replace("Original café", `<${tag}>Original café</${tag}>`),
      action: "format",
      format: [{ button: label }],
      render: `#author-target > ${tag}`,
    });
  cases.push({
    name: "format-text-style",
    body: target,
    after: target.replace(
      "Original café",
      '<span style="font-family:Arial;font-size:18pt;color:#E5484D;background-color:#FFFF00">Original café</span>',
    ),
    action: "format",
    format: [
      { menu: "Font family", item: "Arial" },
      { menu: "Font size", item: "18" },
      { menu: "Text color", color: "Red" },
      { menu: "Highlight", color: "Yellow" },
    ],
    render: "#author-target > span[style]",
    computedStyle: {
      fontFamily: "Arial",
      fontSize: "24px",
      color: "rgb(229, 72, 77)",
      backgroundColor: "rgb(255, 255, 0)",
    },
  });
  for (const [name, inner, afterInner, render] of [
    [
      "format-nested-span",
      `Original <span class='brand' data-origin="legacy">café</span>`,
      `Original <span class='brand' data-origin="legacy"><strong>café</strong></span>`,
      "#author-target span strong",
    ],
    [
      "format-authored-link",
      `Original <a data-origin="x" href='https://example.test/?x=1&amp;y=2'>café</a>`,
      `Original <a data-origin="x" href='https://example.test/?x=1&amp;y=2'><strong>café</strong></a>`,
      "#author-target a strong",
    ],
  ])
    cases.push({
      name,
      body: target.replace("Original café", inner),
      after: target.replace("Original café", afterInner),
      action: "format",
      format: [{ button: "Bold" }],
      selection: [9, 13],
      render,
      liveRender: name.includes("link") ? "#author-target strong a" : render,
    });
  for (const spec of [
    {
      name: "preserve-partial-link-bold",
      inner: `<a data-origin='legacy' href="https://example.test/?q=a&amp;b">Original café</a>`,
      afterInner: `<a data-origin='legacy' href="https://example.test/?q=a&amp;b">Original <strong>café</strong></a>`,
      selection: [9, 13],
      render: "#author-target a strong",
      liveRender: "#author-target strong a",
      liveStrongText: "café",
    },
    {
      name: "preserve-partial-link-unbold",
      inner: `<a data-origin='legacy' href="https://example.test/?q=a&amp;b"><strong>Original café</strong></a>`,
      afterInner: `<a data-origin='legacy' href="https://example.test/?q=a&amp;b"><strong>Original </strong>café</a>`,
      selection: [9, 13],
      render: "#author-target a",
      formattedText: "Original café",
      liveRender: "#author-target",
      liveStrongText: "Original ",
    },
    {
      name: "preserve-neighbor-span-format",
      inner: `Original <span class='brand' data-origin="legacy">café</span>`,
      afterInner: `<strong>Original</strong> <span class='brand' data-origin="legacy">café</span>`,
      selection: [0, 9],
      selectionText: "Original ",
      formattedText: "Original",
      render: "#author-target > strong",
    },
    {
      name: "preserve-nested-anchor-format",
      inner: `Original <a data-origin='legacy' href="https://example.test/?q=a&amp;b"><span data-depth='1'>café</span></a>`,
      afterInner: `Original <a data-origin='legacy' href="https://example.test/?q=a&amp;b"><span data-depth='1'><strong>café</strong></span></a>`,
      selection: [9, 13],
      render: "#author-target a span strong",
      liveRender: "#author-target a span strong",
    },
    {
      name: "preserve-custom-style-format",
      inner: `Original <span class='brand' style='color:blue; --custom:x'>café</span>`,
      afterInner: `Original <span class='brand' style='color:#E5484D; --custom:x;font-size:18pt'>café</span>`,
      selection: [9, 13],
      format: [
        { menu: "Font size", item: "18" },
        { menu: "Text color", color: "Red" },
      ],
      render: "#author-target span.brand",
      liveRender: "#author-target span[style]",
    },
    {
      name: "preserve-style-only-format",
      inner: `Original <span style='color:blue; --custom:x'>café</span>`,
      afterInner: `Original <span style='color:#E5484D; --custom:x;font-size:18pt'>café</span>`,
      selection: [9, 13],
      format: [
        { menu: "Font size", item: "18" },
        { menu: "Text color", color: "Red" },
      ],
      render: "#author-target span[style]",
    },
    {
      name: "preserve-entities-whitespace-format",
      inner: ` Original&nbsp;<span data-origin='legacy' title="A &amp; B"><em data-depth='1'>café</em></span>  `,
      afterInner: ` Original&nbsp;<span data-origin='legacy' title="A &amp; B"><em data-depth='1'><strong>café</strong></em></span>  `,
      originalText: " Original\u00a0café  ",
      selection: [10, 14],
      render: "#author-target span em strong",
      liveRender: "#author-target span strong em",
    },
  ])
    cases.push({
      ...spec,
      body: target.replace("Original café", spec.inner),
      after: target.replace("Original café", spec.afterInner),
      action: "format",
      format: spec.format ?? [{ button: "Bold" }],
    });
  for (const spec of [
    {
      name: "preserve-neighbor-text-edit",
      inner: `Original <span class='brand' data-origin="legacy">café</span>`,
      afterInner: `Hi <span class='brand' data-origin="legacy">café</span>`,
      selection: [0, 8],
      selectionText: "Original",
      replaceSelectedText: "Hi",
      render: "#author-target",
      formattedText: "Hi café",
    },
    {
      name: "preserve-span-child-text-edit",
      inner: `Original <span class='brand' data-origin="legacy">café</span>`,
      afterInner: `Original <span class='brand' data-origin="legacy">CAFE</span>`,
      selection: [9, 13],
      replaceSelectedText: "CAFE",
      render: "#author-target span",
      formattedText: "CAFE",
    },
    {
      name: "preserve-link-child-text-edit",
      inner: `Original <a data-origin='legacy' href="https://example.test/?q=a&amp;b"><span data-depth='1'>café</span></a>`,
      afterInner: `Original <a data-origin='legacy' href="https://example.test/?q=a&amp;b"><span data-depth='1'>CAFE</span></a>`,
      selection: [9, 13],
      replaceSelectedText: "CAFE",
      render: "#author-target a span",
      formattedText: "CAFE",
    },
    {
      name: "preserve-entity-neighbor-text-edit",
      inner: ` Original&nbsp;<span data-origin='legacy' title="A &amp; B"><em data-depth='1'>café</em></span>  `,
      afterInner: ` Hi&nbsp;<span data-origin='legacy' title="A &amp; B"><em data-depth='1'>café</em></span>  `,
      originalText: " Original\u00a0café  ",
      selection: [1, 9],
      selectionText: "Original",
      replaceSelectedText: "Hi",
      render: "#author-target",
      formattedText: " Hi\u00a0café  ",
    },
  ])
    cases.push({
      ...spec,
      body: target.replace("Original café", spec.inner),
      after: target.replace("Original café", spec.afterInner),
      action: "format",
      format: [],
    });
  const propertyTarget =
    '<p id="author-target" data-one=\'1\' title="keep" disabled>Original café</p>';
  cases.push(
    {
      name: "property-existing-enter",
      body: propertyTarget,
      after: propertyTarget.replace('title="keep"', 'title="new café"'),
      action: "property",
      property: { name: "title", value: "new café", existing: true, validate: true },
      attributes: { title: "new café" },
    },
    {
      name: "property-add",
      body: propertyTarget,
      after: propertyTarget.replace("disabled>", 'disabled data-k="v">'),
      action: "property",
      property: { name: "data-k", value: "v" },
      attributes: { "data-k": "v" },
    },
    {
      name: "property-escaped-quote",
      body: propertyTarget,
      after: propertyTarget.replace("disabled>", 'disabled data-q="a&quot;b&amp;copy;">'),
      action: "property",
      property: { name: "data-q", value: 'a"b&copy;' },
      attributes: { "data-q": 'a"b&copy;' },
    },
    {
      name: "property-remove",
      body: propertyTarget,
      after: propertyTarget.replace(' title="keep"', ""),
      action: "property",
      property: { name: "title", remove: true },
      attributes: { title: null },
    },
    {
      name: "property-remove-boolean",
      body: propertyTarget,
      after: propertyTarget.replace(" disabled", ""),
      action: "property",
      property: { name: "disabled", remove: true },
      attributes: { disabled: null },
    },
  );
  const linkBody = target.replace(
    "Original café",
    `Original <a data-origin="x" href='https://old.example/?x=1&amp;y=2'><strong>café</strong></a>`,
  );
  const pixel =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
  cases.push(
    {
      name: "prompt-add-link",
      body: target,
      after: target.replace(
        "Original café",
        '<a href="https://new.example/?x=1&amp;y=2">Original café</a>',
      ),
      action: "prompt",
      prompt: {
        button: "Add link",
        label: "Link URL",
        value: "https://new.example/?x=1&y=2",
        initial: "https://",
        select: true,
        done: true,
        validate: true,
      },
      render: "#author-target > a",
    },
    {
      name: "prompt-edit-link",
      body: linkBody,
      after: linkBody.replace("https://old.example/", "https://new.example/"),
      action: "prompt",
      editSelector: "#author-target a strong",
      prompt: {
        button: "Edit link",
        label: "Link URL",
        value: "https://new.example/?x=1&y=2",
        initial: "https://old.example/?x=1&y=2",
      },
      render: "#author-target a strong",
    },
    {
      name: "prompt-remove-link",
      body: linkBody,
      after: target.replace("Original café", "Original <strong>café</strong>"),
      action: "remove",
      editSelector: "#author-target a strong",
      button: "Remove link",
      toolbar: "HTML rich edit",
      render: "#author-target > strong",
      absent: "#author-target a",
    },
    {
      name: "prompt-insert-image",
      image: true,
      body: target,
      after: target.replace("</p>", `<img src="${pixel}"></p>`),
      action: "prompt",
      prompt: { button: "Insert image", label: "Image URL", value: pixel, initial: "" },
      render: "#author-target > img",
    },
    {
      name: "prompt-block-insert-image",
      image: true,
      body: target,
      after: target.replace("</p>", `<img src="${pixel}"></p>`),
      action: "prompt",
      prompt: { menu: "+ Insert", button: "Image", label: "Image URL", value: pixel, initial: "" },
      render: "#author-target > img",
    },
  );
  const imageBody = target.replace(
    "Original café",
    `Original café<img src='${pixel}#old' alt='old' title="old" style="width:120px;height:48px">`,
  );
  cases.push({
    name: "image-replace",
    body: imageBody,
    after: imageBody.replace(`${pixel}#old`, pixel),
    action: "prompt",
    editSelector: "#author-target img",
    image: true,
    prompt: { button: "Replace image", label: "Image URL", value: pixel, initial: `${pixel}#old` },
    render: "#author-target img",
  });
  cases.push({
    name: "image-local-replace",
    body: imageBody.replace(`${pixel}#old`, "hero.png"),
    after: imageBody.replace(`${pixel}#old`, pixel),
    action: "prompt",
    editSelector: "#author-target img",
    image: true,
    prompt: { button: "Replace image", label: "Image URL", value: pixel, initial: "hero.png" },
    render: "#author-target img",
  });
  for (const [name, value, before, after] of [
    ["alt", "new café", "alt='old'", "alt='new café'"],
    ["title", "new title", 'title="old"', 'title="new title"'],
    ["data-origin", "new", 'height:48px">', 'height:48px" data-origin="new">'],
  ])
    cases.push({
      name: `image-property-${name}`,
      body: imageBody,
      after: imageBody.replace(before, after),
      action: "property",
      editSelector: "#author-target img",
      propertyTarget: "#author-target img",
      property: { name, value },
      attributes: { [name]: value },
      image: true,
      render: "#author-target img",
    });
  const flag = process.argv.indexOf("--case"),
    filter = flag < 0 ? null : process.argv[flag + 1];
  const selected = cases.filter(
    (c, index) =>
      (!filter || c.name.includes(filter)) &&
      (!process.argv.includes("--through-draft") ||
        index <= cases.findIndex((spec) => spec.name === "draft-header-cell-column-insert")),
  );
  if (!selected.length) throw Error(`No HTML fixture matches ${filter}`);
  const receipts = [];
  for (const spec of selected) receipts.push(await runHtmlFixture(cdp, navigate, spec));
  return { status: "pass", fixtures: receipts };
}
async function runHtmlFixture(cdp, navigate, spec) {
  const ui = workflowActions(cdp);
  const child = `document.querySelector('iframe[title="HTML preview"]')?.contentDocument`;
  const source = '[data-vr-pane-state="active"] .cm-content';
  const fixture = `<!doctype html><html><head><title>Authoring corpus</title></head><body>${spec.body ?? `<${spec.tag} ${spec.attrs}>${spec.inner}</${spec.tag}>`}<p id="neighbor">Untouched &amp; exact.</p><table id="table"><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table></body></html>`;
  console.log(JSON.stringify({ event: "journey_started", journey: "html-visual-authoring" }));
  await navigate("html");
  await waitFor(
    cdp,
    "selected document ready",
    `!!document.querySelector('[data-vr-tab-path][aria-selected="true"]')`,
  );
  const path = await evaluateJson(
    cdp,
    "HTML authoring identity",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]').dataset.vrTabPath`,
  );
  const baseline = await evaluateJson(
    cdp,
    "HTML baseline bytes",
    `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
  );
  await waitFor(
    cdp,
    "source toggle ready",
    `!!document.querySelector('button[aria-label="Toggle source"]')`,
  );
  if (
    !(await evaluateJson(cdp, "source open", `!!document.querySelector(${JSON.stringify(source)})`))
  )
    await ui.click('button[aria-label="Toggle source"]');
  await ui.replace(source, fixture);
  async function save(expected) {
    await ui.click('[data-vr-tab-path][aria-selected="true"]');
    await ui.shortcut("s");
    try {
      await waitFor(
        cdp,
        "HTML exact saved bytes",
        `window.__viewrightQaText.read(${JSON.stringify(path)})?.content === ${JSON.stringify(expected)} && !document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`,
        8000,
      );
    } catch (error) {
      throw Error(
        `${error.message}: ${JSON.stringify(await evaluateJson(cdp, "HTML save diff", `({expected:${JSON.stringify(expected)},disk:window.__viewrightQaText.read(${JSON.stringify(path)}),body:document.body.innerText.slice(-1000)})`))}`,
      );
    }
  }
  await save(fixture);
  await ui.click('button[aria-label="Toggle source"]');
  if (
    await evaluateJson(
      cdp,
      "interactive mode",
      `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
    )
  )
    await ui.click('button[role="switch"][aria-checked="true"]');
  async function childReady(text) {
    await waitFor(
      cdp,
      "safe child authored text",
      `(${child})?.body?.textContent.includes(${JSON.stringify(text)})`,
    );
  }
  async function edit(selector) {
    await waitFor(
      cdp,
      "prior HTML draft retired",
      `!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]') && !(${child})?.querySelector('.ProseMirror')`,
    );
    // Distinct OS double-click gestures must cross viewer's 500ms dedupe window.
    await sleep(550);
    await childReady("Untouched & exact.");
    await waitFor(
      cdp,
      "current fixture target topology painted",
      `(()=>{const actual=(${child})?.querySelector(${JSON.stringify(selector)});const expected=new DOMParser().parseFromString(window.__viewrightQaText.read(${JSON.stringify(path)}).content,'text/html').querySelector(${JSON.stringify(selector)});const shape=node=>node?[node.nodeName,node.nodeType===3?node.textContent:null,...[...node.childNodes].map(shape)]:null;return !!actual&&!!expected&&JSON.stringify(shape(actual))===JSON.stringify(shape(expected));})()`,
    );
    const point = await evaluateJson(
      cdp,
      "HTML authored block bounds",
      `(() => {const f=document.querySelector('iframe[title="HTML preview"]');const e=f.contentDocument.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing target '+f.contentDocument.body.innerHTML.slice(0,2000));e.scrollIntoView({block:'center',behavior:'instant'});const a=f.getBoundingClientRect(),b=e.getBoundingClientRect();return {x:a.left+b.left+Math.min(${spec.inset ?? 20},b.width/2),y:a.top+b.top+b.height/2};})()`,
    );
    await mouseDoubleClick(cdp, point.x, point.y);
    await waitFor(
      cdp,
      "actual HTML inline editor",
      `!!(${child})?.querySelector('.ProseMirror') && !!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]')`,
    );
    await sleep(300);
    if (spec.draftText)
      console.log(
        JSON.stringify({
          event: "html_draft_editor_observed",
          name: spec.name,
          stage: "mounted",
          state: await evaluateJson(
            cdp,
            "draft editor observation",
            `(()=>{const e=(${child}).querySelector('.ProseMirror');return {html:e?.outerHTML};})()`,
          ),
        }),
      );
  }
  async function selectBlock() {
    const point = await evaluateJson(
      cdp,
      "HTML inline caret",
      `(() => {const f=document.querySelector('iframe[title="HTML preview"]');const e=f.contentDocument.querySelector('.ProseMirror');e.focus();const a=f.getBoundingClientRect(),b=e.getBoundingClientRect();return {x:a.left+b.left+10,y:a.top+b.top+b.height/2};})()`,
    );
    await mouseClick(cdp, point.x, point.y);
    // Browser editing commands act in focused child document; application callbacks are not mocked.
    await cdp.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "a",
      code: "KeyA",
      commands: ["selectAll"],
      modifiers: process.platform === "darwin" ? 4 : 2,
    });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA" });
    return point;
  }
  async function replaceBlock(text) {
    const point = await selectBlock();
    await cdp.send("Input.insertText", { text });
    await waitFor(
      cdp,
      "local HTML draft reflects typing",
      `(${child})?.querySelector('.ProseMirror')?.textContent === ${JSON.stringify(text)}`,
    );
    if (spec.draftText)
      console.log(
        JSON.stringify({
          event: "html_draft_editor_observed",
          name: spec.name,
          stage: "typed",
          state: await evaluateJson(
            cdp,
            "typed draft editor observation",
            `(()=>{const e=(${child}).querySelector('.ProseMirror');return {html:e?.outerHTML};})()`,
          ),
        }),
      );
    return point;
  }
  await childReady(spec.originalText ?? "Original café");
  await edit("#author-target");
  await replaceBlock("Discard this draft");
  await ui.click('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Cancel"]');
  await waitFor(
    cdp,
    "Cancel closes without committing",
    `!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]') && (${child})?.querySelector('#author-target')?.textContent === ${JSON.stringify(spec.originalText ?? "Original café")}`,
  );
  await save(fixture);

  if (spec.action) {
    await edit(spec.editSelector ?? "#author-target");
    if (spec.draftText) await replaceBlock(spec.draftText);
    await waitFor(
      cdp,
      "contextual HTML structural controls",
      `(() => {const bar=document.querySelector('[role="toolbar"][aria-label="HTML block edit"]');const tag=(${child}).querySelector('.ProseMirror').tagName.toLowerCase();const has=name=>!!bar.querySelector('button[title="'+name+'"]');return has('More') && has('Column')===['td','th'].includes(tag) && has('Row')===['td','th'].includes(tag) && has('Item')===(tag==='li');})()`,
    );
    await ui.click('[role="toolbar"][aria-label="HTML block edit"] button[title="More"]');
    await waitFor(
      cdp,
      "structural Properties command available",
      `Array.from(document.querySelectorAll('[role="menuitem"]')).some(e=>e.textContent.trim()==='Properties')`,
    );
    await ui.click('[role="toolbar"][aria-label="HTML block edit"] button[title="More"]');
    if (spec.property) {
      async function properties() {
        await ui.click('[role="toolbar"][aria-label="HTML block edit"] button[title="More"]');
        await ui.button("Properties");
        await waitFor(
          cdp,
          "HTML property panel",
          `!!document.querySelector('[role="group"][aria-label="HTML properties"]')`,
        );
        const values = await evaluateJson(
          cdp,
          "authored property values",
          `(()=>{const group=document.querySelector('[role="group"][aria-label="HTML properties"]');return Object.fromEntries([...group.querySelectorAll('input[aria-label^="Attribute value: "]')].map(e=>[e.getAttribute('aria-label').slice(17),e.value]));})()`,
        );
        const expected = await evaluateJson(
          cdp,
          "authored property oracle",
          `Object.fromEntries([...new DOMParser().parseFromString(${JSON.stringify(fixture)},'text/html').querySelector(${JSON.stringify(spec.propertyTarget ?? "#author-target")}).attributes].map(a=>[a.name,a.value]))`,
        );
        if (JSON.stringify(values) !== JSON.stringify(expected))
          throw Error(
            `Authored attribute values mismatch: ${JSON.stringify({ values, expected })}`,
          );
      }
      await properties();
      if (spec.property.validate) {
        await ui.click('button[aria-label="Apply properties"]');
        await waitFor(
          cdp,
          "empty attribute rejected without closing",
          `!!document.querySelector('[role="group"][aria-label="HTML properties"]') && document.querySelector('[role="alert"]')?.textContent.includes('Attribute needs a name.')`,
        );
        await ui.click('button[aria-label="Cancel properties"]');
        await waitFor(
          cdp,
          "property cancel preserves edit session",
          `!document.querySelector('[role="group"][aria-label="HTML properties"]') && !!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]')`,
        );
        await properties();
        await ui.click('input[aria-label="Attribute name"]');
        await key(cdp, "Escape", "Escape", 27);
        await waitFor(
          cdp,
          "property input Escape preserves edit session",
          `!document.querySelector('[role="group"][aria-label="HTML properties"]') && !!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]')`,
        );
        await properties();
        await ui.click('input[aria-label="Attribute name"]');
        for (let i = 0; i < 12; i++) {
          if (
            await evaluateJson(
              cdp,
              "property keyboard focus",
              `document.activeElement?.getAttribute('aria-label') === 'Apply properties'`,
            )
          )
            break;
          await key(cdp, "Tab", "Tab", 9);
        }
        await waitFor(
          cdp,
          "native property action focus",
          `document.activeElement?.getAttribute('aria-label') === 'Apply properties'`,
        );
        await key(cdp, "Escape", "Escape", 27);
        await waitFor(
          cdp,
          "property action Escape preserves edit session",
          `!document.querySelector('[role="group"][aria-label="HTML properties"]') && !!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]')`,
        );
        const bytes = await evaluateJson(
          cdp,
          "property negative transitions keep disk",
          `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
        );
        if (bytes !== fixture) throw Error("Property negative transition wrote authored bytes");
        await properties();
      }
      if (spec.property.remove)
        await ui.click(`button[aria-label="Remove attribute: ${spec.property.name}"]`);
      else if (spec.property.existing) {
        await ui.replace(
          `input[aria-label="Attribute value: ${spec.property.name}"]`,
          spec.property.value,
        );
        await key(cdp, "Enter", "Enter", 13);
      } else {
        await ui.replace('input[aria-label="Attribute name"]', spec.property.name);
        await ui.replace('input[aria-label="Attribute value"]', spec.property.value);
        await ui.click('button[aria-label="Apply properties"]');
      }
    } else if (spec.prompt) {
      if (spec.prompt.select) await selectBlock();
      async function prompt() {
        if (spec.prompt.menu) {
          await ui.click(
            `[role="toolbar"][aria-label="HTML block edit"] button[title="${spec.prompt.menu}"]`,
          );
          await ui.button(spec.prompt.button);
        } else
          await ui.click(
            `[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="${spec.prompt.button}"]`,
          );
        await waitFor(
          cdp,
          "HTML prompt input",
          `!!document.querySelector('input[aria-label="${spec.prompt.label}"]')`,
        );
        const initial = await evaluateJson(
          cdp,
          "HTML prompt initial value",
          `document.querySelector('input[aria-label="${spec.prompt.label}"]').value`,
        );
        if (initial !== spec.prompt.initial)
          throw Error(
            `HTML prompt initial value mismatch: ${JSON.stringify({ actual: initial, expected: spec.prompt.initial })}`,
          );
      }
      await prompt();
      if (spec.prompt.validate) {
        const bounds = await evaluateJson(
          cdp,
          "HTML prompt visible bounds",
          `(()=>{const p=document.querySelector('[data-testid="html-rich-edit-prompt"]'),r=p.getBoundingClientRect();return {visible:r.width>0&&r.height>0&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,absolute:getComputedStyle(p).position==='absolute'};})()`,
        );
        if (!bounds.visible || !bounds.absolute)
          throw Error(`HTML prompt positioning mismatch: ${JSON.stringify(bounds)}`);
        await ui.replace(`input[aria-label="${spec.prompt.label}"]`, "https://discard.example");
        await ui.click('button[aria-label="Cancel prompt"]');
        await waitFor(
          cdp,
          "prompt Cancel keeps editor",
          `!document.querySelector('input[aria-label="${spec.prompt.label}"]') && !!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]')`,
        );
        await selectBlock();
        await prompt();
        await key(cdp, "Escape", "Escape", 27);
        await waitFor(
          cdp,
          "prompt input Escape keeps editor",
          `!document.querySelector('input[aria-label="${spec.prompt.label}"]') && !!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]')`,
        );
        await selectBlock();
        await prompt();
        await key(cdp, "Tab", "Tab", 9);
        await waitFor(
          cdp,
          "native prompt action focus",
          `document.activeElement?.getAttribute('aria-label')==='Apply prompt'`,
        );
        await key(cdp, "Escape", "Escape", 27);
        await waitFor(
          cdp,
          "prompt action Escape keeps editor",
          `!document.querySelector('input[aria-label="${spec.prompt.label}"]') && !!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]')`,
        );
        const bytes = await evaluateJson(
          cdp,
          "prompt dismissal keeps disk",
          `window.__viewrightQaText.read(${JSON.stringify(path)}).content`,
        );
        if (bytes !== fixture) throw Error("Prompt dismissal wrote authored bytes");
        await selectBlock();
        await prompt();
      }
      await ui.replace(`input[aria-label="${spec.prompt.label}"]`, spec.prompt.value);
      await ui.click('button[aria-label="Apply prompt"]');
      if (spec.prompt.done) {
        await waitFor(
          cdp,
          "link draft renders before Done",
          `!!(${child}).querySelector('#author-target a')`,
        );
        await ui.click('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Done"]');
      }
    } else if (spec.format) {
      await selectBlock();
      if (spec.selection) {
        await key(cdp, "ArrowLeft", "ArrowLeft", 37);
        for (let i = 0; i < spec.selection[0]; i++) await key(cdp, "ArrowRight", "ArrowRight", 39);
        for (let i = spec.selection[0]; i < spec.selection[1]; i++)
          await key(cdp, "ArrowRight", "ArrowRight", 39, 8);
      }
      await waitFor(
        cdp,
        "native HTML formatting selection",
        `(${child}).getSelection()?.toString() === ${JSON.stringify(spec.selectionText ?? (spec.selection ? "café" : "Original café"))}`,
      );
      if (spec.replaceSelectedText)
        await cdp.send("Input.insertText", { text: spec.replaceSelectedText });
      for (const operation of spec.format) {
        if (operation.menu) {
          await ui.click(
            `[role="toolbar"][aria-label="HTML rich edit"] button[title="${operation.menu}"]`,
          );
          if (operation.color) await ui.click(`button[aria-label="${operation.color}"]`);
          else await ui.button(operation.item);
        } else
          await ui.click(
            `[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="${operation.button}"]`,
          );
      }
      if (spec.name.startsWith("preserve-"))
        console.log(
          JSON.stringify({
            event: "html_inline_format_observed",
            name: spec.name,
            dom: await evaluateJson(
              cdp,
              "formatted target DOM",
              `(${child}).querySelector('#author-target')?.outerHTML`,
            ),
          }),
        );
      await waitFor(
        cdp,
        "live HTML format",
        `(${child}).querySelector(${JSON.stringify(spec.liveRender ?? spec.render)})?.textContent === ${JSON.stringify(spec.formattedText ?? spec.selectionText ?? (spec.selection ? "café" : "Original café"))}`,
      );
      if (spec.liveStrongText !== undefined)
        await waitFor(
          cdp,
          "only intended link text remains bold",
          `(${child}).querySelector('#author-target strong')?.textContent === ${JSON.stringify(spec.liveStrongText)}`,
        );
      if (spec.computedStyle) {
        const styles = await evaluateJson(
          cdp,
          "live HTML computed text style",
          `(()=>{const d=${child},s=d.defaultView.getComputedStyle(d.querySelector(${JSON.stringify(spec.render)}));return {fontFamily:s.fontFamily,fontSize:s.fontSize,color:s.color,backgroundColor:s.backgroundColor};})()`,
        );
        if (JSON.stringify(styles) !== JSON.stringify(spec.computedStyle))
          throw Error(`HTML computed style mismatch: ${JSON.stringify(styles)}`);
      }
      await ui.click('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Done"]');
    } else if (spec.button)
      await ui.click(
        `[role="toolbar"][aria-label="${spec.toolbar ?? "HTML block edit"}"] button[aria-label="${spec.button}"]`,
      );
    else {
      await ui.click(`[role="toolbar"][aria-label="HTML block edit"] button[title="${spec.menu}"]`);
      await ui.button(spec.action);
    }
    const after = fixture.replace(spec.body, spec.after);
    await waitFor(
      cdp,
      "structural draft retired",
      `!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]')`,
    );
    await save(after);
    async function rendered(expected, afterState) {
      await waitFor(
        cdp,
        "structural preview exact text",
        `(()=>{const doc=${child};if(!doc?.body)return false;const expected=new DOMParser().parseFromString(${JSON.stringify(expected)},'text/html').body.textContent;return [...doc.body.childNodes].filter(e=>!['SCRIPT','STYLE'].includes(e.nodeName)).map(e=>e.textContent).join('')===expected;})()`,
      );
      const topology = await evaluateJson(
        cdp,
        "HTML exact table/list topology",
        `(()=>{
        const actual=${child}, expected=new DOMParser().parseFromString(${JSON.stringify(expected)},'text/html');
        const structure=doc=>({tables:[...doc.querySelectorAll('table')].map(table=>({id:table.id,rows:[...table.querySelectorAll('tr')].filter(row=>row.closest('table')===table).map(row=>[...row.cells].map(cell=>({tag:cell.tagName,id:cell.id,text:cell.textContent,colspan:cell.colSpan,rowspan:cell.rowSpan})))})),lists:[...doc.querySelectorAll('ul,ol')].map(list=>({tag:list.tagName,id:list.id,items:[...list.children].filter(n=>n.tagName==='LI').map(n=>({id:n.id,text:n.textContent}))}))});
        return {actual:structure(actual),expected:structure(expected)};
      })()`,
      );
      if (JSON.stringify(topology.actual) !== JSON.stringify(topology.expected))
        throw Error(`Rendered structural topology mismatch: ${JSON.stringify(topology)}`);
      if (afterState && spec.attributes) {
        const attributes = await evaluateJson(
          cdp,
          "rendered property values",
          `Object.fromEntries(${JSON.stringify(Object.keys(spec.attributes))}.map(name=>[name,(${child}).querySelector(${JSON.stringify(spec.propertyTarget ?? "#author-target")}).getAttribute(name)]))`,
        );
        if (JSON.stringify(attributes) !== JSON.stringify(spec.attributes))
          throw Error(`Rendered property mismatch: ${JSON.stringify(attributes)}`);
      }
      if (afterState && spec.image)
        await waitFor(
          cdp,
          "saved image actually decoded",
          `(()=>{const image=(${child})?.querySelector("#author-target img");return image?.complete && image.naturalWidth===1 && image.naturalHeight===1;})()`,
        );
      if (afterState && spec.render)
        await waitFor(
          cdp,
          "structural element exists",
          `!!(${child})?.querySelector(${JSON.stringify(spec.render)})`,
        );
      if (afterState && spec.absent)
        await waitFor(
          cdp,
          "deleted element absent",
          `!!(${child})&&!(${child}).querySelector(${JSON.stringify(spec.absent)})`,
        );
    }
    await rendered(after, true);
    await ui.shortcut("z");
    if (spec.draftText) {
      const draft = fixture.replace("Original café", spec.draftText);
      await save(draft);
      await rendered(draft, false);
      await ui.shortcut("z");
    }
    await save(fixture);
    await rendered(fixture, false);
    await ui.shortcut("z", 10);
    if (spec.draftText) {
      const draft = fixture.replace("Original café", spec.draftText);
      await save(draft);
      await rendered(draft, false);
      await ui.shortcut("z", 10);
    }
    await save(after);
    await rendered(after, true);
    await navigate("html");
    await waitFor(
      cdp,
      "structural reload ready",
      `!!document.querySelector('iframe[title="Interactive HTML preview"],iframe[title="HTML preview"]')`,
    );
    if (
      await evaluateJson(
        cdp,
        "structural reloaded source",
        `!!document.querySelector(${JSON.stringify(source)})`,
      )
    )
      await ui.click('button[aria-label="Toggle source"]');
    if (
      await evaluateJson(
        cdp,
        "structural interactive mode",
        `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
      )
    )
      await ui.click('button[role="switch"][aria-checked="true"]');
    await rendered(after, true);
    const disk = await evaluateJson(
      cdp,
      "structural saved SHA",
      `window.__viewrightQaText.read(${JSON.stringify(path)})`,
    );
    if (disk.content !== after) throw Error("Structural edit changed unrelated bytes");
    await ui.click('button[aria-label="Toggle source"]');
    await ui.replace(source, baseline);
    await save(baseline);
    const receipt = {
      name: spec.name,
      status: "pass",
      sha256: disk.sourceSha256,
      outcomes: [
        spec.property
          ? "native-property-command"
          : spec.format
            ? spec.replaceSelectedText
              ? "native-text-edit"
              : "native-format-command"
            : "native-structural-command",
        "exact-render",
        "neighbor-byte-exact",
        spec.draftText ? "draft-and-structural-undo" : "single-undo",
        "redo",
        "save",
        "reload",
        "restore",
      ],
    };
    console.log(JSON.stringify({ event: "html_structural_fixture_completed", ...receipt }));
    return receipt;
  }
  let changed = fixture;
  const changedText = spec.renameOnly ? "Original café" : "Changed café";
  if (!spec.renameOnly) {
    await edit("#author-target");
    await replaceBlock("Changed café");
    await ui.click('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Done"]');
    await waitFor(
      cdp,
      "Done retires draft UI",
      `!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]') && !(${child})?.querySelector('.ProseMirror')`,
    );
    changed = fixture.replace("Original café", "Changed café");
    await childReady(changedText);
    await save(changed);
  }

  await edit("#author-target");
  await ui.click('[role="toolbar"][aria-label="HTML block edit"] button[title="Block type"]');
  await ui.button("<h2>");
  await waitFor(
    cdp,
    "live heading updates before commit",
    `(${child})?.querySelector('h2.ProseMirror')?.textContent === ${JSON.stringify(changedText)}`,
  );
  await ui.click('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Done"]');
  await waitFor(
    cdp,
    "Done retires draft UI",
    `!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]') && !(${child})?.querySelector('.ProseMirror')`,
  );
  const renamed = changed.replace(
    `<${spec.tag} ${spec.attrs}>${spec.renameOnly ? spec.inner : changedText}</${spec.tag}>`,
    `<h2 ${spec.attrs}>${spec.renameOnly ? spec.inner : changedText}</h2>`,
  );
  await save(renamed);
  await childReady(changedText);
  await ui.shortcut("z");
  await waitFor(
    cdp,
    "HTML undo restores paragraph",
    `(${child})?.querySelector('p#author-target')?.textContent === ${JSON.stringify(changedText)}`,
  );
  await save(changed);
  await ui.shortcut("z", 10);
  await waitFor(
    cdp,
    "HTML redo restores heading",
    `(${child})?.querySelector('h2#author-target')?.textContent === ${JSON.stringify(changedText)}`,
  );
  await save(renamed);

  await navigate("html");
  await waitFor(
    cdp,
    "reloaded HTML preview mounted",
    `!!document.querySelector('iframe[title="Interactive HTML preview"],iframe[title="HTML preview"]')`,
  );
  if (
    await evaluateJson(
      cdp,
      "reloaded source open",
      `!!document.querySelector(${JSON.stringify(source)})`,
    )
  )
    await ui.click('button[aria-label="Toggle source"]');
  if (
    await evaluateJson(
      cdp,
      "reloaded interactive mode",
      `!!document.querySelector('iframe[title="Interactive HTML preview"]')`,
    )
  )
    await ui.click('button[role="switch"][aria-checked="true"]');
  await waitFor(
    cdp,
    "saved HTML heading survives reload",
    `(${child})?.querySelector('h2#author-target')?.textContent === ${JSON.stringify(changedText)} && (${child})?.querySelector('#neighbor')?.textContent === 'Untouched & exact.'`,
  );
  const disk = await evaluateJson(
    cdp,
    "HTML corpus saved SHA",
    `window.__viewrightQaText.read(${JSON.stringify(path)})`,
  );
  if (disk.content !== renamed) throw Error("HTML authoring changed unrelated authored bytes");
  await ui.click('button[aria-label="Toggle source"]');
  await ui.replace(source, baseline);
  await save(baseline);
  const receipt = {
    status: "pass",
    name: spec.name,
    sha256: disk.sourceSha256,
    outcomes: [
      "real-child-edit",
      "cancel-no-write",
      "done-save",
      "rename",
      "undo",
      "redo",
      "reload",
      "head-and-neighbor-byte-exact",
    ],
  };
  console.log(
    JSON.stringify({ event: "journey_completed", journey: "html-visual-authoring", ...receipt }),
  );
  return receipt;
}
