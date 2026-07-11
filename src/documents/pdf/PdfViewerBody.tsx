import type { MutableRefObject, ReactNode, RefObject, WheelEventHandler } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { OutlineNode, Size } from "./pdfShared";
import { PdfOutline } from "./PdfOutline";
import { PdfThumbnails } from "./PdfThumbnails";

export function PdfViewerBody({
  findBar,
  panel,
  outline,
  pdfDoc,
  numPages,
  current,
  rotation,
  base,
  pageSizes,
  scale,
  renderErrors,
  scrollRef,
  slotRefs,
  onSelectDestination,
  onSelectPage,
  onWheel,
}: {
  findBar?: ReactNode;
  panel: null | "outline" | "thumbs";
  outline: OutlineNode[] | null;
  pdfDoc: PDFDocumentProxy | null;
  numPages: number;
  current: number;
  rotation: number;
  base: Size | null;
  pageSizes: Map<number, Size>;
  scale: number;
  renderErrors: Map<number, string>;
  scrollRef: RefObject<HTMLDivElement | null>;
  slotRefs: MutableRefObject<Map<number, HTMLDivElement>>;
  onSelectDestination: (dest: string | unknown[] | null) => void;
  onSelectPage: (page: number) => void;
  onWheel?: WheelEventHandler<HTMLDivElement>;
}) {
  return (
    <div className="relative flex min-h-0 flex-1">
      {findBar && <div className="absolute right-3 top-3 z-40">{findBar}</div>}
      {panel && (
        <aside className={`no-print shrink-0 overflow-hidden border-r border-line bg-panel ${panel === "outline" ? "w-64" : "w-44"}`}>
          {panel === "outline" && outline && outline.length > 0 && (
            <div className="h-full overflow-auto py-2 font-mono text-xs">
              <PdfOutline nodes={outline} onSelect={onSelectDestination} />
            </div>
          )}
          {panel === "thumbs" && pdfDoc && <PdfThumbnails pdf={pdfDoc} numPages={numPages} current={current} rotation={rotation} onSelect={onSelectPage} />}
        </aside>
      )}

      <div ref={scrollRef} role="region" aria-label="PDF pages" onWheel={onWheel} className="min-h-0 flex-1 overflow-auto bg-ink/40 outline-none">
        <div className="flex flex-col items-center gap-4 py-6">
          {base &&
            Array.from({ length: numPages }, (_, i) => i + 1).map((n) => {
              const fallback = rotation % 180 !== 0 ? { w: base.h, h: base.w } : base;
              const sz = pageSizes.get(n) ?? fallback;
              return (
                <div
                  key={n}
                  data-page={n}
                  ref={(el) => {
                    if (el) slotRefs.current.set(n, el);
                    else slotRefs.current.delete(n);
                  }}
                  className="relative bg-white shadow"
                  style={{ width: sz.w * scale, height: sz.h * scale }}
                >
                  {renderErrors.has(n) && (
                    <div className="absolute inset-0 flex items-center justify-center bg-white p-4 text-center font-mono text-xs text-red-700">
                      Page {n} render error: {renderErrors.get(n)}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
