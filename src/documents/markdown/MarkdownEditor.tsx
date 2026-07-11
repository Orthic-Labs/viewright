import { useCallback, useEffect, useMemo, useRef } from "react";
import { baseKeymap } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import type { Node as ProseMirrorNode } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";
import { applyHighlights, clearHighlights, findLiteralMatches, mapOffsetToDOM } from "../searchUtils";
import { logEvent, logPerf } from "../../state/diagnostics";
import { scheduleAfterPaint } from "../../app/deferredMount";
import {
  markdownToPmDoc,
  outlineHeadingsFor,
  pmDocToMarkdown,
  shouldParseMarkdownPaste,
} from "./markdownHybridMarkdown";
import {
  RenderedRawBlockView,
  type ProtectedRenderContext,
} from "./MarkdownProtectedBlock";
import {
  replaceWholeDocumentWithMarkdown,
  searchMappingsFor,
  selectBlockFromLeftEdge,
} from "./markdownHybridDom";

interface Props {
  text: string;
  onChange: (text: string) => void;
  onSave?: () => void;
  onEditorReady?: (view: EditorView | null) => void;
  registerSearchProvider?: (provider: SearchProvider | null) => void;
  documentPath?: string;
  onOpenPath?: (path: string) => void;
  onSourceJump?: (line: number) => void;
}

const EMPTY_SEARCH: SearchResult = { count: 0, activeIndex: -1 };

function isBlankDoc(doc: ProseMirrorNode) {
  return doc.childCount === 1 && doc.firstChild?.type.name === "paragraph" && doc.textContent === "";
}

export function MarkdownEditor({
  text,
  onChange,
  onEditorReady,
  registerSearchProvider,
  documentPath,
  onOpenPath,
  onSourceJump,
}: Props) {
  const sourceHeadings = useMemo(() => outlineHeadingsFor(text), [text]);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latestTextRef = useRef(text);
  latestTextRef.current = text;
  const composingRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const onEditorReadyRef = useRef(onEditorReady);
  const renderContextRef = useRef<ProtectedRenderContext>({
    documentPath,
    onOpenPath,
    onSourceJump,
    sourceHeadings,
  });
  const searchStateRef = useRef<{ query: string; options: SearchOptions; activeIndex: number }>({
    query: "",
    options: { matchCase: false, wholeWord: false },
    activeIndex: -1,
  });

  useEffect(() => {
    onChangeRef.current = onChange;
    onEditorReadyRef.current = onEditorReady;
    renderContextRef.current = { documentPath, onOpenPath, onSourceJump, sourceHeadings };
  }, [onChange, onEditorReady, documentPath, onOpenPath, onSourceJump, sourceHeadings]);

  const emitChange = useCallback((doc: ProseMirrorNode) => {
    onChangeRef.current(pmDocToMarkdown(doc));
  }, []);

  const runFind = useCallback((query: string, options: SearchOptions, requestedIndex = 0): SearchResult => {
    const view = viewRef.current;
    if (!view || !query) {
      clearHighlights();
      searchStateRef.current = { query, options, activeIndex: -1 };
      return EMPTY_SEARCH;
    }

    const { text: flatText, mappings } = searchMappingsFor(view.dom);
    const matches = findLiteralMatches(flatText, query, options);
    if (!matches.length) {
      clearHighlights();
      searchStateRef.current = { query, options, activeIndex: -1 };
      return EMPTY_SEARCH;
    }

    const activeIndex = ((requestedIndex % matches.length) + matches.length) % matches.length;
    const ranges = matches.map((match) => {
      const start = mapOffsetToDOM(mappings, match.start);
      const end = mapOffsetToDOM(mappings, match.end);
      const range = document.createRange();
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      return range;
    });
    applyHighlights(ranges, activeIndex);
    ranges[activeIndex]?.startContainer.parentElement?.scrollIntoView?.({ block: "center" });
    searchStateRef.current = { query, options, activeIndex };
    return { count: matches.length, activeIndex };
  }, []);

  const stepFind = useCallback(
    (direction: 1 | -1): SearchResult => {
      const state = searchStateRef.current;
      if (!state.query || state.activeIndex < 0) return EMPTY_SEARCH;
      return runFind(state.query, state.options, state.activeIndex + direction);
    },
    [runFind],
  );

  const refreshFind = useCallback(() => {
    const state = searchStateRef.current;
    if (state.query) runFind(state.query, state.options, state.activeIndex);
  }, [runFind]);

  const focusFromShell = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const view = viewRef.current;
    const target = event.target as HTMLElement | null;
    if (!view || target?.closest(".ProseMirror")) return;
    if (selectBlockFromLeftEdge(view.dom, event.nativeEvent, event.currentTarget)) return;
    event.preventDefault();
    view.focus();
  }, []);

  const createState = useCallback(
    (source: string) =>
      EditorState.create({
        doc: markdownToPmDoc(source),
        plugins: [
          history(),
          keymap({
            "Mod-z": undo,
            "Mod-y": redo,
            "Mod-Shift-z": redo,
          }),
          keymap(baseKeymap),
        ],
      }),
    [],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // Cold-mount instrumentation. Naming follows the cold-mount-cost plan
    // (docs/plans/2026-07-10-viewright-cold-mount-architecture.md): parse vs EditorView split.
    const mountStart = performance.now();
    performance.mark("md:parse:start");
    const viewState = createState(latestTextRef.current);
    performance.mark("md:editorView:start");
    const view = new EditorView(host, {
      state: viewState,
      nodeViews: {
        raw_block: (node, view, getPos) =>
          new RenderedRawBlockView(node, view, getPos as () => number | undefined, renderContextRef),
      },
      attributes: {
        role: "textbox",
        "aria-label": "Markdown Hybrid editor",
        "aria-multiline": "true",
        class: "vr-pm-markdown-doc",
      },
      handleDOMEvents: {
        mousedown: (nextView, event) => selectBlockFromLeftEdge(nextView.dom, event as MouseEvent),
        compositionstart: () => {
          composingRef.current = true;
          return false;
        },
        compositionend: (nextView) => {
          composingRef.current = false;
          queueMicrotask(() => {
            if (viewRef.current === nextView) emitChange(nextView.state.doc);
          });
          return false;
        },
        paste: (nextView, event) => {
          const clipboardEvent = event as ClipboardEvent;
          const pastedText = clipboardEvent.clipboardData?.getData("text/plain") ?? "";
          if (!pastedText || !shouldParseMarkdownPaste(pastedText)) return false;

          event.preventDefault();
          if (isBlankDoc(nextView.state.doc)) {
            replaceWholeDocumentWithMarkdown(nextView, pastedText);
            return true;
          }

          const pastedDoc = markdownToPmDoc(pastedText);
          nextView.dispatch(
            nextView.state.tr.replaceSelection(pastedDoc.slice(0, pastedDoc.content.size)).scrollIntoView(),
          );
          return true;
        },
      },
      dispatchTransaction(transaction) {
        const nextState = view.state.apply(transaction);
        view.updateState(nextState);
        if (transaction.docChanged && !composingRef.current && !view.composing) {
          emitChange(nextState.doc);
          queueMicrotask(refreshFind);
        }
      },
    });
    viewRef.current = view;
    onEditorReadyRef.current?.(view);
    performance.mark("md:editorView:end");
    performance.measure("md:parse", "md:parse:start", "md:editorView:start");
    performance.measure("md:editorView", "md:editorView:start", "md:editorView:end");
    logPerf("md:cold-mount", mountStart, `path=${documentPath ?? "<anon>"}; text=${latestTextRef.current.length}`);
    // viewer:content:paint — true post-paint marker. rAF×2 ensures the browser has actually
    // committed the EditorView's first DOM to the screen, not just the React tree.
    const cancelContentPaint = scheduleAfterPaint(() => {
      logEvent("viewer:content:paint", `format=md; path=${documentPath ?? "<anon>"}`);
    });
    return () => {
      cancelContentPaint();
      if (viewRef.current === view) viewRef.current = null;
      onEditorReadyRef.current?.(null);
      clearHighlights();
      view.destroy();
    };
  }, [createState, emitChange, refreshFind, documentPath]);

  useEffect(() => {
    if (!registerSearchProvider) return;
    const provider: SearchProvider = {
      kind: "markdown-preview",
      canReplace: false,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: runFind,
      next: () => stepFind(1),
      prev: () => stepFind(-1),
      seek: (matchIndex) => {
        const state = searchStateRef.current;
        if (state.query) runFind(state.query, state.options, matchIndex);
      },
      close: () => {
        searchStateRef.current = {
          query: "",
          options: searchStateRef.current.options,
          activeIndex: -1,
        };
        clearHighlights();
      },
    };
    registerSearchProvider(provider);
    return () => {
      provider.close();
      registerSearchProvider(null);
    };
  }, [registerSearchProvider, runFind, stepFind]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || pmDocToMarkdown(view.state.doc) === text) return;
    view.updateState(createState(text));
    refreshFind();
  }, [createState, refreshFind, text]);

  return (
    <div className="h-full min-h-0 min-w-0 overflow-auto bg-ink">
      <div ref={hostRef} className="min-h-full px-8 py-6" onMouseDown={focusFromShell} />
    </div>
  );
}
