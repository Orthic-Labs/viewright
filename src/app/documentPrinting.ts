import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { printCurrentWebview } from "../state/tauriBridge";
import {
  openPrintPreviewWindow,
  type NativePrintPreviewBounds,
} from "./nativePrintPreview";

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
let activePrintCleanup: (() => void) | null = null;

function readingPaneBounds(): NativePrintPreviewBounds | null {
  const pane = document.querySelector<HTMLElement>("[data-vr-content-plane]");
  if (!pane) return null;
  const { left: x, top: y, width, height } = pane.getBoundingClientRect();
  if (![x, y, width, height].every(Number.isFinite) || width < 1 || height < 1) return null;
  return { x, y, width, height };
}

const DOCUMENT_PRINT_CSS = `
  @page { margin: 0; }
  [data-vr-print-document] {
    box-sizing: border-box;
    width: 100%;
    height: auto;
    padding: 0.5in 0.68in;
    overflow: visible !important;
    background: #fff;
    color: #171717;
    font-family: var(--doc-font, "Source Serif 4", Georgia, serif);
    font-size: 10.5pt;
    line-height: 1.45;
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
  }
  [data-vr-print-document] *, [data-vr-print-document] *::before, [data-vr-print-document] *::after {
    box-sizing: border-box;
  }
  [data-vr-print-document="rich-text"] {
    max-width: none;
    margin: 0;
  }
  [data-vr-print-document] :where(h1, h2, h3, h4, h5, h6) {
    break-after: avoid;
    page-break-after: avoid;
    color: #111;
    line-height: 1.2;
  }
  [data-vr-print-document] h1 { margin: 0 0 0.55em; font-size: 24pt; }
  [data-vr-print-document] h2 { margin: 1.35em 0 0.45em; font-size: 17pt; }
  [data-vr-print-document] h3 { margin: 1.15em 0 0.4em; font-size: 13pt; }
  [data-vr-print-document] :where(p, ul, ol, blockquote, pre, table) { margin-block: 0.55em 0.9em; }
  [data-vr-print-document] :where(pre, code) {
    font-family: var(--font-mono, "IBM Plex Mono", Consolas, monospace);
  }
  [data-vr-print-document] pre {
    max-width: 100%;
    overflow: visible !important;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    border: 1px solid #d8d2c7;
    border-radius: 5px;
    background: #f6f3ed;
    padding: 0.7em 0.8em;
    font-size: 9pt;
    line-height: 1.45;
  }
  [data-vr-print-document] :not(pre) > code {
    border: 1px solid #ddd6ca;
    border-radius: 3px;
    background: #f6f3ed;
    padding: 0.05em 0.28em;
    color: #60320e;
    font-size: 0.88em;
  }
  [data-vr-print-document] blockquote {
    margin-inline: 0;
    border-left: 3px solid #0c6aa5;
    padding-left: 0.9em;
    color: #444;
  }
  [data-vr-print-document] table {
    width: 100%;
    border-collapse: collapse;
    font-size: 9.5pt;
  }
  [data-vr-print-document] :where(th, td) {
    border: 1px solid #cfc8bc;
    padding: 0.38em 0.5em;
    text-align: left;
    vertical-align: top;
  }
  [data-vr-print-document] th { background: #f1eee8; }
  [data-vr-print-document] :where(img, svg, video, canvas) {
    max-width: 100% !important;
    height: auto !important;
  }
  [data-vr-print-document] a { color: #0c6aa5; text-decoration: underline; }
  [data-vr-print-document="plain-text"] pre {
    margin: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    padding: 0;
    color: #171717;
    font-size: 10pt;
    line-height: 1.5;
  }
`;

type PrintDocumentInput =
  | { kind: "rich-text"; element: HTMLElement }
  | { kind: "plain-text"; text: string };

/** Mount arbitrary content in a body-level, print-only host, then invoke the app's native print
 *  command. The host and the rest of the app are toggled via [data-vr-print-active] in
 *  src/styles/index.css so this never touches the normal (non-print) native path used by
 *  md/txt/source/image, which prints the live app tree directly and must be left alone. */
async function printHost(fill: (host: HTMLDivElement) => void | Promise<void>): Promise<boolean> {
  // Windows WebView2 does not reliably emit `afterprint` when its native dialog closes. Replace
  // any surviving host before mounting the next format so a later print can never capture stale
  // HTML/PDF/Markdown content.
  activePrintCleanup?.();
  const previewBounds = readingPaneBounds();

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
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const previewOpened = await openPrintPreviewWindow({
      html: host.innerHTML,
      shadowHtml: host.shadowRoot?.innerHTML ?? null,
      bounds: previewBounds,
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

/** Print pre-rendered HTML markup (e.g. a cloned DOCX pages element, or an iframe's serialized
 *  document) via the shared print host. The markup renders in the SAME document, so classes from
 *  already-loaded stylesheets (app theme, vendor DOCX CSS) still apply to the cloned nodes. */
export async function printHtmlMarkup(markup: string): Promise<boolean> {
  return printHost((host) => {
    host.innerHTML = markup;
  });
}

/** Print text formats from document state instead of the app's live scroll/editor tree.
 *  Markdown clones its complete ProseMirror document; TXT uses its full model string because
 *  CodeMirror virtualizes off-screen lines and therefore cannot be cloned for complete output. */
export async function printDocumentContent(input: PrintDocumentInput): Promise<boolean> {
  return printHost((host) => {
    const style = document.createElement("style");
    style.textContent = DOCUMENT_PRINT_CSS;
    host.appendChild(style);

    const sheet = document.createElement("article");
    sheet.setAttribute("data-vr-print-document", input.kind);
    if (input.kind === "plain-text") {
      const pre = document.createElement("pre");
      pre.textContent = input.text;
      sheet.appendChild(pre);
    } else {
      const clone = input.element.cloneNode(true) as HTMLElement;
      for (const node of [clone, ...Array.from(clone.querySelectorAll<HTMLElement>("*"))]) {
        node.removeAttribute("contenteditable");
        node.removeAttribute("spellcheck");
        node.removeAttribute("tabindex");
        node.style.removeProperty("overflow");
        node.style.removeProperty("overflow-x");
        node.style.removeProperty("overflow-y");
        node.style.removeProperty("height");
        node.style.removeProperty("max-height");
        node.classList.remove("ProseMirror-focused", "ProseMirror-selectednode");
      }
      sheet.appendChild(clone);
    }
    host.appendChild(sheet);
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
    const pageStyle = document.createElement("style");
    pageStyle.textContent = "@page { margin: 0; }";
    host.appendChild(pageStyle);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host {
          display: block;
          width: auto;
          height: auto;
          min-height: 0;
          padding: 0.5in 0.6in;
          overflow: visible !important;
          background: #fff;
          color-scheme: light;
          -webkit-box-decoration-break: clone;
          box-decoration-break: clone;
        }
        :host, *, *::before, *::after {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        html, body {
          position: static !important;
          width: auto !important;
          height: auto !important;
          min-height: 0 !important;
          overflow: visible !important;
        }
        body { margin: 0 !important; }
        img, svg, video, canvas { max-width: 100% !important; height: auto !important; }
        pre {
          max-width: 100%;
          overflow: visible !important;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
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
