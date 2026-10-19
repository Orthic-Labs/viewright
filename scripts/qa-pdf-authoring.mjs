import {
  evaluate,
  evaluateJson,
  mouseClick,
  screenshot,
  waitFor,
  qaScreenshotDir,
  keyTap,
  insertText,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const PATH = "D:\\ViewRight QA\\linked.pdf";
const DIRTY = `!!document.querySelector('[data-vr-tab-path][aria-selected="true"] [data-vr-tab-dirty-indicator]')`;
function regionExpression(point) {
  return `(()=>{const c=document.querySelector('[data-page="1"] canvas');if(!c?.width)return null;const r=c.getBoundingClientRect(),sx=c.width/r.width,sy=c.height/r.height,x=Math.max(0,Math.round((${point.x}-r.left-8)*sx)),y=Math.max(0,Math.round((${point.y}-r.top-45)*sy)),w=Math.min(c.width-x,Math.round(250*sx)),h=Math.min(c.height-y,Math.round(75*sy));const d=c.getContext('2d').getImageData(x,y,w,h).data;let dark=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>0&&d[i]<100&&d[i+1]<100&&d[i+2]<100)dark++;return {dark,x,y,width:w,height:h};})()`;
}

async function copyAsMarkdownViaPalette(cdp) {
  await evaluate(
    cdp,
    "capture clipboard",
    `(()=>{window.__vrCopied=null;const c=navigator.clipboard;const w=c.writeText.bind(c);c.writeText=(t)=>{window.__vrCopied=t;return Promise.resolve()};return true})()`,
  );
  await keyTap(cdp, { key: "p", code: "KeyP", windowsVirtualKeyCode: 80, modifiers: 10 });
  await waitFor(cdp, "palette open", `!!document.querySelector('[role="dialog"] input, [role="combobox"]')`);
  await insertText(cdp, "Copy as Markdown");
  await waitFor(cdp, "palette item", `!![...document.querySelectorAll('[role="option"]')].find((e)=>/Copy as Markdown/.test(e.textContent))`);
  await keyTap(cdp, { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await waitFor(cdp, "markdown copied", `typeof window.__vrCopied==='string'&&window.__vrCopied.length>0`);
  return evaluateJson(cdp, "copied markdown", `window.__vrCopied`);
}
export async function runPdfAuthoring(cdp, navigate) {
  const ui = workflowActions(cdp);
  await navigate("pdf");
  await waitFor(cdp, "PDF painted", `document.querySelector('[data-page="1"] canvas')?.width>0`);
  if (
    await evaluateJson(
      cdp,
      "PDF excludes text statistics",
      `!!document.querySelector('[data-vr-stats]')`,
    )
  )
    throw Error("PDF exposes text-only statistics");
  const baseline = await evaluate(
    cdp,
    "original PDF bytes",
    `window.__viewrightQa.originalPdfDiskLatin1(${JSON.stringify(PATH)})`,
  );
  if (!baseline?.startsWith("%PDF-")) throw Error("Original PDF bytes unavailable");
  const steps = [];
  for (const [size, text] of [
    [24, "PDF outcome first"],
    [32, "PDF outcome second"],
  ]) {
    await ui.click('[aria-label="Add text"]');
    await waitFor(
      cdp,
      "PDF annotation tool ready",
      `document.querySelector('[aria-label="Add text"]')?.getAttribute('aria-pressed')==='true'&&document.querySelector('[data-page="1"] .annotationEditorLayer')?.getBoundingClientRect().width>40`,
    );
    await ui.replace('input[aria-label="Added text size"]', String(size));
    const point = await evaluateJson(
      cdp,
      "native PDF placement",
      `(()=>{const r=document.querySelector('[data-page="1"] .annotationEditorLayer').getBoundingClientRect();return {x:r.left+80,y:r.top+${size === 24 ? 260 : 360}};})()`,
    );
    const beforeRaster = await evaluateJson(
      cdp,
      "annotation region before edit",
      regionExpression(point),
    );
    await mouseClick(cdp, point.x, point.y);
    await waitFor(
      cdp,
      "PDF text draft",
      `!!document.querySelector('.freeTextEditor [contenteditable="true"]')`,
    );
    await insertText(cdp, text);
    const painted = await evaluateJson(
      cdp,
      "PDF draft rendered",
      `(()=>{const e=document.querySelector('.freeTextEditor [contenteditable="true"]'),r=e.closest('.freeTextEditor').getBoundingClientRect();return {text:e.innerText,font:parseFloat(getComputedStyle(e).fontSize),left:r.left,top:r.top,bottom:r.bottom,scale:parseFloat(getComputedStyle(e).getPropertyValue("--total-scale-factor")),inputSize:Number(document.querySelector('input[aria-label="Added text size"]').value)};})()`,
    );
    if (
      painted.text !== text ||
      Math.abs(painted.left - point.x) > 12 ||
      point.y < painted.top - 12 ||
      point.y > painted.bottom + 12 ||
      painted.inputSize !== size ||
      Math.abs(painted.font - size * painted.scale) > 1
    )
      throw Error(`PDF draft mismatch: ${JSON.stringify({ painted, point, text })}`);
    await ui.click('[aria-label="Add text"]');
    await waitFor(
      cdp,
      "PDF text commit",
      `${DIRTY}&&document.querySelector('[aria-label="Add text"]')?.getAttribute('aria-pressed')==='false'`,
    );
    await ui.shortcut("s");
    await waitFor(
      cdp,
      "PDF saved",
      `!(${DIRTY})&&(window.__viewrightQa.pdfDiskLatin1(${JSON.stringify(PATH)})??'').includes('/FreeText')`,
    );
    const saved = await evaluateJson(
      cdp,
      "persisted PDF annotation",
      `window.__viewrightQa.pdfDiskLatin1(${JSON.stringify(PATH)})`,
    );
    if (!saved.startsWith(baseline))
      throw Error("PDF save replaced original bytes instead of incrementally updating");
    if (!saved.includes(text) || !new RegExp("(?:^|\\s)" + size + "(?:\\s|$)").test(saved))
      throw Error(`PDF text/font missing from saved bytes: ${text}, ${size}`);
    if (steps.length && !saved.includes("PDF outcome first"))
      throw Error("Second PDF save lost first text");
    await evaluateJson(
      cdp,
      "capture PDF generation",
      `(()=>{window.__qaPdfReloadCanvas=document.querySelector('[data-page="1"] canvas');return !!window.__qaPdfReloadCanvas;})()`,
    );
    await ui.shortcut("w");
    await waitFor(cdp, "saved PDF pane closed", `!window.__qaPdfReloadCanvas?.isConnected`);
    await ui.shortcut("t", 10);
    await waitFor(
      cdp,
      "PDF reopened saved annotations",
      `!window.__qaPdfReloadCanvas?.isConnected&&document.querySelector('[data-page="1"] canvas')?.width>0`,
    );
    await waitFor(
      cdp,
      "saved annotation paints in reopened raster",
      `(${regionExpression(point)})?.dark>${beforeRaster.dark + 20}`,
    );
    const reopenedRaster = await evaluateJson(
      cdp,
      "persisted annotation pixels",
      regionExpression(point),
    );
    const capture = await screenshot(cdp, qaScreenshotDir(), `viewright-pdf-authoring-${size}.png`);
    steps.push({
      size,
      text,
      painted,
      beforeRaster,
      reopenedRaster,
      screenshot: capture,
      savedBytes: saved.length,
    });
  }
  const pageWord = await evaluateJson(
    cdp,
    "page 1 text-layer word",
    `((document.querySelector('[data-page="1"] .textLayer')?.textContent||'').match(/[A-Za-z]{4,}/)||[''])[0]`,
  );
  const markdown = await copyAsMarkdownViaPalette(cdp);
  if (!pageWord || !markdown.includes(pageWord))
    throw Error(`PDF Copy as Markdown missing page text ${pageWord}: ${markdown.slice(0, 200)}`);
  const receipt = {
    status: "pass",
    baselineBytes: baseline?.length ?? 0,
    steps,
    outcomes: [
      "binary-format-hides-text-statistics",
      "native-text-size",
      "pointer-placement",
      "rendered-draft",
      "save",
      "second-save-preserves-first",
      "close-reopen",
      "copy-as-markdown",
    ],
  };
  console.log(JSON.stringify({ event: "pdf_authoring_workflow_completed", ...receipt }));
  return receipt;
}
