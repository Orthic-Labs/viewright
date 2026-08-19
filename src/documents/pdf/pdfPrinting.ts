import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
// Vite resolves the worker to a bundled URL — no CDN, fully offline.
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { printCurrentWebview } from "../../state/tauriBridge";
import { openPrintPreviewWindow } from "../../app/nativePrintPreview";

// pdf.js's getDocument() spins up a Web Worker to parse the PDF off the main thread, and if that
// worker never starts (silently, e.g. resolving `?url` through a fresh dynamic import chunk rather
// than the already-loaded static module), `getDocument().promise` just hangs forever — no error, no
// rejection, nothing to catch. That hang was indistinguishable from a printer dialog never opening.
// The worker URL is therefore resolved exactly ONCE here, in the module both PdfViewer.tsx (the
// on-screen viewer) and this print path reach through dynamic imports — never twice through
// different chunks. A hard timeout below converts any future hang into a visible failure instead of
// silence.
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

const PRINT_HOST_ATTR = "data-vr-print-host";
const PRINT_ACTIVE_ATTR = "data-vr-print-active";
let activePrintCleanup: (() => void) | null = null;

/** Mount arbitrary content in a body-level, print-only host, then invoke the app's native print
 *  command. The host and the rest of the app are toggled via [data-vr-print-active] in
 *  src/styles/index.css so this never touches the normal (non-print) native path used by
 *  md/txt/source/image, which prints the live app tree directly and must be left alone. */
async function printHost(fill: (host: HTMLDivElement) => void | Promise<void>): Promise<boolean> {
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

/** Rasterize PDF bytes into the print host as flat images, then trigger native print.
 *
 *  Two deliberate choices, both learned the hard way on macOS:
 *
 *  1. A SEPARATE pdf.js document is loaded from these bytes, never the on-screen viewer's live
 *     `PDFDocumentProxy`. pdf.js caches page proxies per document, so printing off the viewer's copy
 *     issues a second `render()` against a `PDFPageProxy` the viewer may already be rendering — a
 *     documented failure class whose symptom is a render promise that never settles, i.e. print that
 *     silently does nothing. An isolated document shares no page state.
 *  2. Each page is rasterized to a canvas and then flattened to a `data:` image. The canvas itself is
 *     NOT appended: WKWebView's print pass re-renders the page into a print context and canvas
 *     backing stores do not reliably survive it (the same reason the image viewer had to print a flat
 *     `<img src="data:...">` instead of its live stage). Images do survive.
 *
 *  Every await is bounded, so a hang surfaces as a rejected promise the caller can toast rather than
 *  as silence. */
export async function printPdfBytes(bytes: ArrayBuffer | Uint8Array): Promise<boolean> {
  const data = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes.slice(0));
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await withTimeout(loadingTask.promise, 20_000, "pdf.js getDocument timed out");
  try {
    const pageImages: Array<{ src: string; width: number; height: number }> = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await withTimeout(doc.getPage(i), 20_000, `pdf.js getPage(${i}) timed out`);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      await withTimeout(
        page.render({ canvas, canvasContext: ctx, viewport }).promise,
        30_000,
        `pdf.js render(page ${i}) timed out`,
      );
      pageImages.push({
        src: canvas.toDataURL("image/png"),
        width: viewport.width / 2,
        height: viewport.height / 2,
      });
      page.cleanup();
    }
    if (pageImages.length === 0) return false;
    return await printHost(async (host) => {
      const firstPage = pageImages[0];
      const pageSize = document.createElement("style");
      // PDF.js viewport units at scale 1 are PDF points. Matching @page to those dimensions makes
      // each raster image exactly one printer sheet; width-only fitting spilled an A4 PDF onto
      // Letter's next sheet, which looked like alternating blank pages.
      pageSize.textContent = `@page { size: ${firstPage.width}pt ${firstPage.height}pt; margin: 0; }`;
      host.appendChild(pageSize);
      for (const { src } of pageImages) {
        const img = document.createElement("img");
        // WKWebView rounds a full-sheet replaced element just beyond its fragment boundary, even
        // when its PDF aspect ratio exactly matches @page. A half-percent inset leaves enough
        // physical headroom to keep every raster page in its printable fragment.
        img.style.cssText =
          "box-sizing:border-box;display:block;width:99.5%;height:auto;margin:0 auto;break-inside:avoid;page-break-inside:avoid;";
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
    });
  } finally {
    void loadingTask.destroy();
  }
}

/** Print the PDF a viewer pane already has open, WITHOUT re-fetching it. `getData()` hands back the
 *  bytes pdf.js already holds in memory, so this never re-opens the revocable viewright-stream:// URL
 *  that the on-screen viewer is still streaming from. */
export async function printPdfDocument(doc: PDFDocumentProxy): Promise<boolean> {
  const bytes = await withTimeout(doc.getData(), 15_000, "pdf.js getData timed out");
  return printPdfBytes(bytes);
}

/** Fallback PDF print path for when no viewer pane is registered: fetch the bytes from the stream URL
 *  and rasterize them. Prefer printPdfDocument whenever a pane is mounted — it skips the fetch. NOT a
 *  plain `<iframe src=blobURL>`: WKWebView does not reliably render a PDF blob inline via a bare
 *  iframe navigation, so `iframe.onload` never fires and print() never runs — the original silent
 *  no-op on macOS that this replaced. */
export async function printPdf(assetUrl: string): Promise<boolean> {
  const bytes = await withTimeout(
    fetch(assetUrl).then((r) => r.arrayBuffer()),
    15_000,
    "pdf byte fetch timed out",
  );
  return printPdfBytes(bytes);
}
