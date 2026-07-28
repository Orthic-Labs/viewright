import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useEditText } from "../../app/useEditText";
import { FullscreenIcon } from "../FullscreenIcon";
import { useSplitResize } from "../useSplitResize";
import type { EditorView } from "@codemirror/view";
import type { SearchProvider, ViewMode } from "../types";
import type { SourceEditorViewState } from "../txt/TxtEditor";
import { scrollPosIntoView } from "../txt/cmScroll";
import { MarkdownEditor } from "./MarkdownEditor";
import { collectMarkdownHeadings } from "./markdownTools";
import { Dropdown, Item, Sep, TBtn } from "../toolbarPrimitives";
import { printDocumentContent } from "../../app/documentPrinting";
import { logError } from "../../state/diagnostics";
import { toast } from "../../state/toastBus";

// Source editor (CodeMirror) is lazy so md OPEN stays light — only the preview loads. DocumentRouter
// prefetches this chunk when a md doc opens, so by the time the drawer is opened it's already warm
// (no skeleton). The preview never unmounts, so the Suspense fallback only ever covers the drawer.
const TextEditor = lazy(() => import("../txt/TxtEditor").then((m) => ({ default: m.TextEditor })));
const noopSubscribeEdits = (_path: string, _cb: () => void) => () => {};
const noopEditSnapshot = (_path: string) => undefined;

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
  subscribeEdits?: (path: string, cb: () => void) => () => void;
  getEditSnapshot?: (path: string) => string | undefined;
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
  active?: boolean;
}

export function MarkdownSourceDrawer({
  text,
  onChange,
  onSave,
  registerSourceProvider,
  findBar,
  headings,
  sourceFocusMode,
  sourceTypewriterMode,
  sourceFullscreen,
  sourceWidth,
  initialViewState,
  onJumpLine,
  onToggleFocus,
  onToggleTypewriter,
  onToggleFullscreen,
  onViewStateChange,
  onEditorReady,
  restoreTitle,
  expandTitle,
  className = `relative flex min-h-0 min-w-0 flex-col bg-panel ${sourceFullscreen ? "-ml-px flex-1" : "shrink-0 border-l border-line"}`,
}: {
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
  registerSourceProvider: (provider: SearchProvider | null) => void;
  findBar?: ReactNode;
  headings: ReturnType<typeof collectMarkdownHeadings>;
  sourceFocusMode: boolean;
  sourceTypewriterMode: boolean;
  sourceFullscreen: boolean;
  sourceWidth: number;
  initialViewState: SourceEditorViewState | null;
  onJumpLine: (line: number) => void;
  onToggleFocus: () => void;
  onToggleTypewriter: () => void;
  onToggleFullscreen: () => void;
  onViewStateChange: (state: SourceEditorViewState) => void;
  onEditorReady: (view: EditorView | null) => void;
  restoreTitle?: string;
  expandTitle?: string;
  className?: string;
}) {
  return (
    <section className={className} style={sourceFullscreen ? undefined : { width: `${sourceWidth}%` }}>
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
                onJumpLine={onJumpLine}
                onToggleFocus={onToggleFocus}
                onToggleTypewriter={onToggleTypewriter}
                onToggleFullscreen={onToggleFullscreen}
                restoreTitle={restoreTitle}
                expandTitle={expandTitle}
              />
            }
            initialViewState={initialViewState}
            onViewStateChange={onViewStateChange}
            onEditorReady={onEditorReady}
            autoFocus
            sourceFocusMode={sourceFocusMode}
            sourceTypewriterMode={sourceTypewriterMode}
          />
        </Suspense>
      </div>
    </section>
  );
}

export function useMarkdownSourceDrawer(
  text: string,
  onEditorReady?: (view: EditorView | null, jumpSourceToLine: (lineNumber: number) => void) => void,
) {
  const sourceViewStateRef = useRef<SourceEditorViewState | null>(null);
  const sourceEditorRef = useRef<EditorView | null>(null);
  const [sourceWidth, setSourceWidth] = useState(42); // % — wide enough for Markdown tools while keeping preview visible
  const [sourceFullscreen, setSourceFullscreen] = useState(false);
  const [sourceFocusMode, setSourceFocusMode] = useState(false);
  const [sourceTypewriterMode, setSourceTypewriterMode] = useState(false);
  const headings = useMemo(() => collectMarkdownHeadings(text), [text]);

  const jumpSourceToLine = useCallback((lineNumber: number) => {
    const view = sourceEditorRef.current;
    if (!view) return;
    selectAndScrollSourceLine(view, lineNumber);
    requestAnimationFrame(() => selectAndScrollSourceLine(view, lineNumber));
    window.setTimeout(() => selectAndScrollSourceLine(view, lineNumber), 80);
    window.setTimeout(() => selectAndScrollSourceLine(view, lineNumber), 250);
  }, []);

  const drawerProps = {
    headings,
    sourceFocusMode,
    sourceTypewriterMode,
    sourceFullscreen,
    sourceWidth,
    initialViewState: sourceViewStateRef.current,
    onJumpLine: jumpSourceToLine,
    onToggleFocus: () => setSourceFocusMode((value) => !value),
    onToggleTypewriter: () => setSourceTypewriterMode((value) => !value),
    onToggleFullscreen: () => setSourceFullscreen((value) => !value),
    onViewStateChange: (state: SourceEditorViewState) => {
      sourceViewStateRef.current = state;
    },
    onEditorReady: (view: EditorView | null) => {
      sourceEditorRef.current = view;
      onEditorReady?.(view, jumpSourceToLine);
    },
  };

  return {
    sourceWidth,
    setSourceWidth,
    sourceFullscreen,
    sourceEditorRef,
    jumpSourceToLine,
    drawerProps,
  };
}

export function MarkdownSplitPane({
  text,
  showSource,
  onChange,
  onSave,
  registerSearchProvider,
  findBar,
  documentPath,
  subscribeEdits,
  getEditSnapshot,
  onOpenPath,
  onChangeView,
  active = false,
}: Props) {
  const liveText = useEditText(
    subscribeEdits ?? noopSubscribeEdits,
    getEditSnapshot ?? noopEditSnapshot,
    documentPath ?? "",
  );
  const [localText, setLocalText] = useState(() => liveText ?? text);
  const propTextRef = useRef(text);
  useEffect(() => {
    if (propTextRef.current === text) return;
    propTextRef.current = text;
    setLocalText(text);
  }, [text]);
  useEffect(() => {
    if (liveText !== undefined && liveText !== localText) setLocalText(liveText);
  }, [liveText, localText]);
  const handleChange = useCallback((next: string) => {
    setLocalText(next);
    onChange(next);
  }, [onChange]);
  const renderedText = localText;
  const containerRef = useRef<HTMLDivElement>(null);
  const pendingSourceLineRef = useRef<number | null>(null);
  const { sourceWidth, setSourceWidth, sourceFullscreen, sourceEditorRef, jumpSourceToLine, drawerProps } =
    useMarkdownSourceDrawer(renderedText, (view, jumpLine) => {
      if (view && pendingSourceLineRef.current != null) {
        const line = pendingSourceLineRef.current;
        pendingSourceLineRef.current = null;
        jumpLine(line);
      }
    });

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
  }, [publish]); // re-expose the active surface when the drawer toggles
  useEffect(() => () => registerSearchProvider(null), [registerSearchProvider]);

  const startResize = useSplitResize(containerRef, setSourceWidth);

  const drawer = showSource;

  useEffect(() => {
    if (!active) return;
    const onPrint = (event: Event) => {
      const source = containerRef.current?.querySelector<HTMLElement>(".vr-pm-markdown-doc");
      if (!source) return;
      event.preventDefault();
      void printDocumentContent({ kind: "rich-text", element: source })
        .then((printed) => {
          if (printed) return;
          logError("print:failed", "md");
          toast("Couldn't open print dialog", "error");
        })
        .catch((error) => {
          logError("print:failed", `md: ${error instanceof Error ? error.message : String(error)}`);
          toast("Couldn't open print dialog", "error");
        });
    };
    window.addEventListener("viewright:print", onPrint);
    return () => window.removeEventListener("viewright:print", onPrint);
  }, [active]);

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
  }, [drawer, jumpSourceToLine, sourceEditorRef.current]);

  return (
    <div ref={containerRef} className="flex h-full min-h-0 min-w-0 bg-ink">
      {/* Hybrid render is ALWAYS mounted unless source is fullscreen; Source remains the full-fidelity escape hatch. */}
      {!(drawer && sourceFullscreen) && (
        <section className="relative min-h-0 min-w-0 flex-1">
          <MarkdownEditor
            text={renderedText}
            onChange={handleChange}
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
          aria-valuemin={30}
          aria-valuenow={sourceWidth}
          aria-label="Resize markdown source drawer"
          className="w-1.5 shrink-0 cursor-col-resize bg-line transition-colors hover:bg-copper/60"
        />
      )}

      {drawer && (
        <MarkdownSourceDrawer
          text={renderedText}
          onChange={handleChange}
          onSave={onSave}
          registerSourceProvider={registerSourceProvider}
          findBar={findBar}
          {...drawerProps}
        />
      )}
    </div>
  );
}

export function MarkdownSourceActions({
  headings,
  focusMode,
  typewriterMode,
  sourceFullscreen,
  onJumpLine,
  onToggleFocus,
  onToggleTypewriter,
  onToggleFullscreen,
  restoreTitle = "Restore markdown split",
  expandTitle = "Expand markdown source",
}: {
  headings: ReturnType<typeof collectMarkdownHeadings>;
  focusMode: boolean;
  typewriterMode: boolean;
  sourceFullscreen: boolean;
  onJumpLine: (line: number) => void;
  onToggleFocus: () => void;
  onToggleTypewriter: () => void;
  onToggleFullscreen: () => void;
  restoreTitle?: string;
  expandTitle?: string;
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
        title={sourceFullscreen ? restoreTitle : expandTitle}
        onRun={onToggleFullscreen}
      />
    </>
  );
}
