import { useCallback, useEffect, useMemo, useRef } from "react";
import { baseKeymap } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import type { Node as ProseMirrorNode } from "prosemirror-model";
import { EditorState, TextSelection, type Selection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";
import {
  applyHighlights,
  clearHighlights,
  findLiteralMatches,
  mapOffsetToDOM,
} from "../searchUtils";
import { logEvent, logPerf } from "../../state/diagnostics";
import { scheduleAfterPaint } from "../../app/deferredMount";
import {
  markdownToPmDoc,
  normalizeSoftWraps,
  outlineHeadingsFor,
  pmDocToMarkdown,
  shouldParseMarkdownPaste,
} from "./markdownHybridMarkdown";
import { parseToTree } from "./parseMarkdown";
import { collectSourceMapHeadings, type MappedMarkdownHeading } from "./markdownTools";
import { RenderedRawBlockView, type ProtectedRenderContext } from "./MarkdownProtectedBlock";
import type { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";
import { MarkdownSurfaceId } from "./core/MarkdownDocumentTypes";
import { commitPmTransactionToCore } from "./projection/pmProjectionSync";
import { NativeMarkdownAssetClient, validateMarkdownAsset } from "./assets/markdownAsset";
import { DEFAULT_MARKDOWN_ASSET_SETTINGS } from "./assets/markdownAssetSettings";
import { smartPaste } from "./assets/smartPaste";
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
  onCaretOffsetChange?: (offset: number) => void;
  core?: MarkdownDocumentCore | null;
  /** Source-map headings already collected by the owning split pane. Supplying them keeps the scan
   *  to ONE pass per revision — both surfaces need the same list, and it is recomputed per keystroke. */
  mappedHeadings?: readonly MappedMarkdownHeading[];
}

const EMPTY_SEARCH: SearchResult = { count: 0, activeIndex: -1 };

function isBlankDoc(doc: ProseMirrorNode) {
  return (
    doc.childCount === 1 && doc.firstChild?.type.name === "paragraph" && doc.textContent === ""
  );
}

export function MarkdownEditor({
  text,
  onChange,
  onEditorReady,
  registerSearchProvider,
  documentPath,
  onOpenPath,
  onSourceJump,
  onCaretOffsetChange,
  core,
  mappedHeadings,
}: Props) {
  const sourceHeadings = useMemo(() => {
    if (!core) return outlineHeadingsFor(text);
    const collected =
      mappedHeadings ??
      (() => {
        const snapshot = core.snapshot();
        return collectSourceMapHeadings(snapshot.logicalSource, snapshot.sourceMap);
      })();
    return collected.filter((heading) => heading.depth <= 3);
  }, [core, text, mappedHeadings]);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latestTextRef = useRef(text);
  latestTextRef.current = text;
  const composingRef = useRef(false);
  const compositionBaseDocRef = useRef<ProseMirrorNode | null>(null);
  const projectionRevisionRef = useRef(core?.state.revision ?? 0);
  const committingHybridProjectionRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const onCaretOffsetChangeRef = useRef(onCaretOffsetChange);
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
    onCaretOffsetChangeRef.current = onCaretOffsetChange;
    onEditorReadyRef.current = onEditorReady;
    renderContextRef.current = { documentPath, onOpenPath, onSourceJump, sourceHeadings };
  }, [
    onCaretOffsetChange,
    onChange,
    onEditorReady,
    documentPath,
    onOpenPath,
    onSourceJump,
    sourceHeadings,
  ]);

  const emitChange = useCallback((doc: ProseMirrorNode) => {
    onChangeRef.current(pmDocToMarkdown(doc));
  }, []);

  const runFind = useCallback(
    (query: string, options: SearchOptions, requestedIndex = 0): SearchResult => {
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
    },
    [],
  );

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

  const syncFromCore = useCallback(
    (view: EditorView, documentCore: MarkdownDocumentCore) => {
      projectionRevisionRef.current = documentCore.state.revision;
      view.updateState(createStateFromCore(documentCore, captureTopLevelSelection(view.state)));
      queueMicrotask(refreshFind);
    },
    [refreshFind],
  );

  const commitHybridProjection = useCallback(
    (before: ProseMirrorNode, after: ProseMirrorNode, options: Parameters<typeof commitPmTransactionToCore>[3]) => {
      if (!core) return;
      committingHybridProjectionRef.current = true;
      try {
        commitPmTransactionToCore(core, before, after, options);
      } finally {
        committingHybridProjectionRef.current = false;
      }
    },
    [core],
  );

  const pasteThroughCore = useCallback(
    (view: EditorView, event: ClipboardEvent): boolean => {
      if (!core) return false;
      const html = event.clipboardData?.getData("text/html") ?? "";
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (!html) return false;
      event.preventDefault();
      const snapshot = core.snapshot();
      const client = new NativeMarkdownAssetClient();
      const saved: string[] = [];
      void (async () => {
        try {
          const result = await smartPaste({
            html,
            text,
            documentBasename: core.state.documentId.split(/[\\/]/).pop() ?? "document",
            settings: DEFAULT_MARKDOWN_ASSET_SETTINGS,
            insertAt: 0,
            resolveAssetPath: async (payload) => {
              const error = validateMarkdownAsset(payload);
              if (error) throw error;
              const asset = await client.save({
                payloadBase64: assetPayloadBase64(payload.source),
                hintName: payload.hintName,
                mimeKind: payload.mimeKind,
                documentPath: core.state.documentId,
              });
              if (asset.rollbackToken) saved.push(asset.rollbackToken);
              return asset.relativePath;
            },
          });
          const pasted = markdownToPmDoc(result.edits[0]?.insert ?? "");
          const after = view.state.apply(
            view.state.tr.replaceSelection(pasted.slice(0, pasted.content.size)),
          ).doc;
          commitPmTransactionToCore(core, view.state.doc, after, {
            origin: "hybrid",
            label: "Paste",
            isolateHistory: true,
            expectedRevision: snapshot.revision,
            fallbackSource: pmDocToMarkdown(after),
          });
          await Promise.all(saved.map((token) => client.commit(token)));
        } catch {
          await Promise.all(saved.map((token) => client.rollback(token)));
        }
      })();
      return true;
    },
    [core],
  );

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
          ...(core
            ? []
            : [
                history(),
                keymap({
                  "Mod-z": undo,
                  "Mod-y": redo,
                  "Mod-Shift-z": redo,
                }),
              ]),
          keymap(baseKeymap),
        ],
      }),
    [core],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // Cold-mount instrumentation. Naming follows the cold-mount-cost plan
    // (docs/plans/2026-07-10-viewright-cold-mount-architecture.md): parse vs EditorView split.
    const mountStart = performance.now();
    performance.mark("md:parse:start");
    const viewState = core ? createStateFromCore(core) : createState(latestTextRef.current);
    performance.mark("md:editorView:start");
    const view = new EditorView(host, {
      state: viewState,
      nodeViews: {
        raw_block: (node, view, getPos) =>
          new RenderedRawBlockView(
            node,
            view,
            getPos as () => number | undefined,
            renderContextRef,
            core ?? null,
          ),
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
          compositionBaseDocRef.current = viewRef.current?.state.doc ?? null;
          return false;
        },
        compositionend: (nextView) => {
          composingRef.current = false;
          queueMicrotask(() => {
            if (viewRef.current !== nextView) return;
            const before = compositionBaseDocRef.current;
            compositionBaseDocRef.current = null;
            if (!core || !before) {
              emitChange(nextView.state.doc);
              return;
            }
            try {
              commitHybridProjection(before, nextView.state.doc, {
                origin: "hybrid",
                label: "Typing",
                coalesceKey: "hybrid:ime",
                expectedRevision: projectionRevisionRef.current,
                fallbackSource: pmDocToMarkdown(nextView.state.doc),
              });
            } catch {
              syncFromCore(nextView, core);
            }
          });
          return false;
        },
        paste: (nextView, event) => {
          const clipboardEvent = event as ClipboardEvent;
          const pastedText = clipboardEvent.clipboardData?.getData("text/plain") ?? "";
          if (pasteThroughCore(nextView, clipboardEvent)) return true;
          if (!pastedText || !shouldParseMarkdownPaste(pastedText)) return false;

          event.preventDefault();
          if (isBlankDoc(nextView.state.doc)) {
            replaceWholeDocumentWithMarkdown(nextView, pastedText);
            return true;
          }

          const pastedDoc = markdownToPmDoc(pastedText);
          nextView.dispatch(
            nextView.state.tr
              .replaceSelection(pastedDoc.slice(0, pastedDoc.content.size))
              .scrollIntoView(),
          );
          return true;
        },
      },
      dispatchTransaction(transaction) {
        const before = view.state.doc;
        const nextState = view.state.apply(transaction);
        view.updateState(nextState);
        if (transaction.selectionSet) {
          onCaretOffsetChangeRef.current?.(markdownOffsetForSelection(nextState));
        }
        if (transaction.docChanged && !composingRef.current && !view.composing) {
          if (!core) {
            emitChange(nextState.doc);
          } else {
            try {
              commitHybridProjection(before, nextState.doc, {
                origin: "hybrid",
                label: "Typing",
                coalesceKey: "hybrid:typing",
                expectedRevision: projectionRevisionRef.current,
                fallbackSource: pmDocToMarkdown(nextState.doc),
              });
            } catch {
              syncFromCore(view, core);
            }
          }
          queueMicrotask(refreshFind);
        }
      },
    });
    viewRef.current = view;
    const unsubscribeCore = core?.subscribe(MarkdownSurfaceId.ProseMirror, (summary) => {
      projectionRevisionRef.current = summary.revision;
      const commands = summary.historyGroup.commands;
      const origin = commands[commands.length - 1]?.origin;
      if (committingHybridProjectionRef.current && origin === "hybrid") return;
      if (viewRef.current === view) syncFromCore(view, core);
    });
    onEditorReadyRef.current?.(view);
    performance.mark("md:editorView:end");
    performance.measure("md:parse", "md:parse:start", "md:editorView:start");
    performance.measure("md:editorView", "md:editorView:start", "md:editorView:end");
    logPerf(
      "md:cold-mount",
      mountStart,
      `path=${documentPath ?? "<anon>"}; text=${latestTextRef.current.length}`,
    );
    // viewer:content:paint — true post-paint marker. rAF×2 ensures the browser has actually
    // committed the EditorView's first DOM to the screen, not just the React tree.
    const cancelContentPaint = scheduleAfterPaint(() => {
      logEvent("viewer:content:paint", `format=md; path=${documentPath ?? "<anon>"}`);
    });
    return () => {
      cancelContentPaint();
      unsubscribeCore?.();
      if (viewRef.current === view) viewRef.current = null;
      onEditorReadyRef.current?.(null);
      clearHighlights();
      view.destroy();
    };
  }, [createState, emitChange, refreshFind, documentPath, core, syncFromCore, pasteThroughCore, commitHybridProjection]);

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
    if (core) return;
    if (!view || pmDocToMarkdown(view.state.doc) === text) return;
    view.updateState(createState(text));
    refreshFind();
  }, [core, createState, refreshFind, text]);

  return (
    <div className="h-full min-h-0 min-w-0 bg-ink">
      <div ref={hostRef} className="min-h-full px-8 py-6" onMouseDown={focusFromShell} />
    </div>
  );
}

interface TextblockSelection {
  readonly kind: "textblock";
  readonly childPath: readonly number[];
  readonly offset: number;
}

interface TopLevelSelection {
  readonly kind: "top-level";
  readonly index: number;
  readonly relativeHead: number;
}

function captureTopLevelSelection(state: EditorState): TextblockSelection | TopLevelSelection {
  for (let depth = state.selection.$head.depth; depth > 0; depth--) {
    if (!state.selection.$head.node(depth).isTextblock) continue;
    return {
      kind: "textblock",
      childPath: Array.from({ length: depth }, (_, current) => state.selection.$head.index(current)),
      offset: state.selection.$head.parentOffset,
    };
  }
  const index = state.selection.$head.index(0);
  let blockStart = 0;
  for (let current = 0; current < index; current++) blockStart += state.doc.child(current).nodeSize;
  return { kind: "top-level", index, relativeHead: state.selection.head - blockStart };
}

function createStateFromCore(
  core: MarkdownDocumentCore,
  preservedSelection?: TextblockSelection | TopLevelSelection,
): EditorState {
  const doc = markdownToPmDoc(core.snapshot().logicalSource);
  let selection: Selection | undefined;
  if (preservedSelection?.kind === "textblock") {
    let node = doc;
    let contentStart = 0;
    for (const requestedIndex of preservedSelection.childPath) {
      if (!node.childCount) break;
      const index = Math.min(requestedIndex, node.childCount - 1);
      for (let current = 0; current < index; current++) contentStart += node.child(current).nodeSize;
      node = node.child(index);
      contentStart += 1;
    }
    selection = TextSelection.near(
      doc.resolve(contentStart + Math.min(preservedSelection.offset, node.content.size)),
      -1,
    );
  } else if (preservedSelection && doc.childCount > 0) {
    const index = Math.min(preservedSelection.index, doc.childCount - 1);
    let blockStart = 0;
    for (let current = 0; current < index; current++) blockStart += doc.child(current).nodeSize;
    const block = doc.child(index);
    const head =
      blockStart +
      Math.min(Math.max(preservedSelection.relativeHead, 1), Math.max(block.nodeSize - 1, 1));
    selection = TextSelection.near(doc.resolve(head), -1);
  }
  return EditorState.create({
    doc,
    selection,
    plugins: [
      keymap({
        "Mod-z": () => core.undo() !== null,
        "Mod-y": () => core.redo() !== null,
        "Mod-Shift-z": () => core.redo() !== null,
      }),
      keymap(baseKeymap),
    ],
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    const chunk = bytes.subarray(start, start + 0x8000);
    for (const byte of chunk) binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function assetPayloadBase64(source: Uint8Array | string): string {
  if (typeof source !== "string") return bytesToBase64(source);
  const comma = source.indexOf(",");
  return source.startsWith("data:") && comma >= 0 ? source.slice(comma + 1) : source;
}

function markdownOffsetForSelection(state: EditorState): number {
  const topLevelIndex = state.selection.$head.index(0);
  let offset = 0;
  for (let index = 0; index < topLevelIndex; index++) {
    const block = state.doc.child(index);
    offset += String(block.attrs.prefix ?? "").length + String(block.attrs.rawSource ?? "").length;
  }
  const block = state.doc.child(Math.min(topLevelIndex, state.doc.childCount - 1));
  if (!block) return offset;
  const sourceFrom = Number(block.attrs.sourceFrom ?? -1);
  const sourceTo = Number(block.attrs.sourceTo ?? -1);
  const mapped = sourceOffsetForRenderedLeaf(state, block, topLevelIndex, sourceFrom);
  if (mapped !== null) return mapped;
  return sourceTo >= 0 ? sourceTo : offset + String(block.attrs.prefix ?? "").length;
}

function sourceOffsetForRenderedLeaf(
  state: EditorState,
  block: ProseMirrorNode,
  topLevelIndex: number,
  sourceFrom: number,
): number | null {
  if (sourceFrom < 0) return null;
  const renderedLeaves: { text: string; start: number }[] = [];
  block.descendants((node, position) => {
    if (node.isText) renderedLeaves.push({ text: node.text ?? "", start: position });
  });
  const blockStart = Array.from({ length: topLevelIndex }, (_, index) => state.doc.child(index))
    .reduce((total, node) => total + node.nodeSize, 0);
  const relativeHead = state.selection.head - blockStart - 1;
  const ordinal = renderedLeaves.findIndex(
    (leaf) =>
      relativeHead >= leaf.start &&
      (relativeHead < leaf.start + leaf.text.length ||
        (leaf === renderedLeaves[renderedLeaves.length - 1] &&
          relativeHead === leaf.start + leaf.text.length)),
  );
  if (ordinal < 0) return null;
  const rawLeaves = positionedRawTextLeaves(String(block.attrs.rawSource ?? ""));
  const rendered = renderedLeaves[ordinal];
  const raw = rawLeaves[ordinal];
  if (!raw || normalizeSoftWraps(raw.text) !== rendered.text) return null;
  return sourceFrom + raw.from + Math.min(relativeHead - rendered.start, rendered.text.length);
}

function positionedRawTextLeaves(source: string): { text: string; from: number }[] {
  try {
    const leaves: { text: string; from: number }[] = [];
    const visit = (node: { value?: unknown; position?: { start?: { offset?: unknown } }; children?: unknown }) => {
      if (typeof node.value === "string" && typeof node.position?.start?.offset === "number") {
        leaves.push({ text: node.value, from: node.position.start.offset });
      }
      if (Array.isArray(node.children)) node.children.forEach(visit);
    };
    visit(parseToTree(source));
    return leaves;
  } catch {
    return [];
  }
}
