// MdxSplitPane: the MDX branch of the markdown/mdx split pane. Mirrors MarkdownSplitPane
// structurally — same source drawer (CodeMirror markdown mode + markdownToolbar), same
// find-provider-publish pattern, same source-fullscreen / focus / typewriter, same outline.
//
// The preview slot is the only difference: instead of mounting <MarkdownView> in the app's
// React tree, it mounts <MdxPreviewFrame> — a sandboxed iframe (sandbox="allow-scripts", never
// allow-same-origin) where the compiled MDX renders. The duplication vs MarkdownSplitPane is
// intentional: each format owns its own split pane so changes to one don't accidentally affect
// the other. The shared code (TextEditor, MarkdownSourceToolbar, MarkdownSourceActions, etc.)
// lives in the markdown/ folder; this file reuses them by import.

import { lazy, Suspense, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { EditorView } from "@codemirror/view";
import type { SearchProvider } from "../types";
import type { SourceEditorViewState } from "../txt/TxtEditor";
import { collectMarkdownHeadings } from "../markdown/markdownTools";
import { Dropdown, Item, Sep, TBtn } from "../toolbarPrimitives";
import { MdxPreviewFrame } from "./MdxPreviewFrame";

// Source editor is lazy so the FIRST md/mdx open stays light; the MDX iframe boots in parallel.
const TextEditor = lazy(() => import("../txt/TxtEditor").then((m) => ({ default: m.TextEditor })));

interface Props {
  text: string;
  documentPath?: string;
  devMode?: boolean;
  showSource: boolean;
  onChange: (text: string) => void;
  onSave: () => void;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  findBar?: ReactNode;
  onOpenPath?: (path: string, opts?: { background?: boolean }) => void;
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

export function MdxSplitPane({ text, documentPath, showSource, onChange, onSave, registerSearchProvider, findBar, onOpenPath }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sourceViewStateRef = useRef<SourceEditorViewState | null>(null);
  const sourceEditorRef = useRef<EditorView | null>(null);
  const syncOriginRef = useRef<"source" | "preview" | null>(null);
  const [sourceWidth, setSourceWidth] = useState(42);
  const [sourceFullscreen, setSourceFullscreen] = useState(false);
  const [sourceFocusMode, setSourceFocusMode] = useState(false);
  const [sourceTypewriterMode, setSourceTypewriterMode] = useState(false);
  const headings = collectMarkdownHeadings(text);

  // The active surface owns find: the source editor while the drawer is open, else the MDX
  // preview. publish() exposes whichever is active so neither child's register/unregister can
  // clobber the other during the toggle. Same invariant as MarkdownSplitPane.tsx:54-64.
  const previewProviderRef = useRef<SearchProvider | null>(null);
  const sourceProviderRef = useRef<SearchProvider | null>(null);
  const showSourceRef = useRef(showSource);
  showSourceRef.current = showSource;
  const publish = useCallback(() => {
    registerSearchProvider(showSourceRef.current ? sourceProviderRef.current : previewProviderRef.current);
  }, [registerSearchProvider]);
  const registerPreviewProvider = useCallback((p: SearchProvider | null) => { previewProviderRef.current = p; publish(); }, [publish]);
  const registerSourceProvider = useCallback((p: SearchProvider | null) => { sourceProviderRef.current = p; publish(); }, [publish]);
  useEffect(() => { publish(); }, [showSource, publish]);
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

  // MDX doesn't have a per-line scroll-spy (it lives in an iframe; we'd need postMessage ping).
  // The source-side outline + the source jump are still wired. Ponytail: this is the named
  // ceiling on preview→source line sync for MDX. Upgrade when the in-frame runtime reports
  // topVisibleLine over postMessage.
  const jumpSourceToLine = useCallback((lineNumber: number) => {
    const view = sourceEditorRef.current;
    if (!view) return;
    const line = view.state.doc.line(Math.max(1, Math.min(lineNumber, view.state.doc.lines)));
    syncOriginRef.current = "preview";
    view.focus();
    view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: "center" }),
    });
    window.setTimeout(() => {
      if (syncOriginRef.current === "preview") syncOriginRef.current = null;
    }, 180);
  }, []);

  return (
    <div ref={containerRef} className="flex h-full min-h-0 min-w-0 bg-ink">
      {/* Preview is ALWAYS mounted (never remounts when the source drawer opens/closes). */}
      {!(drawer && sourceFullscreen) && (
        <section className="relative min-h-0 min-w-0 flex-1">
          <div data-document-scroll className="h-full overflow-auto">
            <MdxPreviewFrame
              source={text}
              documentPath={documentPath ?? ""}
              onOpenPath={onOpenPath}
              registerSearchProvider={registerPreviewProvider}
            />
          </div>
        </section>
      )}

      {drawer && !sourceFullscreen && (
        <div
          onPointerDown={startResize}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize MDX source drawer"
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
                  <MdxSourceActions
                    headings={headings}
                    focusMode={sourceFocusMode}
                    typewriterMode={sourceTypewriterMode}
                    sourceFullscreen={sourceFullscreen}
                    onJumpLine={jumpSourceToLine}
                    onToggleFocus={() => setSourceFocusMode((value) => !value)}
                    onToggleTypewriter={() => setSourceTypewriterMode((value) => !value)}
                    onToggleFullscreen={() => setSourceFullscreen((value) => !value)}
                  />
                }
                initialViewState={sourceViewStateRef.current}
                onViewStateChange={(state) => {
                  sourceViewStateRef.current = state;
                }}
                onEditorReady={(view) => {
                  sourceEditorRef.current = view;
                }}
                autoFocus
                sourceFocusMode={sourceFocusMode}
                sourceTypewriterMode={sourceTypewriterMode}
              />
            </Suspense>
          </div>
        </section>
      )}
    </div>
  );
}

function MdxSourceActions({
  headings,
  focusMode,
  typewriterMode,
  sourceFullscreen,
  onJumpLine,
  onToggleFocus,
  onToggleTypewriter,
  onToggleFullscreen,
}: {
  headings: ReturnType<typeof collectMarkdownHeadings>;
  focusMode: boolean;
  typewriterMode: boolean;
  sourceFullscreen: boolean;
  onJumpLine: (line: number) => void;
  onToggleFocus: () => void;
  onToggleTypewriter: () => void;
  onToggleFullscreen: () => void;
}) {
  return (
    <>
      {headings.length > 0 && (
        <Dropdown label="outline" title="Jump to heading" minWidth={72} panelWidth={220}>
          {(close) =>
            headings.map((heading) => (
              <Item
                key={`${heading.line}-${heading.text}`}
                onRun={() => {
                  onJumpLine(heading.line);
                  close();
                }}
              >
                <span style={{ paddingLeft: (heading.depth - 1) * 10 }}>{heading.text || `Line ${heading.line}`}</span>
              </Item>
            ))
          }
        </Dropdown>
      )}
      <Sep />
      <TBtn label="focus" title="Focus current source line" active={focusMode} onRun={onToggleFocus} width={50} />
      <TBtn label="type" title="Typewriter source mode" active={typewriterMode} onRun={onToggleTypewriter} width={42} />
      <TBtn
        label={<FullscreenIcon restore={sourceFullscreen} />}
        title={sourceFullscreen ? "Restore MDX split" : "Expand MDX source"}
        onRun={onToggleFullscreen}
      />
    </>
  );
}
