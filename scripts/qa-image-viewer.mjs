import { evaluateJson, key, waitFor } from "./qa-browser-functional-helpers.mjs";
import { workflowActions } from "./qa-workflow-actions.mjs";

export async function runImageViewer(cdp, navigate) {
  const ui = workflowActions(cdp);
  await navigate("image");
  const image = '[data-vr-pane-state="active"] [data-vr-image-printable]';
  const zoom = 'select[aria-label="Zoom percent"]';
  await waitFor(
    cdp,
    "decoded image",
    `(()=>{const i=document.querySelector(${JSON.stringify(image)});return i?.complete&&i.naturalWidth>0&&i.naturalHeight>0;})()`,
  );
  const intrinsic = await evaluateJson(
    cdp,
    "intrinsic SVG dimensions",
    `(()=>{const i=document.querySelector(${JSON.stringify(image)});return {width:i.naturalWidth,height:i.naturalHeight};})()`,
  );
  if (Math.abs(intrinsic.width / intrinsic.height - 640 / 360) > 0.02)
    throw Error(`SVG aspect mismatch: ${JSON.stringify(intrinsic)}`);
  const dimensions = async () =>
    evaluateJson(
      cdp,
      "painted image dimensions",
      `(()=>{const i=document.querySelector(${JSON.stringify(image)}),r=i.getBoundingClientRect();return {width:r.width,height:r.height,zoom:document.querySelector(${JSON.stringify(zoom)}).value};})()`,
    );
  await ui.click('button[title="Actual size"]');
  await waitFor(
    cdp,
    "actual size painted",
    `document.querySelector(${JSON.stringify(zoom)}).value==='100'`,
  );
  const actual = await dimensions();
  if (
    Math.abs(actual.width - intrinsic.width) > 1 ||
    Math.abs(actual.height - intrinsic.height) > 1
  )
    throw Error(`Actual size mismatch: ${JSON.stringify(actual)}`);
  await ui.click('button[title="Zoom out"]');
  console.log(JSON.stringify({ event: "image_key", key: "Tab", phase: "before" }));
  await key(cdp, "Tab", "Tab", 9);
  console.log(JSON.stringify({ event: "image_key", key: "Tab", phase: "after" }));
  await waitFor(
    cdp,
    "zoom selector focused",
    `document.activeElement===document.querySelector(${JSON.stringify(zoom)})`,
  );
  for (const digit of "150") {
    await cdp.send("Input.dispatchKeyEvent", { type: "char", text: digit, unmodifiedText: digit });
  }
  await waitFor(
    cdp,
    "150 percent selected",
    `document.querySelector(${JSON.stringify(zoom)}).value==='150'`,
  );
  const enlarged = await dimensions();
  if (
    Math.abs(enlarged.width - intrinsic.width * 1.5) > 1 ||
    Math.abs(enlarged.height - intrinsic.height * 1.5) > 1
  )
    throw Error(`Zoom mismatch: ${JSON.stringify(enlarged)}`);
  await ui.click('button[title="Zoom out"]');
  const smaller = await dimensions();
  if (!(smaller.width < enlarged.width)) throw Error("Zoom out did not shrink painted image");
  await ui.click('button[title="Zoom in"]');
  const bigger = await dimensions();
  if (!(bigger.width > smaller.width)) throw Error("Zoom in did not enlarge painted image");
  await ui.click('button[title="Fit to window"]');
  const fit = await dimensions();
  const bounds = await evaluateJson(
    cdp,
    "image viewport bounds",
    `(()=>{const r=document.querySelector('[data-vr-image-stage]').getBoundingClientRect();return {width:r.width,height:r.height};})()`,
  );
  if (
    fit.width > intrinsic.width + 0.5 ||
    fit.height > intrinsic.height + 0.5 ||
    fit.width > bounds.width ||
    fit.height > bounds.height
  )
    throw Error(`Fit overflow: ${JSON.stringify({ fit, bounds })}`);
  const receipt = {
    status: "pass",
    actual,
    enlarged,
    smaller,
    bigger,
    fit,
    outcomes: [
      "decoded-image",
      "native-zoom-selector",
      "painted-dimensions",
      "zoom-in-out",
      "fit-without-upscale",
    ],
  };
  console.log(JSON.stringify({ event: "image_viewer_workflow_completed", ...receipt }));
  return receipt;
}
