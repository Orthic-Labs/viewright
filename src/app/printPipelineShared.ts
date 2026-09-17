import { printCurrentWebview } from "../state/tauriBridge";
import { openPrintPreviewWindow } from "./nativePrintPreview";

const PRINT_HOST_ATTR = "data-vr-print-host";
const PRINT_ACTIVE_ATTR = "data-vr-print-active";
let activePrintCleanup: (() => void) | null = null;

/** Mount arbitrary content in a body-level, print-only host, then invoke the app's native print
 *  command. The host and the rest of the app are toggled via [data-vr-print-active] in
 *  src/styles/index.css so this never touches the normal (non-print) native path used by
 *  md/txt/source/image, which prints the live app tree directly and must be left alone. */
export async function printHost(
  fill: (host: HTMLDivElement) => void | Promise<void>,
): Promise<boolean> {
  // Windows WebView2 does not reliably emit `afterprint` when its native dialog closes. Replace
  // any surviving host before mounting the next format so a later print can never capture stale
  // HTML/PDF/Markdown content.
  activePrintCleanup?.();

  const host = document.createElement("div");
  host.setAttribute(PRINT_HOST_ATTR, "");
  document.body.appendChild(host);
  document.body.setAttribute(PRINT_ACTIVE_ATTR, "");
  let cleaned = false;
  let fallback: number | undefined;
  let onAfterPrint: (() => void) | undefined;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (onAfterPrint) window.removeEventListener("afterprint", onAfterPrint);
    if (fallback !== undefined) window.clearTimeout(fallback);
    host.remove();
    if (activePrintCleanup === cleanup) {
      activePrintCleanup = null;
      document.body.removeAttribute(PRINT_ACTIVE_ATTR);
    }
  };
  activePrintCleanup = cleanup;
  try {
    await fill(host);
    // Chromium adds page title/date headers whenever @page leaves room for them. A final zero-margin
    // rule suppresses that browser chrome for every format; document hosts provide their own cloned
    // page padding where needed.
    const pageGuard = document.createElement("style");
    pageGuard.setAttribute("data-vr-print-page-guard", "");
    pageGuard.textContent = "@page { margin: 0 !important; }";
    host.appendChild(pageGuard);
    // Let the mounted content actually paint before the native print pipeline captures the page —
    // otherwise a just-set image src (even a decoded one) or freshly-attached-to-DOM markup can be
    // snapshotted mid-layout and print blank.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const previewOpened = await openPrintPreviewWindow({
      html: host.innerHTML,
      shadowHtml: host.shadowRoot?.innerHTML ?? null,
    });
    if (previewOpened) {
      cleanup();
      return true;
    }
    const printed = await printCurrentWebview();
    // Native print UI returns before the platform has captured this print-only host. Tearing it down
    // here races WKWebView's sheet and WebView2's system dialog, producing blank or wrong content.
    // Defer cleanup to `afterprint`, with a generous fallback for Windows runtimes that omit it.
    onAfterPrint = cleanup;
    fallback = window.setTimeout(cleanup, 90_000);
    window.addEventListener("afterprint", onAfterPrint, { once: true });
    return printed;
  } catch (e) {
    cleanup();
    throw e;
  }
}

/** Append a flat `<img>` print page and wait for it to decode, falling back to onload/onerror for
 *  runtimes without a working HTMLImageElement.decode. Flat images are used instead of canvases
 *  because WKWebView's print pass re-renders into a print context that canvas backing stores do
 *  not reliably survive. */
export async function mountPrintImage(
  host: HTMLDivElement,
  src: string,
  cssText: string,
): Promise<void> {
  const img = document.createElement("img");
  img.style.cssText = cssText;
  host.appendChild(img);
  img.src = src;
  try {
    await img.decode();
  } catch {
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
    });
  }
}
