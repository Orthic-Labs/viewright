import {
  evaluateJson,
  key,
  mouseClick,
  mouseDrag,
  waitFor,
  waitForAnimationFrames,
} from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

const IMAGE = '[data-vr-pane-state="active"] [data-rk-image-printable]';
const IMAGE_STAGE = '[data-vr-pane-state="active"] [data-rk-image-stage]';
const TAB = '[data-vr-tab-path][aria-selected="true"]';
const DIRTY = `${TAB} [data-vr-tab-dirty-indicator]`;
const FABRIC_CANVAS = `${IMAGE_STAGE} canvas.lower-canvas`;
const TEXT_TOGGLE = 'button[title="Add text"][aria-pressed]';
const TEXT_PANEL_ADD = 'button[title="Add text"]:not([aria-pressed])';
const PDF_PAGE = '[data-vr-pane-state="active"] [data-page="1"]';
const PDF_CANVAS = `${PDF_PAGE} canvas`;
const PDF_PAGE_TWO_CANVAS = '[data-vr-pane-state="active"] [data-page="2"] canvas';

function canvasSelectorExpression() {
  return `document.querySelector(${JSON.stringify(FABRIC_CANVAS)}) ?? document.querySelector(${JSON.stringify(`${IMAGE_STAGE} canvas`)})`;
}

async function canvasSnapshot(cdp, label) {
  return evaluateJson(
    cdp,
    label,
    `(() => { const canvas = ${canvasSelectorExpression()}; return canvas?.width && canvas?.height ? canvas.toDataURL("image/png") : null; })()`,
  );
}

async function canvasDiagnostics(cdp, label) {
  return evaluateJson(
    cdp,
    label,
    `(() => ({ canvases: [...document.querySelectorAll(${JSON.stringify(`${IMAGE_STAGE} canvas`)})].map((canvas) => ({ className: canvas.className, width: canvas.width, height: canvas.height, cssWidth: canvas.getBoundingClientRect().width, cssHeight: canvas.getBoundingClientRect().height, dataUrlLength: canvas.width && canvas.height ? canvas.toDataURL("image/png").length : 0 })), inputValue: document.querySelector('input[placeholder="select text"]')?.value ?? null, textMode: document.querySelector(${JSON.stringify(TEXT_TOGGLE)})?.getAttribute('aria-pressed') ?? null, deleteDisabled: document.querySelector('button[title="Delete text"]')?.disabled ?? null }))()`,
  );
}

async function waitForCanvasDelta(cdp, label, previous) {
  try {
    await waitFor(
      cdp,
      label,
      `(() => { const canvas = ${canvasSelectorExpression()}; return !!canvas?.width && !!canvas?.height && canvas.toDataURL("image/png") !== ${JSON.stringify(previous)}; })()`,
      8_000,
    );
  } catch (error) {
    const diagnostics = await canvasDiagnostics(cdp, `${label} timeout diagnostics`);
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}: ${JSON.stringify(diagnostics)}`,
    );
  }
}

async function waitForCanvasExact(cdp, label, expected) {
  try {
    await waitFor(
      cdp,
      label,
      `(() => { const canvas = ${canvasSelectorExpression()}; return !!canvas?.width && !!canvas?.height && canvas.toDataURL("image/png") === ${JSON.stringify(expected)}; })()`,
      8_000,
    );
  } catch (error) {
    const actual = await canvasSnapshot(cdp, `${label} actual PNG`);
    const diagnostics = await canvasDiagnostics(cdp, `${label} exact timeout diagnostics`);
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}: ${JSON.stringify({ expectedLength: expected?.length ?? 0, actualLength: actual?.length ?? 0, equal: actual === expected, diagnostics })}`,
    );
  }
}

async function clickBlankImageStage(cdp) {
  const point = await evaluateJson(
    cdp,
    "blank image stage point",
    `(() => {
      const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)});
      if (!stage) return null;
      const s=stage.getBoundingClientRect();
      const overlays=[...stage.querySelectorAll('canvas')].map((el)=>el.getBoundingClientRect());
      const candidates=[
        {x:s.left+8,y:s.top+8},
        {x:s.right-8,y:s.top+8},
        {x:s.left+8,y:s.bottom-8},
        {x:s.right-8,y:s.bottom-8},
      ];
      return candidates.find((p)=>overlays.every((r)=>p.x<r.left||p.x>r.right||p.y<r.top||p.y>r.bottom)) ?? candidates[0];
    })()`,
  );
  if (!point) throw new Error("Image stage unavailable for blank focus");
  await mouseClick(cdp, point.x, point.y);
}

async function pdfCanvasBounds(cdp, label) {
  return evaluateJson(
    cdp,
    label,
    `(() => { const canvas=document.querySelector(${JSON.stringify(PDF_CANVAS)}); if (!canvas?.width) return null; const r=canvas.getBoundingClientRect(); return {width:r.width,height:r.height,pixels:canvas.toDataURL("image/png").length}; })()`,
  );
}

async function stablePdfCanvasBounds(
  cdp,
  label,
  { expectedAspect = null, requiredFit = null } = {},
) {
  let previous = null;
  let stableFrames = 0;
  for (let frame = 0; frame < 120; frame += 1) {
    const current = await evaluateJson(
      cdp,
      label,
      `(() => {
        const canvas = document.querySelector(${JSON.stringify(PDF_CANVAS)});
        const slot = canvas?.closest('[data-page]');
        const canvasRect = canvas?.getBoundingClientRect();
        const slotRect = slot?.getBoundingClientRect();
        const fit = ${JSON.stringify(requiredFit)};
        const fitSelector = fit === 'page' ? 'button[aria-label="Fit full page"]' : fit === 'width' ? 'button[aria-label="Fit to width"]' : null;
        if (!canvas?.width || !canvasRect?.width || !slotRect?.width) return null;
        return {
          width: canvasRect.width,
          height: canvasRect.height,
          pixels: canvas.toDataURL('image/png').length,
          intrinsicWidth: canvas.width,
          intrinsicHeight: canvas.height,
          slotWidth: slotRect.width,
          slotHeight: slotRect.height,
          fitCommitted: !fitSelector || document.querySelector(fitSelector)?.getAttribute('aria-pressed') === 'true',
        };
      })()`,
    );
    const geometryReady =
      current &&
      current.fitCommitted &&
      Math.abs(current.width - current.slotWidth) < 1.5 &&
      Math.abs(current.height - current.slotHeight) < 1.5;
    const aspectReady =
      expectedAspect == null ||
      (current &&
        Math.abs(current.width / current.height - expectedAspect) <=
          Math.max(0.03, expectedAspect * 0.03));
    if (
      geometryReady &&
      aspectReady &&
      previous &&
      Math.abs(current.width - previous.width) < 0.5 &&
      Math.abs(current.height - previous.height) < 0.5 &&
      Math.abs(current.slotWidth - previous.slotWidth) < 0.5 &&
      Math.abs(current.slotHeight - previous.slotHeight) < 0.5 &&
      current.intrinsicWidth === previous.intrinsicWidth &&
      current.intrinsicHeight === previous.intrinsicHeight
    ) {
      stableFrames += 1;
      if (stableFrames >= 3) return current;
    } else {
      stableFrames = 0;
    }
    previous = current;
    await waitForAnimationFrames(cdp, `${label} settle frame`, 1);
  }
  throw new Error(`${label} did not settle: ${JSON.stringify(previous)}`);
}

/**
 * Adds image outcomes plus PDF reader/search/view outcomes to existing browser coverage. PDF & DOCX
 * byte/reopen journeys remain owned by dedicated authoring workflows.
 */
export async function runFormatsConsolidation(cdp, navigate) {
  const ui = workflowActions(cdp);

  await navigate("image");
  await waitFor(
    cdp,
    "image decoded for native edit consolidation",
    `(() => { const image=document.querySelector(${JSON.stringify(IMAGE)}); return image?.complete&&image.naturalWidth>0&&image.naturalHeight>0; })()`,
  );
  await waitForAnimationFrames(cdp, "image canvas paint", 4);
  await ui.click(TEXT_TOGGLE);
  await waitFor(
    cdp,
    "image text panel",
    `!!document.querySelector('input[placeholder="select text"]:not([disabled])')`,
  );
  await waitFor(
    cdp,
    "image text canvas",
    `!!(${canvasSelectorExpression()})?.width&&!!(${canvasSelectorExpression()})?.height`,
  );
  const initialTextCanvas = await canvasSnapshot(cdp, "initial image text render");
  if (!initialTextCanvas)
    throw new Error(
      `Image edit overlay canvas unavailable: ${JSON.stringify(await canvasDiagnostics(cdp, "image canvas diagnostics"))}`,
    );
  await ui.replace('input[placeholder="select text"]', "Formats outcome");
  await waitForCanvasDelta(cdp, "image text pixels after input", initialTextCanvas);
  const firstTextCanvas = await canvasSnapshot(cdp, "first image text render");
  if (!firstTextCanvas || firstTextCanvas === initialTextCanvas)
    throw new Error(
      `Image text edit did not change rendered pixels: ${JSON.stringify(await canvasDiagnostics(cdp, "image input canvas diagnostics"))}`,
    );
  if (
    !(await evaluateJson(
      cdp,
      "image tab dirtied by text",
      `!!document.querySelector(${JSON.stringify(DIRTY)})`,
    ))
  )
    throw new Error("Image text edit did not mark its tab dirty");

  // A focused toolbar input owns Delete; move one position left from its end, then delete the
  // final character while retaining selected text.
  await ui.click('input[placeholder="select text"]');
  await key(cdp, "End", "End", 35);
  await key(cdp, "ArrowLeft", "ArrowLeft", 37);
  await key(cdp, "Delete", "Delete", 46);
  await waitFor(
    cdp,
    "focused image text input owns Delete",
    `document.querySelector('input[placeholder="select text"]')?.value==='Formats outcom'&&!!document.querySelector('button[title="Delete text"]:not([disabled])')`,
  );
  await waitForCanvasDelta(cdp, "image text pixels after Delete", firstTextCanvas);
  const focusedInputCanvas = await canvasSnapshot(cdp, "focused image input render");
  if (focusedInputCanvas === firstTextCanvas)
    throw new Error(
      `Focused Delete did not update image text: ${JSON.stringify(await canvasDiagnostics(cdp, "image Delete canvas diagnostics"))}`,
    );

  await ui.click(TEXT_PANEL_ADD);
  await waitForCanvasDelta(cdp, "second image text pixels", focusedInputCanvas);
  const secondTextCanvas = await canvasSnapshot(cdp, "second image text render");
  if (!secondTextCanvas || secondTextCanvas === focusedInputCanvas)
    throw new Error("Second image text layer did not render");

  // Focus a measured blank stage point outside Fabric canvases; stage pointer-down focuses the
  // active document pane while selected text remains owned by image editor.
  await clickBlankImageStage(cdp);
  await waitFor(
    cdp,
    "image Delete focus stays in document pane",
    `(() => { const active=document.activeElement; const outside=!active?.closest?.('input,textarea,select,[contenteditable="true"]'); const pane=active?.closest?.('[data-vr-pane-state="active"]') ?? (active?.matches?.('[data-vr-pane-state="active"]') ? active : null); return outside&&!!pane&&document.querySelector(${JSON.stringify(TEXT_TOGGLE)})?.getAttribute('aria-pressed')==='true'&&document.querySelector('button[title="Delete text"]')?.disabled===false; })()`,
  );
  await key(cdp, "Delete", "Delete", 46);
  await waitFor(
    cdp,
    "image selected text deletion",
    `document.querySelector('button[title="Delete text"]')?.disabled===true`,
  );
  await waitForCanvasDelta(cdp, "image deletion pixels", secondTextCanvas);
  const deletedCanvas = await canvasSnapshot(cdp, "image after delete");
  if (deletedCanvas === secondTextCanvas)
    throw new Error(
      `Image Delete left selected layer painted: ${JSON.stringify(await canvasDiagnostics(cdp, "image delete canvas diagnostics"))}`,
    );
  await ui.click('button[title="Undo last edit"]');
  await waitFor(
    cdp,
    "image undo restores text",
    `document.querySelector('button[title="Redo edit"]')?.disabled===false`,
  );
  const restoredTextPoint = await evaluateJson(
    cdp,
    "restored image text selection point",
    `(() => { const r=document.querySelector(${JSON.stringify(IMAGE)}).getBoundingClientRect(); return {x:r.left+r.width*.535,y:r.top+r.height*.535}; })()`,
  );
  await mouseClick(cdp, restoredTextPoint.x, restoredTextPoint.y);
  await waitFor(
    cdp,
    "image undo reselects restored text layer",
    `document.querySelector('input[placeholder="select text"]')?.value==='Text'`,
  );
  await waitForCanvasExact(cdp, "image undo exact pixels", secondTextCanvas);
  const undoneCanvas = await canvasSnapshot(cdp, "image undo render");
  if (undoneCanvas !== secondTextCanvas)
    throw new Error("Image Undo did not restore rendered text");
  await ui.click('button[title="Redo edit"]');
  await waitFor(
    cdp,
    "image redo removes text",
    `document.querySelector('button[title="Undo last edit"]')?.disabled===false`,
  );
  await waitForCanvasExact(cdp, "image redo exact pixels", deletedCanvas);
  const redoneCanvas = await canvasSnapshot(cdp, "image redo render");
  if (redoneCanvas !== deletedCanvas) throw new Error("Image Redo did not restore deletion");

  // Transform gestures belong to view mode; text mode routes the same pointer to Fabric editing.
  await ui.click(TEXT_TOGGLE);
  const beforeRotate = await evaluateJson(
    cdp,
    "image dimensions before rotation",
    `(() => { const r=document.querySelector(${JSON.stringify(IMAGE)}).getBoundingClientRect(); return {width:r.width,height:r.height}; })()`,
  );
  await ui.click('button[title="Rotate right"]');
  await waitFor(
    cdp,
    "image quarter-turn render",
    `(() => { const r=document.querySelector(${JSON.stringify(IMAGE)}).getBoundingClientRect(); return Math.abs(r.width-${beforeRotate.height})<2&&Math.abs(r.height-${beforeRotate.width})<2; })()`,
  );

  // Rotation can leave a portrait fixture smaller than stage. Increase through the real toolbar
  // until panning has measured overflow, bounded to eight native actions.
  let zoomedForPan = false;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await ui.click('button[title="Zoom in"]');
    await waitForAnimationFrames(cdp, "image zoom paint", 3);
    const geometry = await evaluateJson(
      cdp,
      "image zoom overflow geometry",
      `(() => { const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)})?.getBoundingClientRect(); const image=document.querySelector(${JSON.stringify(IMAGE)})?.getBoundingClientRect(); return {stage:stage&&{width:stage.width,height:stage.height},image:image&&{width:image.width,height:image.height},zoom:document.querySelector('select[aria-label="Zoom percent"]')?.value??null}; })()`,
    );
    if (
      geometry.stage &&
      geometry.image &&
      (geometry.image.width > geometry.stage.width + 50 ||
        geometry.image.height > geometry.stage.height + 50)
    ) {
      zoomedForPan = true;
      break;
    }
  }
  if (!zoomedForPan)
    throw new Error(
      `Image toolbar zoom did not produce panning overflow: ${JSON.stringify(await evaluateJson(cdp, "image zoom overflow failure", `(() => { const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)})?.getBoundingClientRect(); const image=document.querySelector(${JSON.stringify(IMAGE)})?.getBoundingClientRect(); return {stage:stage&&{width:stage.width,height:stage.height},image:image&&{width:image.width,height:image.height},zoom:document.querySelector('select[aria-label="Zoom percent"]')?.value??null}; })()`))}`,
    );
  const wheelPoint = await evaluateJson(
    cdp,
    "image pointer zoom point",
    // Use viewport center after rotation: zoomAtPoint clamps offsets to the rotated image bounds,
    // so an edge point can legitimately drift when the fixture is already near a clamp boundary.
    `(() => { const r=document.querySelector(${JSON.stringify(IMAGE_STAGE)}).getBoundingClientRect(); return {x:r.left+r.width*.5,y:r.top+r.height*.5}; })()`,
  );
  const beforeWheel = await evaluateJson(
    cdp,
    "image transform before pointer zoom",
    `(() => { const image=document.querySelector(${JSON.stringify(IMAGE)}); const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)}); const r=image?.getBoundingClientRect(); const transform=[...stage?.querySelectorAll('div') ?? []].find((el)=>el.style.transform.includes('scale(')); return {zoom:document.querySelector('select[aria-label="Zoom percent"]')?.value ?? null,image:r?{left:r.left,top:r.top,width:r.width,height:r.height}:null,transform:transform?.style.transform ?? null,hit:document.elementFromPoint(${wheelPoint.x},${wheelPoint.y})?.outerHTML?.slice(0,180) ?? null}; })()`,
  );
  const beforeAnchor = await evaluateJson(
    cdp,
    "image bounds before pointer zoom",
    `(() => { const r=document.querySelector(${JSON.stringify(IMAGE)}).getBoundingClientRect(); return {left:r.left,top:r.top,width:r.width,height:r.height}; })()`,
  );
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseWheel",
    x: wheelPoint.x,
    y: wheelPoint.y,
    deltaY: -120,
    deltaX: 0,
  });
  try {
    await waitFor(
      cdp,
      "image pointer zoom changes real view",
      `(() => { const image=document.querySelector(${JSON.stringify(IMAGE)}); const r=image?.getBoundingClientRect(); const zoom=document.querySelector('select[aria-label="Zoom percent"]')?.value ?? null; return !!r&&((zoom!==${JSON.stringify(beforeWheel.zoom)})||Math.abs(r.left-${beforeWheel.image.left})>1||Math.abs(r.top-${beforeWheel.image.top})>1||Math.abs(r.width-${beforeWheel.image.width})>1||Math.abs(r.height-${beforeWheel.image.height})>1); })()`,
      8_000,
    );
  } catch (error) {
    const diagnostic = await evaluateJson(
      cdp,
      "image pointer zoom failure diagnostics",
      `(() => { const image=document.querySelector(${JSON.stringify(IMAGE)}); const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)}); const r=image?.getBoundingClientRect(); const transform=[...stage?.querySelectorAll('div') ?? []].find((el)=>el.style.transform.includes('scale(')); return {zoom:document.querySelector('select[aria-label="Zoom percent"]')?.value ?? null,image:r?{left:r.left,top:r.top,width:r.width,height:r.height}:null,transform:transform?.style.transform ?? null,hit:document.elementFromPoint(${wheelPoint.x},${wheelPoint.y})?.outerHTML?.slice(0,180) ?? null}; })()`,
    );
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}: ${JSON.stringify({ beforeWheel, diagnostic })}`,
    );
  }
  const afterWheel = await evaluateJson(
    cdp,
    "image transform after pointer zoom",
    `(() => { const image=document.querySelector(${JSON.stringify(IMAGE)}); const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)}); const r=image?.getBoundingClientRect(); const transform=[...stage?.querySelectorAll('div') ?? []].find((el)=>el.style.transform.includes('scale(')); return {zoom:document.querySelector('select[aria-label="Zoom percent"]')?.value ?? null,image:r?{left:r.left,top:r.top,width:r.width,height:r.height}:null,transform:transform?.style.transform ?? null,hit:document.elementFromPoint(${wheelPoint.x},${wheelPoint.y})?.outerHTML?.slice(0,180) ?? null}; })()`,
  );
  if (
    afterWheel.zoom === beforeWheel.zoom &&
    JSON.stringify(afterWheel.image) === JSON.stringify(beforeWheel.image) &&
    afterWheel.transform === beforeWheel.transform
  )
    throw new Error(
      `Image pointer zoom did not update rendered transform: ${JSON.stringify({ beforeWheel, afterWheel })}`,
    );
  const afterAnchor = await evaluateJson(
    cdp,
    "image bounds after pointer zoom",
    `(() => { const r=document.querySelector(${JSON.stringify(IMAGE)}).getBoundingClientRect(); return {left:r.left,top:r.top,width:r.width,height:r.height}; })()`,
  );
  const beforeRelative = {
    x: (wheelPoint.x - beforeAnchor.left) / beforeAnchor.width,
    y: (wheelPoint.y - beforeAnchor.top) / beforeAnchor.height,
  };
  const afterRelative = {
    x: (wheelPoint.x - afterAnchor.left) / afterAnchor.width,
    y: (wheelPoint.y - afterAnchor.top) / afterAnchor.height,
  };
  const beforeImageZoom = Number(beforeWheel.zoom?.replace?.("%", ""));
  const afterImageZoom = Number(afterWheel.zoom?.replace?.("%", ""));
  const widthRatio = afterAnchor.width / beforeAnchor.width;
  const expectedRatio = afterImageZoom / beforeImageZoom;
  if (
    !Number.isFinite(beforeImageZoom) ||
    !Number.isFinite(afterImageZoom) ||
    !(afterImageZoom > beforeImageZoom) ||
    Math.abs(widthRatio - expectedRatio) > 0.04 ||
    Math.abs(beforeRelative.x - afterRelative.x) > 0.02 ||
    Math.abs(beforeRelative.y - afterRelative.y) > 0.02
  )
    throw new Error(
      `Image pointer zoom drifted from its anchor: ${JSON.stringify({
        wheelPoint,
        beforeWheel,
        afterWheel,
        beforeAnchor,
        afterAnchor,
        beforeRelative,
        afterRelative,
        widthRatio,
        expectedRatio,
      })}`,
    );
  const beforePan = await evaluateJson(
    cdp,
    "image transform before pointer pan",
    `(() => { const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)}); const owner=[...stage.querySelectorAll("div")].find((el)=>el.style.transform.includes("translate(-50%, -50%)")); const image=document.querySelector(${JSON.stringify(IMAGE)}); const sr=stage.getBoundingClientRect(); const ir=image.getBoundingClientRect(); const start={x:sr.left+sr.width*.5,y:sr.top+sr.height*.5}; return {transform:owner?.style.transform??null,ownerRect:owner?.getBoundingClientRect()??null,stage:{left:sr.left,top:sr.top,width:sr.width,height:sr.height},image:{left:ir.left,top:ir.top,width:ir.width,height:ir.height},overflow:{x:ir.width>sr.width+20,y:ir.height>sr.height+20},hit:document.elementFromPoint(start.x,start.y)?.outerHTML?.slice(0,180)??null,start}; })()`,
  );
  if (!beforePan.transform || (!beforePan.overflow.x && !beforePan.overflow.y))
    throw new Error(`Image pointer pan has no zoomed overflow: ${JSON.stringify(beforePan)}`);
  const panPoint = await evaluateJson(
    cdp,
    "image pointer pan points",
    `(() => { const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)}).getBoundingClientRect(); const image=document.querySelector(${JSON.stringify(IMAGE)}).getBoundingClientRect(); const dx=image.width>stage.width+20?Math.min(stage.width*.18,stage.width*.24):0; const dy=image.height>stage.height+20?Math.min(stage.height*.18,stage.height*.24):0; const start={x:stage.left+stage.width*.5,y:stage.top+stage.height*.5}; return [start,{x:start.x+dx,y:start.y+dy}]; })()`,
  );
  await mouseDrag(cdp, panPoint);
  try {
    await waitFor(
      cdp,
      "image pointer pan changes actual transform owner",
      `(() => { const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)}); const owner=[...stage.querySelectorAll("div")].find((el)=>el.style.transform.includes("translate(-50%, -50%)")); return !!owner&&owner.style.transform!==${JSON.stringify(beforePan.transform)}; })()`,
      8_000,
    );
  } catch (error) {
    const diagnostic = await evaluateJson(
      cdp,
      "image pointer pan failure diagnostics",
      `(() => { const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)}); const owner=[...stage.querySelectorAll("div")].find((el)=>el.style.transform.includes("translate(-50%, -50%)")); const image=document.querySelector(${JSON.stringify(IMAGE)}); const sr=stage.getBoundingClientRect(); const ir=image.getBoundingClientRect(); return {before:${JSON.stringify(beforePan)},after:owner?.style.transform??null,ownerRect:owner?.getBoundingClientRect()??null,image:{left:ir.left,top:ir.top,width:ir.width,height:ir.height},hit:document.elementFromPoint(${panPoint[0].x},${panPoint[0].y})?.outerHTML?.slice(0,180)??null}; })()`,
    );
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}: ${JSON.stringify(diagnostic)}`,
    );
  }
  const afterPan = await evaluateJson(
    cdp,
    "image transform after pointer pan",
    `(() => { const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)}); const owner=[...stage.querySelectorAll("div")].find((el)=>el.style.transform.includes("translate(-50%, -50%)")); return owner?.style.transform??null; })()`,
  );
  if (afterPan === beforePan.transform)
    throw new Error(
      `Image pointer pan did not move zoomed content: ${JSON.stringify({ beforePan, afterPan, panPoint })}`,
    );
  const panBounds = await evaluateJson(
    cdp,
    "image pointer pan bounds",
    `(() => { const image=document.querySelector(${JSON.stringify(IMAGE)}).getBoundingClientRect(); const stage=document.querySelector(${JSON.stringify(IMAGE_STAGE)}).getBoundingClientRect(); return {image,stage}; })()`,
  );
  const horizontalGap =
    beforePan.overflow.x &&
    (panBounds.image.right < panBounds.stage.right - 1 ||
      panBounds.image.left > panBounds.stage.left + 1);
  const verticalGap =
    beforePan.overflow.y &&
    (panBounds.image.bottom < panBounds.stage.bottom - 1 ||
      panBounds.image.top > panBounds.stage.top + 1);
  if (horizontalGap || verticalGap)
    throw new Error(
      `Image pointer pan left a visible gap on an overflowing axis: ${JSON.stringify({ beforePan, panBounds, horizontalGap, verticalGap, panPoint })}`,
    );

  // PDF view/search controls are exercised against the QA PDF's real pdf.js canvas & text layer.
  // Annotation save/reopen remains owned by qa-pdf-authoring; these assertions cover distinct
  // reader outcomes that toolbar/unit tests cannot establish together in a mounted document.
  await navigate("pdf");
  await waitFor(
    cdp,
    "PDF page 1 rendered for format consolidation",
    `document.querySelector(${JSON.stringify(PDF_CANVAS)})?.width>0`,
  );
  const pdfInitial = await pdfCanvasBounds(cdp, "initial PDF canvas bounds");
  if (!pdfInitial) throw new Error("PDF canvas unavailable after navigation");

  // Page navigation accepts a real page and rejects an out-of-range draft with a visible shake
  // while leaving current page unchanged.
  await ui.replace('input[aria-label="Page number"]', "2");
  await key(cdp, "Enter", "Enter", 13);
  await waitFor(
    cdp,
    "PDF page number commits to page 2",
    `document.querySelector('input[aria-label="Page number"]')?.value==='2'&&document.querySelector(${JSON.stringify(PDF_PAGE_TWO_CANVAS)})?.width>0`,
  );
  await ui.replace('input[aria-label="Page number"]', "99");
  await key(cdp, "Enter", "Enter", 13);
  await waitFor(
    cdp,
    "PDF invalid page entry is rejected",
    `document.querySelector('input[aria-label="Page number"]')?.classList.contains('vr-shake')`,
  );
  await waitFor(
    cdp,
    "PDF invalid page entry settles on current page",
    `document.querySelector('input[aria-label="Page number"]')?.value==='2'`,
    2_000,
  );
  await ui.replace('input[aria-label="Page number"]', "1");
  await key(cdp, "Enter", "Enter", 13);
  await waitFor(
    cdp,
    "PDF page number returns to page 1",
    `document.querySelector('input[aria-label="Page number"]')?.value==='1'&&document.querySelector(${JSON.stringify(PDF_CANVAS)})?.width>0`,
  );

  // Zoom input & buttons must update native rendered geometry, while fit modes expose their
  // committed pressed state.
  const beforeZoom = await pdfCanvasBounds(cdp, "PDF bounds before zoom");
  await ui.click('button[aria-label="Zoom in"]');
  await waitFor(
    cdp,
    "PDF zoom-in changes canvas geometry",
    `document.querySelector(${JSON.stringify(PDF_CANVAS)})?.getBoundingClientRect().width>${beforeZoom.width + 2}`,
  );
  await ui.replace('input[aria-label="Zoom percentage"]', "80");
  await key(cdp, "Enter", "Enter", 13);
  await waitFor(
    cdp,
    "PDF zoom percentage commits native input",
    `document.querySelector('input[aria-label="Zoom percentage"]')?.value==='80'&&document.querySelector(${JSON.stringify(PDF_CANVAS)})?.getBoundingClientRect().width<${beforeZoom.width - 2}`,
  );
  await ui.click('button[aria-label="Fit to width"]');
  await waitFor(
    cdp,
    "PDF fit-to-width commits",
    `document.querySelector('button[aria-label="Fit to width"]')?.getAttribute('aria-pressed')==='true'`,
  );
  await ui.click('button[aria-label="Fit full page"]');
  await waitFor(
    cdp,
    "PDF fit-full-page commits",
    `document.querySelector('button[aria-label="Fit full page"]')?.getAttribute('aria-pressed')==='true'`,
  );

  // Rotation is verified from the painted page dimensions, then restored so search starts on the
  // fixture's ordinary orientation.
  const beforePdfRotate = await stablePdfCanvasBounds(cdp, "PDF bounds before rotation", {
    requiredFit: "page",
  });
  await ui.click('button[aria-label="Rotate right"]');
  let afterPdfRotate;
  try {
    afterPdfRotate = await stablePdfCanvasBounds(cdp, "PDF quarter-turn render", {
      expectedAspect: beforePdfRotate.height / beforePdfRotate.width,
      requiredFit: "page",
    });
  } catch (error) {
    const diagnostic = await evaluateJson(
      cdp,
      "PDF quarter-turn diagnostics",
      `(()=>{const active=document.querySelector('[data-vr-pane-state="active"]');const panes=[...document.querySelectorAll('[data-vr-pane-state]')].map((pane)=>({state:pane.getAttribute('data-vr-pane-state'),path:pane.getAttribute('data-vr-document-path'),canvases:[...pane.querySelectorAll('[data-page] canvas')].map((canvas)=>{const r=canvas.getBoundingClientRect();return {page:canvas.closest('[data-page]')?.getAttribute('data-page'),width:canvas.width,height:canvas.height,rect:{left:r.left,top:r.top,width:r.width,height:r.height},parent:canvas.parentElement?.className??'',transform:getComputedStyle(canvas).transform}})}));return {active:active&&{path:active.getAttribute('data-vr-document-path'),format:active.getAttribute('data-vr-document-format'),text:active.innerText.slice(0,700)},panes,toolbar:[...active?.querySelectorAll('button[aria-label*="Rotate"],button[aria-label^="Fit"],input[aria-label*="Zoom"]')??[]].map((el)=>({aria:el.getAttribute('aria-label'),pressed:el.getAttribute('aria-pressed'),value:el.value??null}))}})()`,
    );
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}: ${JSON.stringify(diagnostic)}`,
    );
  }
  const rotatedLayout = await evaluateJson(
    cdp,
    "PDF rotated stable bounds",
    `(()=>{const page=document.querySelector('[data-page="1"]')?.getBoundingClientRect();const canvas=document.querySelector(${JSON.stringify(PDF_CANVAS)})?.getBoundingClientRect();return {page:page&&{width:page.width,height:page.height},canvas:canvas&&{width:canvas.width,height:canvas.height}}})()`,
  );
  if (!afterPdfRotate)
    throw new Error(
      `PDF rotation removed rendered canvas: ${JSON.stringify({ beforePdfRotate, rotatedLayout })}`,
    );
  const aspectProduct =
    (beforePdfRotate.width / beforePdfRotate.height) *
    (afterPdfRotate.width / afterPdfRotate.height);
  if (
    !afterPdfRotate ||
    Math.abs(aspectProduct - 1) > 0.03 ||
    !rotatedLayout.page ||
    !rotatedLayout.canvas ||
    rotatedLayout.page.width + 1 < rotatedLayout.canvas.width ||
    rotatedLayout.page.height + 1 < rotatedLayout.canvas.height
  )
    throw new Error(
      `PDF rotation did not swap rendered orientation with stable bounds: ${JSON.stringify({ beforePdfRotate, afterPdfRotate, aspectProduct, rotatedLayout })}`,
    );
  await ui.click('button[aria-label="Rotate left"]');
  const restoredPdfRotate = await stablePdfCanvasBounds(cdp, "PDF rotation restore render", {
    expectedAspect: beforePdfRotate.width / beforePdfRotate.height,
    requiredFit: "page",
  });
  if (!restoredPdfRotate)
    throw new Error(
      `PDF rotation restore removed rendered canvas: ${JSON.stringify({ beforePdfRotate, afterPdfRotate })}`,
    );
  const restoreAspectRatio =
    restoredPdfRotate.width /
    restoredPdfRotate.height /
    (beforePdfRotate.width / beforePdfRotate.height);
  if (Math.abs(restoreAspectRatio - 1) > 0.03)
    throw new Error(
      `PDF rotation restore did not return orientation: ${JSON.stringify({ beforePdfRotate, restoredPdfRotate, restoreAspectRatio })}`,
    );

  // Find uses the mounted PDF provider, then paints a mark in the rendered text layer. Escape
  // closes the session without mutating document bytes.
  await ui.shortcut("f");
  await waitFor(
    cdp,
    "PDF Find opens",
    `document.activeElement?.getAttribute('aria-label')==='Find text'`,
  );
  await ui.replace('input[aria-label="Find text"]', "external link");
  await waitFor(
    cdp,
    "PDF Find reports exact match",
    `document.querySelector('[role="search"]')?.innerText.includes('1 / 1')`,
    8_000,
  );
  await waitFor(
    cdp,
    "PDF Find paints text-layer mark",
    `document.querySelector('[data-page="1"] .textLayer mark')?.textContent==='external link'`,
    8_000,
  );
  await key(cdp, "Escape", "Escape", 27);
  await waitFor(cdp, "PDF Find closes", `!document.querySelector('input[aria-label="Find text"]')`);

  // Malicious URI is a distinct reader safety outcome: the real annotation layer keeps the
  // document URL out of href, marks the hit target noopener, and leaves FTP inert. The browser-QA
  // fixture is seeded by the root-owned PDF fixture registry as `pdf-malicious`.
  await navigate("pdf-malicious");
  await waitFor(
    cdp,
    "malicious PDF page rendered",
    `document.querySelector('[data-page="1"] canvas')?.width>0`,
  );
  await waitFor(
    cdp,
    "malicious PDF link layer",
    `!!document.querySelector('[data-page="1"] .annotationLayer a')`,
  );
  const maliciousLink = await evaluateJson(
    cdp,
    "malicious PDF link attributes",
    `(()=>{const links=[...document.querySelectorAll('[data-page="1"] .annotationLayer a')];return links.map((link)=>{const r=link.getBoundingClientRect();return {href:link.getAttribute('href'),title:link.getAttribute('title'),rel:link.getAttribute('rel'),x:r.left+r.width/2,y:r.top+r.height/2}}).find((link)=>link.title?.startsWith('ftp:'))??null})()`,
  );
  if (!maliciousLink || maliciousLink.href !== "#" || maliciousLink.rel !== "noopener noreferrer")
    throw new Error(
      `Malicious PDF link was not inertly rendered: ${JSON.stringify(maliciousLink)}`,
    );
  const maliciousPathBeforeClick = await evaluateJson(
    cdp,
    "malicious PDF active path before click",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath`,
  );
  const targetsBeforeMaliciousClick = (await cdp.send("Target.getTargets")).targetInfos
    .filter((target) => target.type === "page")
    .map((target) => target.targetId);
  await mouseClick(cdp, maliciousLink.x, maliciousLink.y);
  await waitForAnimationFrames(cdp, "malicious PDF click settles", 4);
  const targetsAfterMaliciousClick = (await cdp.send("Target.getTargets")).targetInfos
    .filter((target) => target.type === "page")
    .map((target) => target.targetId);
  const newMaliciousTargets = targetsAfterMaliciousClick.filter(
    (targetId) => !targetsBeforeMaliciousClick.includes(targetId),
  );
  if (newMaliciousTargets.length)
    throw new Error(
      `Malicious PDF click opened external page targets: ${JSON.stringify(newMaliciousTargets)}`,
    );
  await waitFor(
    cdp,
    "malicious PDF click remains in app",
    `document.querySelector('[data-vr-tab-path][aria-selected="true"]')?.dataset.vrTabPath===${JSON.stringify(maliciousPathBeforeClick)}&&!!document.querySelector('[data-page="1"] .annotationLayer a')`,
  );

  // pdf.js filters javascript: actions before AnnotationLayer reaches the app link service. Keep
  // this browser assertion about rendered output only: no unsafe href/title survives, and clicking
  // any remaining annotation cannot open a target. It does not claim ownership of pdf.js filtering.
  await navigate("pdf-script");
  await waitFor(
    cdp,
    "javascript PDF page rendered",
    `document.querySelector('[data-page="1"] canvas')?.width>0`,
  );
  const scriptLinks = await evaluateJson(
    cdp,
    "javascript PDF rendered link audit",
    `([...document.querySelectorAll('[data-page="1"] .annotationLayer a')].map((link)=>({href:link.getAttribute('href'),title:link.getAttribute('title')})))`,
  );
  if (
    scriptLinks.some(
      (link) => link.href?.startsWith("javascript:") || link.title?.startsWith("javascript:"),
    )
  )
    throw new Error(
      `javascript PDF URI survived rendered link audit: ${JSON.stringify(scriptLinks)}`,
    );
  const targetsBeforeScriptAudit = (await cdp.send("Target.getTargets")).targetInfos
    .filter((target) => target.type === "page")
    .map((target) => target.targetId);
  for (const link of await evaluateJson(
    cdp,
    "javascript PDF clickable links",
    `([...document.querySelectorAll('[data-page="1"] .annotationLayer a')].map((link)=>{const r=link.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}}))`,
  ))
    await mouseClick(cdp, link.x, link.y);
  await waitForAnimationFrames(cdp, "javascript PDF click audit settles", 4);
  const targetsAfterScriptAudit = (await cdp.send("Target.getTargets")).targetInfos
    .filter((target) => target.type === "page")
    .map((target) => target.targetId);
  if (targetsAfterScriptAudit.some((targetId) => !targetsBeforeScriptAudit.includes(targetId)))
    throw new Error(
      `javascript PDF links opened external page targets: ${JSON.stringify({ scriptLinks, targetsBeforeScriptAudit, targetsAfterScriptAudit })}`,
    );

  // The DOCX browser journey already owns table/save/reopen bytes. Add one user-facing negative
  // check here: mounted vendor content must expose no in-editor Open control, because that path
  // would swap its buffer without changing the brokered document identity.
  await navigate("txt");
  await ui.button("New", "aside");
  await ui.button("New DOCX");
  await waitFor(
    cdp,
    "DOCX editor mounted for Open guard",
    `!!document.querySelector('[data-vr-pane-state="active"] .paged-editor__pages')`,
  );
  const vendorOpenControls = await evaluateJson(
    cdp,
    "DOCX vendor Open controls",
    `(() => [...document.querySelectorAll('[data-vr-pane-state="active"] .vr-docx button,[data-vr-pane-state="active"] .vr-docx [role="button"],[data-vr-pane-state="active"] .vr-docx [role="menuitem"]')].map((el) => ({text:(el.textContent??'').trim(),aria:el.getAttribute('aria-label')??'',title:el.getAttribute('title')??''})).filter((x) => /^(open|open…|open...)$/i.test(x.text)||/^(open|open…|open...)$/i.test(x.aria)||/^(open|open…|open...)$/i.test(x.title)))()`,
  );
  if (vendorOpenControls.length)
    throw new Error(`DOCX vendor Open control exposed: ${JSON.stringify(vendorOpenControls)}`);

  const receipt = {
    status: "pass",
    outcomes: [
      "image-native-text-render",
      "image-focused-input-negative-transition",
      "image-delete-undo-redo-render",
      "image-rotation-render",
      "image-pointer-zoom-render",
      "image-pointer-pan-render",
      "pdf-page-navigation-invalid-transition",
      "pdf-zoom-fit-render",
      "pdf-rotation-render",
      "pdf-find-text-layer-render",
      "pdf-ftp-uri-inert-render-and-click",
      "pdf-javascript-uri-filtered-render-and-click",
      "docx-vendor-open-negative-ui",
    ],
  };
  console.log(JSON.stringify({ event: "formats_consolidation_completed", ...receipt }));
  return receipt;
}
