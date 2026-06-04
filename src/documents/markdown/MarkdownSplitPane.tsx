import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { SearchProvider } from "../types";
import { TextEditor, type SourceEditorViewState } from "../txt/TxtEditor";
import { MarkdownView } from "./MarkdownView";

interface Props {
  text: string;
  documentPath?: string;
  devMode?: boolean;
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

export function MarkdownSplitPane({ text, documentPath, devMode, onChange, onSave, registerSearchProvider, findBar, onOpenPath }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sourceProviderRef = useRef<SearchProvider | null>(null);
  const sourceViewStateRef = useRef<SourceEditorViewState | null>(null);
  const [sourceWidth, setSourceWidth] = useState(50);
  const [sourceFullscreen, setSourceFullscreen] = useState(false);
  const ignorePreviewSearchProvider = useCallback(() => {}, []);

  useEffect(() => {
    registerSearchProvider(sourceProviderRef.current);
    return () => registerSearchProvider(null);
  }, [registerSearchProvider]);

  const registerSourceProvider = useCallback(
    (provider: SearchProvider | null) => {
      sourceProviderRef.current = provider;
      registerSearchProvider(provider);
    },
    [registerSearchProvider],
  );

  const startResize = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const minLeft = 320;
      const minRight = 360;
      const raw = rect.right - ev.clientX;
      const clamped = Math.max(minLeft, Math.min(rect.width - minRight, raw));
      setSourceWidth(Math.round((clamped / rect.width) * 100));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  return (
    <div ref={containerRef} className="flex h-full min-h-0 min-w-0 bg-ink">
      {!sourceFullscreen && (
      <section className="relative min-h-0 min-w-0 flex-1">
        <div data-document-scroll className="h-full overflow-auto">
          <MarkdownView source={text} devMode={devMode} registerSearchProvider={ignorePreviewSearchProvider} documentPath={documentPath} onOpenPath={onOpenPath} />
        </div>
      </section>
      )}

      {!sourceFullscreen && (
        <div
          onPointerDown={startResize}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize markdown source drawer"
          className="w-1.5 shrink-0 cursor-col-resize bg-line transition-colors hover:bg-copper/60"
        />
      )}

      <section className={`relative flex min-h-0 min-w-0 flex-col border-l border-line bg-panel ${sourceFullscreen ? "flex-1" : "shrink-0"}`} style={sourceFullscreen ? undefined : { width: `${sourceWidth}%` }}>
        <div className="min-h-0 flex-1">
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
        </div>
      </section>
    </div>
  );
}
