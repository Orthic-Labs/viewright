import type { RefObject } from "react";
import { HtmlViewer } from "./HtmlViewer";
import { BackToTopButton } from "../BackToTopButton";
import { appColorScheme } from "./htmlInline";
import { PreviewMessage } from "../PreviewMessage";
import { formatFromPath, type SearchProvider } from "../types";
import type { HtmlInspectTarget } from "./sourceMap";

/**
 * The rendered preview surface: switches between the opaque-origin interactive iframe (scripts ON)
 * and the sanitized scriptless HtmlViewer (Safe), wrapped in the optional device-frame viewport
 * container, plus the zoom HUD, mode-swap mask, and back-to-top button. Extracted verbatim from
 * HtmlDocument — no behavior change and no change to either iframe's `sandbox`/CSP (see
 * docs/HTML_SECURITY_INVARIANTS.md).
 */
export function HtmlDocumentView({
  mode,
  error,
  nonce,
  srcDoc,
  iframeRef,
  activePath,
  entryPath,
  applied,
  themeKey,
  drawerOpen,
  registerSearchProvider,
  onInspectTarget,
  onInspectMenu,
  onRequestFind,
  navigate,
  onOpenPath,
  viewportWidth,
  previewZoomHud,
  swapping,
  onBackToTop,
  onEnterVisual,
  visualEligible = false,
}: {
  mode: "interactive" | "preview";
  error: string | null;
  nonce: number;
  srcDoc: string;
  iframeRef: RefObject<HTMLIFrameElement | null>;
  activePath: string;
  entryPath: string;
  applied: string;
  themeKey: string;
  drawerOpen: boolean;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  onInspectTarget: (target: HtmlInspectTarget) => void;
  onInspectMenu: (target: HtmlInspectTarget, point: { x: number; y: number }) => void;
  onRequestFind?: () => void;
  navigate: (path: string, fragment?: string | null) => void;
  onOpenPath?: (path: string, opts?: { background?: boolean }) => void;
  viewportWidth: number | null;
  previewZoomHud: string | null;
  swapping: boolean;
  onBackToTop: () => void;
  onEnterVisual?: (target?: HtmlInspectTarget) => void;
  visualEligible?: boolean;
}) {
  const previewBody =
    mode === "interactive" ? (
      <iframe
        // Keyed by `nonce` so Reload (which bumps it) REMOUNTS the iframe — guarantees a real re-run
        // even when the rebuilt srcDoc bytes are identical (setting the same srcDoc wouldn't reload).
        key={`interactive:${nonce}`}
        ref={iframeRef}
        title="Interactive HTML preview"
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        className="h-full w-full border-0"
        // colorScheme + ink background kill the white flash when this iframe mounts on a mode switch:
        // a fresh iframe's empty document canvas is white under the default light scheme.
        style={{ colorScheme: appColorScheme(), background: "var(--ink)" }}
      />
    ) : (
      <HtmlViewer
        key={`${activePath}:${nonce}`}
        content={applied}
        docPath={activePath}
        rootPath={entryPath}
        themeKey={themeKey}
        registerSearchProvider={drawerOpen ? undefined : registerSearchProvider}
        showBackToTop={!drawerOpen}
        onInspectTarget={onInspectTarget}
        onInspectMenu={onInspectMenu}
        onRequestFind={onRequestFind}
        onOpenPath={(p, opts) =>
          formatFromPath(p) === "html" && !opts?.background ? navigate(p) : onOpenPath?.(p, opts)
        }
        onEnterVisual={visualEligible ? onEnterVisual : undefined}
      />
    );

  const preview = error ? (
    <PreviewMessage title="Preview failed" body={error} />
  ) : viewportWidth ? (
    // Browser-style device frame: constrain the preview width, centered on a backdrop.
    <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-ink/50 p-4">
      <div
        className="h-full overflow-hidden rounded-md border border-line bg-ink shadow-2xl"
        style={{ width: viewportWidth, maxWidth: "100%" }}
      >
        {previewBody}
      </div>
    </div>
  ) : (
    previewBody
  );

  const handleDoubleClick = () => {
    // Safe/Interactive double-click distinguishes inspect vs Visual-entry; one gesture must never trigger both.
    // In Safe mode, double-click eligible content enters Visual at clicked location.
    // Interactive's bridge handles its own, but we also expose entry here for testability.
    if (visualEligible && onEnterVisual && !drawerOpen && !error) {
      onEnterVisual();
    }
  };

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDoubleClick={handleDoubleClick}
      title={visualEligible && !drawerOpen ? "Double-click to edit visually" : undefined}
    >
      {visualEligible && !drawerOpen && !error && mode === "preview" && (
        <div className="flex shrink-0 items-center justify-end border-b border-line bg-panel px-2 py-1 text-[10px] text-muted-2">
          <span>Double-click to edit visually</span>
        </div>
      )}
      {previewZoomHud && (
        <div className="pointer-events-none absolute right-4 top-4 z-30 rounded border border-line bg-panel-2 px-2 py-1 font-mono text-xs text-muted shadow-xl">
          {previewZoomHud}
        </div>
      )}
      {preview}
      {swapping && <div className="pointer-events-none absolute inset-0 z-20 bg-ink" aria-hidden />}
      {mode === "interactive" && !drawerOpen && !error && <BackToTopButton onClick={onBackToTop} />}
    </div>
  );
}
