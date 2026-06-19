import { lazy, Suspense, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { EditorView } from "@codemirror/view";
import type { SearchProvider } from "../types";
import type { SourceEditorViewState } from "../txt/TxtEditor";
import { MarkdownView } from "./MarkdownView";
import { collectMarkdownHeadings } from "./markdownTools";
import { Dropdown, Item, Sep, TBtn } from "../toolbarPrimitives";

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
  const sourceEditorRef = useRef<EditorView | null>(null);
  const syncOriginRef = useRef<"source" | "preview" | null>(null);
  const [sourceWidth, setSourceWidth] = useState(42); // % — wide enough for Markdown tools while keeping preview visible
  const [sourceFullscreen, setSourceFullscreen] = useState(false);
  const [sourceFocusMode, setSourceFocusMode] = useState(false);
  const [sourceTypewriterMode, setSourceTypewriterMode] = useState(false);
  const headings = collectMarkdownHeadings(text);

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

  const jumpPreviewToLine = useCallback((lineNumber: number) => {
    const root = containerRef.current;
    const scroller = root?.querySelector<HTMLElement>("[data-document-scroll]");
    const blocks = Array.from(root?.querySelectorAll<HTMLElement>("[data-md-line]") ?? []);
    const target =
      blocks.find((block) => Number(block.dataset.mdLine) >= lineNumber) ??
      [...blocks].reverse().find((block) => Number(block.dataset.mdLine) <= lineNumber);
    if (!target || !scroller) return;
    syncOriginRef.current = "source";
    scroller.scrollTo({ top: Math.max(0, target.offsetTop - 24), behavior: "auto" });
    window.setTimeout(() => {
      if (syncOriginRef.current === "source") syncOriginRef.current = null;
    }, 180);
  }, []);

  const onPreviewLineChange = useCallback((line: number) => {
    if (!drawer || syncOriginRef.current === "source") return;
    // Never let the preview's passive scroll-sync move the source caret while the user is editing the
    // source: pressing Enter at the bottom scrolls the source → syncs the preview → fires this back
    // (sometimes past the 180ms syncOrigin guard), and jumpSourceToLine sets the selection, yanking the
    // caret to the preview's top line. hasFocus means the user is in the source, so leave it alone.
    if (sourceEditorRef.current?.hasFocus) return;
    jumpSourceToLine(line);
  }, [drawer, jumpSourceToLine]);

  const onSourceScrollLine = useCallback((line: number) => {
    if (!drawer || syncOriginRef.current === "preview") return;
    jumpPreviewToLine(line);
  }, [drawer, jumpPreviewToLine]);

  return (
    <div ref={containerRef} className="flex h-full min-h-0 min-w-0 bg-ink">
      {/* Preview is ALWAYS mounted (never remounts when the source drawer opens/closes). */}
      {!(drawer && sourceFullscreen) && (
        <section className="relative min-h-0 min-w-0 flex-1">
          <div data-document-scroll className="h-full overflow-auto">
            <MarkdownView
              source={text}
              devMode={devMode}
              registerSearchProvider={registerPreviewProvider}
              documentPath={documentPath}
              onOpenPath={onOpenPath}
              onSourceJump={(line) => {
                if (drawer) jumpSourceToLine(line);
              }}
              onPreviewLineChange={drawer ? onPreviewLineChange : undefined}
            />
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
                <MarkdownSourceActions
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
              onSourceScrollLine={onSourceScrollLine}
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

function MarkdownSourceActions({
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
        title={sourceFullscreen ? "Restore markdown split" : "Expand markdown source"}
        onRun={onToggleFullscreen}
      />
    </>
  );
}
