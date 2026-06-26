import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FullscreenIcon } from "../FullscreenIcon";
import { useSplitResize } from "../useSplitResize";
import type { EditorView } from "@codemirror/view";
import type { SearchProvider, ViewMode } from "../types";
import type { SourceEditorViewState } from "../txt/TxtEditor";
import { scrollPosIntoView } from "../txt/cmScroll";
import { MarkdownHybridEditor } from "./MarkdownHybridEditor";
import { collectMarkdownHeadings } from "./markdownTools";
import { Dropdown, Item, Sep, TBtn } from "../toolbarPrimitives";

// Source editor (CodeMirror) is lazy so md OPEN stays light — only the preview loads. DocumentRouter
// prefetches this chunk when a md doc opens, so by the time the drawer is opened it's already warm
// (no skeleton). The preview never unmounts, so the Suspense fallback only ever covers the drawer.
const TextEditor = lazy(() => import("../txt/TxtEditor").then((m) => ({ default: m.TextEditor })));

export function selectAndScrollSourceLine(view: EditorView, lineNumber: number) {
  const line = view.state.doc.line(Math.max(1, Math.min(lineNumber, view.state.doc.lines)));
  view.dispatch({
    selection: { anchor: line.from, head: line.to },
    scrollIntoView: true,
    userEvent: "select.pointer",
  });
  scrollPosIntoView(view, line.from);
  view.focus();
}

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
  onChangeView?: (view: ViewMode) => void;
}

export function MarkdownSplitPane({
  text,
  showSource,
  onChange,
  onSave,
  registerSearchProvider,
  findBar,
  documentPath,
  onOpenPath,
  onChangeView,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sourceViewStateRef = useRef<SourceEditorViewState | null>(null);
  const sourceEditorRef = useRef<EditorView | null>(null);
  const pendingSourceLineRef = useRef<number | null>(null);
  const [sourceWidth, setSourceWidth] = useState(42); // % — wide enough for Markdown tools while keeping preview visible
  const [sourceFullscreen, setSourceFullscreen] = useState(false);
  const [sourceFocusMode, setSourceFocusMode] = useState(false);
  const [sourceTypewriterMode, setSourceTypewriterMode] = useState(false);
  const headings = collectMarkdownHeadings(text);

  // The active surface owns find: Hybrid when rendered, Source while the drawer is open.
  const hybridProviderRef = useRef<SearchProvider | null>(null);
  const sourceProviderRef = useRef<SearchProvider | null>(null);
  const showSourceRef = useRef(showSource);
  showSourceRef.current = showSource;
  const publish = useCallback(() => {
    registerSearchProvider(showSourceRef.current ? sourceProviderRef.current : hybridProviderRef.current);
  }, [registerSearchProvider]);
  const registerHybridProvider = useCallback(
    (p: SearchProvider | null) => {
      hybridProviderRef.current = p;
      publish();
    },
    [publish],
  );
  const registerSourceProvider = useCallback(
    (p: SearchProvider | null) => {
      sourceProviderRef.current = p;
      publish();
    },
    [publish],
  );
  useEffect(() => {
    publish();
  }, [showSource, publish]); // re-expose the active surface when the drawer toggles
  useEffect(() => () => registerSearchProvider(null), [registerSearchProvider]);

  const startResize = useSplitResize(containerRef, setSourceWidth);

  const drawer = showSource;

  const jumpSourceToLine = useCallback((lineNumber: number) => {
    const view = sourceEditorRef.current;
    if (!view) return;
    selectAndScrollSourceLine(view, lineNumber);
    requestAnimationFrame(() => selectAndScrollSourceLine(view, lineNumber));
    window.setTimeout(() => selectAndScrollSourceLine(view, lineNumber), 80);
    window.setTimeout(() => selectAndScrollSourceLine(view, lineNumber), 250);
  }, []);

  const openSourceAtLine = useCallback(
    (lineNumber: number) => {
      pendingSourceLineRef.current = lineNumber;
      if (!showSourceRef.current) {
        onChangeView?.("source");
        return;
      }
      jumpSourceToLine(lineNumber);
      pendingSourceLineRef.current = null;
    },
    [jumpSourceToLine, onChangeView],
  );

  useEffect(() => {
    if (!drawer || pendingSourceLineRef.current == null || !sourceEditorRef.current) return;
    const line = pendingSourceLineRef.current;
    pendingSourceLineRef.current = null;
    jumpSourceToLine(line);
  }, [drawer, jumpSourceToLine]);

  return (
    <div ref={containerRef} className="flex h-full min-h-0 min-w-0 bg-ink">
      {/* Hybrid render is ALWAYS mounted unless source is fullscreen; Source remains the full-fidelity escape hatch. */}
      {!(drawer && sourceFullscreen) && (
        <section className="relative min-h-0 min-w-0 flex-1">
          <MarkdownHybridEditor
            text={text}
            onChange={onChange}
            onSave={onSave}
            documentPath={documentPath}
            onOpenPath={onOpenPath}
            onSourceJump={openSourceAtLine}
            registerSearchProvider={registerHybridProvider}
          />
        </section>
      )}

      {drawer && !sourceFullscreen && (
        <div
          onPointerDown={startResize}
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize markdown source drawer"
          className="w-1.5 shrink-0 cursor-col-resize bg-line transition-colors hover:bg-copper/60"
        />
      )}

      {drawer && (
        <section
          className={`relative flex min-h-0 min-w-0 flex-col bg-panel ${sourceFullscreen ? "-ml-px flex-1" : "shrink-0 border-l border-line"}`}
          style={sourceFullscreen ? undefined : { width: `${sourceWidth}%` }}
        >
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
                  if (view && pendingSourceLineRef.current != null) {
                    const line = pendingSourceLineRef.current;
                    pendingSourceLineRef.current = null;
                    jumpSourceToLine(line);
                  }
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
                <span style={{ paddingLeft: (heading.depth - 1) * 10 }}>
                  {heading.text || `Line ${heading.line}`}
                </span>
              </Item>
            ))
          }
        </Dropdown>
      )}
      <Sep />
      <TBtn
        label="focus"
        title="Focus current source line"
        active={focusMode}
        onRun={onToggleFocus}
        width={50}
      />
      <TBtn
        label="type"
        title="Typewriter source mode"
        active={typewriterMode}
        onRun={onToggleTypewriter}
        width={42}
      />
      <TBtn
        label={<FullscreenIcon restore={sourceFullscreen} />}
        title={sourceFullscreen ? "Restore markdown split" : "Expand markdown source"}
        onRun={onToggleFullscreen}
      />
    </>
  );
}
