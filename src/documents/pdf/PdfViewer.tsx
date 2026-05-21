import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
// Vite resolves the worker to a bundled URL — no CDN, fully offline.
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

interface Props {
  /** base64-encoded PDF bytes from the Rust backend. */
  bytesBase64?: string;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function PdfViewer({ bytesBase64 }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);

  useEffect(() => {
    if (!bytesBase64) return;
    let cancelled = false;
    const container = containerRef.current;
    if (container) container.innerHTML = "";

    (async () => {
      try {
        const data = base64ToBytes(bytesBase64);
        const pdf = await pdfjs.getDocument({ data }).promise;
        if (cancelled) return;
        setPageCount(pdf.numPages);

        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p);
          if (cancelled) return;
          const viewport = page.getViewport({ scale: 1.4 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = "mx-auto my-4 rounded shadow";
          const ctx = canvas.getContext("2d")!;
          container?.appendChild(canvas);
          await page.render({ canvasContext: ctx, viewport }).promise;

          // Selectable text layer so Ctrl+F / selection works on text PDFs.
          const textContent = await page.getTextContent();
          const textLayer = document.createElement("div");
          textLayer.className = "pdf-text-layer";
          // Note: full text-layer positioning lands with the search feature; basic extraction here.
          textLayer.textContent = textContent.items.map((it) => ("str" in it ? it.str : "")).join(" ");
          textLayer.style.cssText = "position:absolute;opacity:0;pointer-events:none;";
          canvas.parentElement?.appendChild(textLayer);
        }
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bytesBase64]);

  if (!bytesBase64) {
    return (
      <div className="flex h-full items-center justify-center font-mono text-sm text-muted-2">
        PDF bytes unavailable — open via the Tauri app (`pnpm tauri dev`).
      </div>
    );
  }
  if (error) return <div className="m-4 font-mono text-sm text-copper-hi">PDF error: {error}</div>;

  return (
    <div className="overflow-auto bg-ink/40">
      <div ref={containerRef} className="px-4 py-6" />
      {pageCount > 0 && <div className="pb-6 text-center font-mono text-xs text-muted-2">{pageCount} pages</div>}
    </div>
  );
}
