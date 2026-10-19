import { setTimeout as sleep } from "node:timers/promises";
import {
  evaluateJson,
  insertText,
  key,
  keyTap,
  mouseClick,
  mouseDoubleClick,
  waitFor,
  withFrameContext,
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
  // Locked-island survival: a container holding an unrepresentable child (custom element) stays
  // editable, and the child's source bytes are identical after the two-patch plan and after undo.
  const lockedChild = "<custom-widget data-k='1'><b>keep</b></custom-widget>";
  cases.push(
    {
      name: "wrap-sibling-of-locked-island",
      body: `<div id="box">${target}${lockedChild}</div>`,
      after: `<div id="box"><div>${target}</div>${lockedChild}</div>`,
      menu: "More",
      action: "Wrap block",
      render: "#box > div > p#author-target",
    },
    {
      name: "unwrap-container-with-locked-island",
      body: `<div id="author-target" style="padding:20px"><p>Original café</p>${lockedChild}</div>`,
      after: `<p>Original café</p>${lockedChild}`,
      inset: 2,
      menu: "More",
      action: "Unwrap block",
      absent: "#author-target",
      lockedBytes: lockedChild,
    },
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
  // #364: a protected <script> inside an editable container must be projected as a locked island
  // before sanitizing, so editing sibling text and pressing Done keeps its bytes identical.
  const protectedScript = `<script data-k='1'>window.__keep = "a < b && c";</script>`;
  cases.push({
    name: "text-edit-container-with-protected-script",
    body: `<div id="author-target"><p>Original</p>${protectedScript}</div>`,
    after: `<div id="author-target"><p>Hi</p>${protectedScript}</div>`,
    originalText: "Original",
    selection: [0, 8],
    selectionText: "Original",
    replaceSelectedText: "Hi",
    render: "#author-target p",
    formattedText: "Hi",
    action: "format",
    format: [],
    lockedBytes: protectedScript,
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

export async function runHtmlH1Lifecycle(cdp, navigate) {
  try {
    return await runHtmlFixture(cdp, navigate, {
      name: "h1-lifecycle",
      h1Lifecycle: true,
      originalText: "H1 lifecycle authored",
      body: '<h1 id="author-target" style="color:rgb(31, 53, 79);background-color:rgb(238, 229, 211)">H1 lifecycle authored</h1>',
    });
  } catch (error) {
    let diagnostic;
    try {
      diagnostic = await evaluateJson(
        cdp,
        "H1 lifecycle failure",
        `(() => {
          const f=document.querySelector('iframe[title="HTML preview"],iframe[title="Interactive HTML preview"]');
          const d=f?.contentDocument;
          return {frame:f?.title,srcdoc:f?.getAttribute('srcdoc'),
            heading:d?.querySelector('#author-target')?.outerHTML,
            editors:d?.querySelectorAll('.ProseMirror').length,
            parentEditors:document.querySelectorAll('.ProseMirror,[data-testid="html-safe-block-editor"]').length,
            toolbars:[...document.querySelectorAll('[role="toolbar"]')].map(e=>({label:e.getAttribute('aria-label'),bounds:e.getBoundingClientRect().toJSON(),text:e.textContent})),
            source:document.querySelector('[data-vr-pane-state="active"] .cm-content')?.textContent,
            body:document.body?.innerText?.slice(-1500)};
        })()`,
      );
    } catch (diagnosticError) {
      diagnostic = { unavailable: String(diagnosticError) };
    }
    throw Error(JSON.stringify({ journey: "html-h1-lifecycle", error: String(error), diagnostic }));
  }
}

async function runHtmlH1LifecycleFixture(
  cdp,
  { ui, child, source, fixture, baseline, path, save, edit, selectBlock, replaceBlock },
) {
  const q = JSON.stringify;
  const rich = '[role="toolbar"][aria-label="HTML rich edit"]';
  const block = '[role="toolbar"][aria-label="HTML block edit"]';
  const interactive = 'iframe[title="Interactive HTML preview"]';
  const preview = `document.querySelector('iframe[title="HTML preview"],iframe[title="Interactive HTML preview"]')`;
  const srcdoc = `(${preview})?.getAttribute('srcdoc')`;
  const marker = "Committed H1 lifecycle";
  const original = "H1 lifecycle authored";
  const dirty = `!!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`;
  const singleRoot = (tag) => `(() => {
    const d=(${child}), h=d?.querySelector('${tag}#author-target');
    const roots=d?.querySelectorAll('.ProseMirror');
    return !!h && roots?.length===1 && roots[0]===h && h.isContentEditable &&
      h.querySelectorAll('.ProseMirror').length===0 &&
      !document.querySelector('.ProseMirror,[data-testid="html-safe-block-editor"]');
  })()`;
  const authoredState = `(() => {
    const h=(${child})?.querySelector('#author-target'), next=h?.nextElementSibling;
    const style=h && h.ownerDocument.defaultView.getComputedStyle(h);
    return {color:style?.color,backgroundColor:style?.backgroundColor,fontSize:style?.fontSize,
      width:h?.getBoundingClientRect().width,height:h?.getBoundingClientRect().height,
      followingTop:next?.getBoundingClientRect().top};
  })()`;
  const closed = `!document.querySelector(${q(rich)}) && !document.querySelector(${q(block)}) &&
    !document.querySelector('.ProseMirror,[data-testid="html-safe-block-editor"]') &&
    !((${child})?.querySelector('.ProseMirror'))`;
  const receipts = {};

  async function mounted(tag, label) {
    await waitFor(cdp, label, `${singleRoot(tag)} && !!document.querySelector(${q(rich)})`);
  }
  async function colorsEqual(before, label) {
    await waitFor(
      cdp,
      label,
      `(() => {const s=${authoredState};
      return s.color===${q(before.color)} && s.backgroundColor===${q(before.backgroundColor)};})()`,
    );
    return evaluateJson(cdp, label, authoredState);
  }
  async function rename(before, canonical, label) {
    await ui.click(`${block} button[title="Block type"]`);
    await waitFor(
      cdp,
      `${label} H2 choice`,
      `[...document.querySelectorAll('[role="menuitem"]')].some(e=>e.textContent.trim()==='<h2>')`,
    );
    await ui.button("<h2>");
    // U3/U7: the live root changes; canonical preview bytes remain draft-free.
    await waitFor(
      cdp,
      label,
      `${singleRoot("h2")} && ${srcdoc}===${q(canonical)} &&
      document.querySelector(${q(`${block} button[title="Block type"]`)})?.textContent.includes('<h2>') &&
      (${authoredState}).fontSize!==${q(before.fontSize)}`,
    );
  }
  async function growDraft(tag, canonical, label) {
    const before = await evaluateJson(cdp, `${label} baseline`, authoredState);
    const lines = Array.from(
      { length: 8 },
      (_, i) => `${label} line ${i + 1}: authored draft must reflow in place.`,
    );
    await selectBlock();
    await waitFor(
      cdp,
      `${label} selects current draft`,
      `(() => {
      const h=(${child})?.querySelector('.ProseMirror'),s=(${child})?.getSelection();
      return !!h && !!s && h.contains(s.anchorNode) && h.contains(s.focusNode) &&
        s.toString()===h.textContent && s.toString().length>0;
    })()`,
    );
    await insertText(cdp, lines.join("\n"));
    // U5: typing must grow the editor AND move its actual following sibling.
    await waitFor(
      cdp,
      label,
      `(() => {const s=${authoredState},h=(${child})?.querySelector('.ProseMirror');
      return ${singleRoot(tag)} && ${q(lines)}.every(line=>h?.textContent.includes(line)) &&
        s.height>${before.height} && s.followingTop>${before.followingTop} && ${srcdoc}===${q(canonical)};})()`,
    );
    return { before, after: await evaluateJson(cdp, `${label} result`, authoredState) };
  }
  async function cancelSafe(canonical, label) {
    await ui.click(`${rich} button[aria-label="Cancel"]`);
    // U8: restore exact srcdoc, authored H1 & non-editable DOM after rename.
    await waitFor(
      cdp,
      label,
      `(() => {const h=(${child})?.querySelector('h1#author-target');
      return ${closed} && ${srcdoc}===${q(canonical)} && !!h && !h.isContentEditable &&
      !h.hasAttribute('contenteditable') && !h.classList.contains('ProseMirror') &&
      h.textContent===${q(original)} && !(${child})?.querySelector('h2#author-target');})()`,
    );
  }

  // Safe baseline exists before any editor mounts (U4).
  await waitFor(
    cdp,
    "authored H1 colors before mount",
    `(() => {const s=${authoredState};
    return !!s.color && !!s.backgroundColor && s.height>0 && (${child})?.querySelector('#neighbor') &&
    !(${child})?.querySelector('.ProseMirror');})()`,
  );
  const safeBefore = await evaluateJson(cdp, "authored H1 baseline", authoredState);
  const safeCanonical = await evaluateJson(cdp, "Safe pre-draft srcdoc", srcdoc);
  await edit("h1#author-target");
  await mounted("h1", "U7 Safe H1 single direct editor root");
  const safeMounted = await colorsEqual(safeBefore, "U4 Safe authored colors retained after mount");

  // U2: both portalled toolbars occupy the shared dock above the preview.
  const geometry = `(() => {
    const dock=document.querySelector('[data-vr-doc-bar]'), f=(${preview});
    const bars=[document.querySelector(${q(block)}),document.querySelector(${q(rich)})];
    const r=dock?.getBoundingClientRect(), p=f?.getBoundingClientRect();
    return {valid:!!r && r.width>0 && r.height>0 && !!p && p.width>0 && p.height>0 && p.top>=r.bottom-1 &&
      bars.every(b=>{const t=b?.getBoundingClientRect();return !!b && dock.contains(b) && t.width>0 && t.height>0 && t.top>=r.top-1 && t.bottom<=r.bottom+1;}) &&
      ${singleRoot("h1")} && (${authoredState}).width>0 && (${authoredState}).height>0 &&
      bars[1]?.querySelectorAll('button').length>=5 && ${srcdoc}?.includes(${q(original)}),
      dock:r?.toJSON(),preview:p?.toJSON(),bars:bars.map(b=>b?.getBoundingClientRect().toJSON())};
  })()`;
  await waitFor(cdp, "U2 dock contains both visible toolbars above preview", `(${geometry}).valid`);
  receipts.U2 = { safe: await evaluateJson(cdp, "U2 Safe dock geometry", geometry) };
  const safeFlow = await growDraft("h1", safeCanonical, "Safe reflow");
  await rename(safeMounted, safeCanonical, "U3/U7 Safe H1 to H2 draft-only remount");
  await cancelSafe(
    safeCanonical,
    "U8 Cancel renamed draft restores exact source & non-editable H1",
  );
  await edit("h1#author-target");
  await mounted("h1", "U7 Safe reopen restores one direct H1 editor");
  await cancelSafe(safeCanonical, "Safe reopened editor retired");
  receipts.U7 = { open: "h1", rename: "h2", reopen: "h1", count: 1, nested: 0 };
  receipts.U8 = { exactSrcdoc: true, nonEditableH1: true };

  // Observe the opaque Interactive child through CDP, as maintained Find QA does.
  // Resolve its current frame/context per probe so Source rebuilds cannot leave stale observers.
  const frameCdp = {
    async send(method, params) {
      if (method !== "Runtime.evaluate") throw Error(`Unexpected frame probe: ${method}`);
      const probe = await withFrameContext(
        cdp,
        interactive,
        { worldName: "qa-h1-lifecycle", contextMissing: "skip" },
        ({ send }) => send(method, params),
      );
      return probe.found ? probe.value : { result: { value: false } };
    },
  };
  async function interactiveReady(text, label) {
    await waitFor(
      cdp,
      `${label} parent`,
      `${closed} && !!document.querySelector(${q(interactive)}) &&
      ${srcdoc}?.includes(${q(text)}) && !document.querySelector(${q(source)})`,
    );
    await waitFor(
      frameCdp,
      `${label} child painted`,
      `(() => {
      const h=document.querySelector('h1#author-target'),r=h?.getBoundingClientRect();
      return document.readyState==='complete' && h?.textContent===${q(text)} &&
        r?.width>0 && r.height>0 && !h.isContentEditable && !document.querySelector('.ProseMirror');
    })()`,
    );
  }
  async function editInteractive(label) {
    await interactiveReady(original, label);
    // Preserve the viewer's 500ms dedupe interval between distinct native gestures.
    await sleep(550);
    const point = await evaluateJson(
      frameCdp,
      `${label} authored heading bounds`,
      `(() => {
      const h=document.querySelector('h1#author-target');h.scrollIntoView({block:'center',behavior:'instant'});
      const r=h.getBoundingClientRect();return {x:r.left+Math.min(20,r.width/2),y:r.top+r.height/2};
    })()`,
    );
    const frame = await evaluateJson(
      cdp,
      `${label} frame bounds`,
      `document.querySelector(${q(interactive)}).getBoundingClientRect().toJSON()`,
    );
    await mouseDoubleClick(cdp, frame.left + point.x, frame.top + point.y);
    await mounted("h1", `${label} U1 Safe in-frame editor handoff`);
    await waitFor(
      cdp,
      `${label} Safe switch explained by toast`,
      `[...document.querySelectorAll('.vr-toast-row')].some((row) => row.textContent.includes("Switched to Safe view to edit. Scripts do not run."))`,
    );
    await waitFor(
      cdp,
      `${label} Interactive retired during draft`,
      `!document.querySelector(${q(interactive)})`,
    );
  }

  await ui.click('button[role="switch"][aria-checked="false"]');
  await interactiveReady(original, "Interactive H1 before entry");
  const interactiveBefore = await evaluateJson(
    frameCdp,
    "authored Interactive H1 colors before mount",
    `(() => {
    const h=document.querySelector('h1#author-target'),s=getComputedStyle(h);
    return {color:s.color,backgroundColor:s.backgroundColor,fontSize:s.fontSize};
  })()`,
  );
  const interactiveCanonical = await evaluateJson(cdp, "Interactive pre-draft srcdoc", srcdoc);
  await editInteractive("Interactive first double-click");
  await waitFor(cdp, "U2 Interactive entry toolbars docked above preview", `(${geometry}).valid`);
  receipts.U2.interactive = await evaluateJson(cdp, "U2 Interactive entry dock geometry", geometry);
  const interactiveMounted = await colorsEqual(
    interactiveBefore,
    "U4 Interactive authored colors retained after Safe mount",
  );
  // Safe srcdoc differs from Interactive's bridge-bearing srcdoc; draft invariance uses its own baseline.
  const interactiveDraftCanonical = await evaluateJson(
    cdp,
    "Interactive handoff Safe pre-draft srcdoc",
    srcdoc,
  );
  await rename(
    interactiveMounted,
    interactiveDraftCanonical,
    "U3/U7 Interactive H1 to H2 live draft",
  );
  const interactiveFlow = await growDraft("h2", interactiveDraftCanonical, "Interactive reflow");
  await ui.click(`${rich} button[aria-label="Cancel"]`);
  await interactiveReady(original, "U1 Interactive returns after Cancel");
  await waitFor(
    cdp,
    "U1 Interactive Cancel preserves exact original srcdoc",
    `${srcdoc}===${q(interactiveCanonical)} &&
    !${srcdoc}?.includes('Interactive reflow line')`,
  );
  receipts.U3 = {
    safe: true,
    interactive: true,
    trigger: "<h2>",
    srcdocUnchanged: true,
    fontSizeChanged: true,
  };
  receipts.U4 = {
    safe: { before: safeBefore, mounted: safeMounted },
    interactive: { before: interactiveBefore, mounted: interactiveMounted },
  };
  receipts.U5 = { safe: safeFlow, interactive: interactiveFlow };

  await editInteractive("Interactive second double-click");
  await replaceBlock(marker);
  await ui.click(`${rich} button[aria-label="Done"]`);
  await interactiveReady(marker, "U1 Interactive returns after Done");
  await waitFor(
    cdp,
    "U1 Done commits exactly once without Save",
    `(${srcdoc}?.split(${q(marker)}).length-1)===1 && ${dirty} &&
    window.__viewrightQaText.read(${q(path)})?.content===${q(fixture)}`,
  );
  receipts.U1 = {
    doubleClickSafeEntry: true,
    cancelReturnsInteractive: true,
    doneReturnsInteractive: true,
  };

  // U6 deliberately occurs before any save of the committed block.
  const committed = fixture.replace(original, marker);
  await ui.click('button[aria-label="Toggle source"]');
  await waitFor(
    cdp,
    "U6 unsaved commit survives Source open",
    `document.querySelector(${q(source)})?.textContent===${q(committed)} && ${dirty} &&
    window.__viewrightQaText.read(${q(path)})?.content===${q(fixture)}`,
  );
  await ui.click('button[aria-label="Toggle source"]');
  await interactiveReady(marker, "U6 unsaved commit survives Source close & child rebuild");
  await waitFor(
    cdp,
    "U6 committed heading retained without disk write",
    `(() => {
    const d=new DOMParser().parseFromString(${srcdoc} ?? '', 'text/html');
    return d.querySelector('h1#author-target')?.textContent===${q(marker)} &&
      d.querySelector('#neighbor')?.textContent==='Untouched & exact.' &&
      (${srcdoc}?.split(${q(marker)}).length-1)===1 && ${dirty} &&
      window.__viewrightQaText.read(${q(path)})?.content===${q(fixture)};
  })()`,
  );
  receipts.U6 = { sourceOpen: true, sourceClose: true, unsaved: true, paintedHeading: true };

  await ui.click('button[aria-label="Toggle source"]');
  await waitFor(cdp, "restore source drawer ready", `!!document.querySelector(${q(source)})`);
  await ui.replace(source, baseline);
  // save() waits for the exact saved bytes, which also proves the editor holds the baseline.
  await save(baseline);
  const receipt = {
    journey: "html-h1-lifecycle",
    status: "pass",
    name: "h1-lifecycle",
    outcomes: receipts,
  };
  console.log(
    JSON.stringify({ event: "journey_completed", journey: "html-h1-lifecycle", ...receipt }),
  );
  return receipt;
}

async function runHtmlFixture(cdp, navigate, spec) {
  const ui = workflowActions(cdp);
  const child = `document.querySelector('iframe[title="HTML preview"]')?.contentDocument`;
  const source = '[data-vr-pane-state="active"] .cm-content';
  const fixture = `<!doctype html><html><head><title>Authoring corpus</title></head><body>${spec.body ?? `<${spec.tag} ${spec.attrs}>${spec.inner}</${spec.tag}>`}<p id="neighbor">Untouched &amp; exact.</p><table id="table"><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table></body></html>`;
  console.log(
    JSON.stringify({
      event: "journey_started",
      journey: spec.h1Lifecycle ? "html-h1-lifecycle" : "html-visual-authoring",
    }),
  );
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
  if (spec.h1Lifecycle)
    await waitFor(
      cdp,
      "H1 fixture source closed & preview ready",
      `!document.querySelector(${JSON.stringify(source)}) && document.querySelector('iframe[title="HTML preview"],iframe[title="Interactive HTML preview"]')?.getAttribute('srcdoc')?.includes(${JSON.stringify(spec.originalText)})`,
    );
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
      `(()=>{const actual=(${child})?.querySelector(${JSON.stringify(selector)});const expected=new DOMParser().parseFromString(window.__viewrightQaText.read(${JSON.stringify(path)}).content,'text/html').querySelector(${JSON.stringify(selector)});const kids=n=>[...n.childNodes].flatMap(c=>c.nodeName==='SCRIPT'?[]:c.nodeName.includes('-')?kids(c):[c]);const shape=node=>node?[node.nodeName,node.nodeType===3?node.textContent:null,...kids(node).map(shape)]:null;return !!actual&&!!expected&&JSON.stringify(shape(actual))===JSON.stringify(shape(expected));})()`,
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
    await keyTap(cdp, {
      key: "a",
      code: "KeyA",
      commands: ["selectAll"],
      modifiers: process.platform === "darwin" ? 4 : 2,
    });
    return point;
  }
  async function replaceBlock(text) {
    const point = await selectBlock();
    if (spec.lockedBytes && spec.selection) {
      // Whole-block select-all would also select the protected island; replace only the text range.
      await key(cdp, "ArrowLeft", "ArrowLeft", 37);
      for (let i = 0; i < spec.selection[0]; i++) await key(cdp, "ArrowRight", "ArrowRight", 39);
      for (let i = spec.selection[0]; i < spec.selection[1]; i++)
        await key(cdp, "ArrowRight", "ArrowRight", 39, 8);
      await insertText(cdp, text);
      await waitFor(
        cdp,
        "local HTML draft reflects typing",
        `(${child})?.querySelector('.ProseMirror')?.textContent?.startsWith(${JSON.stringify(text)})`,
      );
    } else {
      await insertText(cdp, text);
      // A protected island survives select-all replacement, so its text may follow the typed text.
      const typed = spec.lockedBytes
        ? `?.startsWith(${JSON.stringify(text)})`
        : ` === ${JSON.stringify(text)}`;
      await waitFor(
        cdp,
        "local HTML draft reflects typing",
        `(${child})?.querySelector('.ProseMirror')?.textContent${typed}`,
      );
    }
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
  if (spec.h1Lifecycle)
    return runHtmlH1LifecycleFixture(cdp, {
      ui,
      child,
      source,
      fixture,
      baseline,
      path,
      save,
      edit,
      selectBlock,
      replaceBlock,
    });
  await edit("#author-target");
  await replaceBlock("Discard this draft");
  await ui.click('[role="toolbar"][aria-label="HTML rich edit"] button[aria-label="Cancel"]');
  await waitFor(
    cdp,
    "Cancel closes without committing",
    `!document.querySelector('[role="toolbar"][aria-label="HTML rich edit"]') && (${child})?.querySelector('#author-target')?.textContent === ${JSON.stringify((spec.originalText ?? "Original café") + (spec.lockedBytes && !/^<script/i.test(spec.lockedBytes) ? spec.lockedBytes.replace(/<[^>]*>/g, "") : "") /* the safe preview never paints scripts */)}`,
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
        await insertText(cdp, spec.replaceSelectedText);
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
        `(()=>{const doc=${child};if(!doc?.body)return false;const parsed=new DOMParser().parseFromString(${JSON.stringify(expected)},'text/html');parsed.querySelectorAll('script,style').forEach(n=>n.remove());const expected=parsed.body.textContent;return [...doc.body.childNodes].filter(e=>!['SCRIPT','STYLE'].includes(e.nodeName)).map(e=>e.textContent).join('')===expected;})()`,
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
    if (spec.lockedBytes && !disk.content.includes(spec.lockedBytes))
      throw Error("Locked island bytes changed across edit/undo/redo/reload");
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
