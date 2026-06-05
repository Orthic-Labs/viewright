import { lazy, Suspense, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { SearchProvider } from "../types";
import type { SourceEditorViewState } from "../txt/TxtEditor";
import { MarkdownView } from "./MarkdownView";

// Source editor (CodeMirror) is lazy so md OPEN stays light — only the preview loads. DocumentRouter
// prefetches this chunk when a md doc opens, so by the time the drawer is opened it's already warm
// (no skeleton). The preview never unmounts, so the Suspense fallback only ever covers the drawer.
const TextEditor = lazy(() => import("../txt/TxtEditor").then((m) => ({ default: m.TextEditor })));

interface Props {
  text: string;
  documentPath?: string;
  devMode?: boolean;
  /** Source drawer open. The preview stays MOUNTED across this toggle (drawer-style, like HTML) — no
   *  remount, so opening source no longer flashes a loading skeleton / re-renders / resets scroll. */
  showSource: boolean;
  onChange: (text: string) => void;
  onSave: () => void;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  findBar?: ReactNode;
  onOpenPath?: (path: string) => void;
}

function FullscreenIcon({ restore }: { restore: boolean }) {
  return restore ? (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5">
      <path d="M6.5 2.5v4h-4M9.5 13.5v-4h4M2.5 6.5 6.5 2.5M13.5 9.5l-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5">
      <path d="M6.5 2.5h-4v4M9.5 13.5h4v-4M2.5 2.5l4 4M13.5 13.5l-4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MarkdownSplitPane({ text, documentPath, devMode, showSource, onChange, onSave, registerSearchProvider, findBar, onOpenPath }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sourceViewStateRef = useRef<SourceEditorViewState | null>(null);
  const [sourceWidth, setSourceWidth] = useState(34); // % — a source drawer, not a 50/50 split
  const [sourceFullscreen, setSourceFullscreen] = useState(false);

  // The active surface owns find: the source editor while the drawer is open, else the preview. Both
  // surfaces register into refs; `publish` exposes whichever is active, so neither child's
  // register/unregister can clobber the other during the toggle.
  const previewProviderRef = useRef<SearchProvider | null>(null);
  const sourceProviderRef = useRef<SearchProvider | null>(null);
  const showSourceRef = useRef(showSource);
  showSourceRef.current = showSource;
  const publish = useCallback(() => {
    registerSearchProvider(showSourceRef.current ? sourceProviderRef.current : previewProviderRef.current);
  }, [registerSearchProvider]);
  const registerPreviewProvider = useCallback((p: SearchProvider | null) => { previewProviderRef.current = p; publish(); }, [publish]);
  const registerSourceProvider = useCallback((p: SearchProvider | null) => { sourceProviderRef.current = p; publish(); }, [publish]);
  useEffect(() => { publish(); }, [showSource, publish]); // re-expose the active surface when the drawer toggles
  useEffect(() => () => registerSearchProvider(null), [registerSearchProvider]);

  const startResize = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const minLeft = 320;
      const minRight = 300;
      const raw = rect.right - ev.clientX;
      const clamped = Math.max(minRight, Math.min(rect.width - minLeft, raw));
      setSourceWidth(Math.round((clamped / rect.width) * 100));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  const drawer = showSource;

  return (
    <div ref={containerRef} className="flex h-full min-h-0 min-w-0 bg-ink">
      {/* Preview is ALWAYS mounted (never remounts when the source drawer opens/closes). */}
      {!(drawer && sourceFullscreen) && (
        <section className="relative min-h-0 min-w-0 flex-1">
          <div data-document-scroll className="h-full overflow-auto">
            <MarkdownView source={text} devMode={devMode} registerSearchProvider={registerPreviewProvider} documentPath={documentPath} onOpenPath={onOpenPath} />
          </div>
        </section>
      )}

      {drawer && !sourceFullscreen && (
        <div
          onPointerDown={startResize}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize markdown source drawer"
          className="w-1.5 shrink-0 cursor-col-resize bg-line transition-colors hover:bg-copper/60"
        />
      )}

      {drawer && (
        <section className={`relative flex min-h-0 min-w-0 flex-col border-l border-line bg-panel ${sourceFullscreen ? "flex-1" : "shrink-0"}`} style={sourceFullscreen ? undefined : { width: `${sourceWidth}%` }}>
          <div className="min-h-0 flex-1">
            <Suspense fallback={<div className="h-full w-full bg-panel" />}>
            <TextEditor
              mono
              markdownToolbar
              text={text}
              onChange={onChange}
              onSave={onSave}
              registerSearchProvider={registerSourceProvider}
              findBar={findBar}
              sourceToolbarActions={
                <button
                  type="button"
                  onClick={() => setSourceFullscreen((value) => !value)}
                  className="vr-press vr-focus flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-panel-2 hover:text-paper"
                  aria-label={sourceFullscreen ? "Restore markdown split" : "Expand markdown source"}
                  title={sourceFullscreen ? "Restore split" : "Expand source"}
                >
                  <FullscreenIcon restore={sourceFullscreen} />
                </button>
              }
              initialViewState={sourceViewStateRef.current}
              onViewStateChange={(state) => {
                sourceViewStateRef.current = state;
              }}
            />
            </Suspense>
          </div>
        </section>
      )}
    </div>
  );
}
