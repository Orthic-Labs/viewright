import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { printCurrentWebview } from "../state/tauriBridge";

// Matches PdfViewer.tsx's own top-level setup exactly (same proven-working worker wiring) rather than
// a dynamic import: pdf.js's getDocument() spins up a Web Worker to parse the PDF off the main
// thread, and if that worker never starts (silently, e.g. resolving `?url` through a fresh dynamic
// import chunk rather than the already-loaded static module), `getDocument().promise` just hangs
// forever — no error, no rejection, nothing to catch. That hang was indistinguishable from a printer
// dialog never opening. A hard timeout below converts any future hang into a visible failure instead
// of silence.
if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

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

/** Mount arbitrary content in a body-level, print-only host, then invoke the app's native print
 *  command. The host and the rest of the app are toggled via [data-vr-print-active] in
 *  src/styles/index.css so this never touches the normal (non-print) native path used by
 *  md/txt/source/image, which prints the live app tree directly and must be left alone. */
async function printHost(fill: (host: HTMLDivElement) => void | Promise<void>): Promise<boolean> {
  const host = document.createElement("div");
  host.setAttribute(PRINT_HOST_ATTR, "");
  document.body.appendChild(host);
  document.body.setAttribute(PRINT_ACTIVE_ATTR, "");
  const cleanup = () => {
    document.body.removeAttribute(PRINT_ACTIVE_ATTR);
    host.remove();
  };
  try {
    await fill(host);
    // Let the mounted content actually paint before the native print pipeline captures the page —
    // otherwise a just-set image src (even a decoded one) or freshly-attached-to-DOM markup can be
    // snapshotted mid-layout and print blank.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const printed = await printCurrentWebview();
    // print_current_webview (Rust) presents the native sheet via
    // runOperationModalForWindow:...didRunSelector:None — it returns as soon as the sheet BEGINS
    // presenting, well before WebKit's async print-rendering pass actually captures the page. Tearing
    // the host down here (as this used to) raced that pass and always lost: the print pipeline ended
    // up capturing whatever #root looked like AFTER cleanup, not our print content — which is why
    // every fix attempt still came up blank/wrong. Defer cleanup to the platform's `afterprint`
    // signal, with a generous fallback timeout matching the old iframe-based PDF print's pattern.
    const onAfterPrint = () => {
      window.removeEventListener("afterprint", onAfterPrint);
      clearTimeout(fallback);
      cleanup();
    };
    const fallback = window.setTimeout(onAfterPrint, 90_000);
    window.addEventListener("afterprint", onAfterPrint, { once: true });
    return printed;
  } catch (e) {
    cleanup();
    throw e;
  }
}

/** Print pre-rendered HTML markup (e.g. a cloned DOCX pages element, or an iframe's serialized
 *  document) via the shared print host. The markup renders in the SAME document, so classes from
 *  already-loaded stylesheets (app theme, vendor DOCX CSS) still apply to the cloned nodes. */
export async function printHtmlMarkup(markup: string): Promise<boolean> {
  return printHost((host) => {
    host.innerHTML = markup;
  });
}

/** Print a serialized HTML document without allowing its styles to alter ViewRight's shell.
 *
 * Interactive and safe HTML previews send their complete document back to the parent for printing.
 * That document can contain ordinary global CSS selectors, so mounting it directly in the app
 * document lets those selectors restyle the app behind macOS's print sheet. A shadow root keeps
 * both the document's authored CSS and print color settings inside this print-only subtree. */
export async function printIsolatedHtmlMarkup(markup: string): Promise<boolean> {
  return printHost((host) => {
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host, *, *::before, *::after {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
      </style>
      ${markup}`;
  });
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
      await withTimeout(page.render({ canvas, canvasContext: ctx, viewport }).promise, 30_000, `pdf.js render(page ${i}) timed out`);
      pageImages.push({ src: canvas.toDataURL("image/png"), width: viewport.width / 2, height: viewport.height / 2 });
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
        img.style.cssText = "box-sizing:border-box;display:block;width:99.5%;height:auto;margin:0 auto;break-inside:avoid;page-break-inside:avoid;";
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
export async function printPdfDocument(doc: pdfjs.PDFDocumentProxy): Promise<boolean> {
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

/** Print a fully-baked image data: URI (crop/filters/text layers already rendered to a single canvas
 *  by exportNativeImageEdit — the same pipeline Save/Save As uses). Deliberately NOT the on-screen
 *  stage: that `<img>` loads through Tauri's custom asset:// scheme, which the native print
 *  pipeline's rendering pass does not reliably resolve (painted blank in testing, even though the
 *  same URL displays fine on screen), and cloning the transformed pan/zoom stage tree directly also
 *  came up blank in testing (likely a similarly WebKit-print-specific issue with re-styled clones). A
 *  single flat `<img src="data:...">` sidesteps both. */
export async function printImageDataUrl(dataUrl: string): Promise<boolean> {
  return printHost(async (host) => {
    const img = document.createElement("img");
    img.style.cssText = "display:block;width:100%;height:auto;";
    host.appendChild(img);
    img.src = dataUrl;
    try {
      await img.decode();
    } catch {
      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });
    }
  });
}
