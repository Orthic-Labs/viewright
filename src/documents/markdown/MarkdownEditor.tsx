import type * as React from "react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { baseKeymap } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import type { Node as ProseMirrorNode } from "prosemirror-model";
import {
  AllSelection,
  EditorState,
  Selection,
  TextSelection,
  type Selection as SelectionType,
} from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import type { SearchOptions, SearchProvider, SearchResult } from "../types";
import type { TextMatch, TextNodeMapping } from "../searchUtils";
import {
  applyHighlights,
  clearHighlights,
  findLiteralMatches,
  mapOffsetToDOM,
} from "../searchUtils";
import { logEvent, logPerf } from "../../state/diagnostics";
import { scheduleAfterPaint } from "../../app/deferredMount";
import "./markdownLiveEditor.css";
import {
  markdownToPmDoc,
  normalizeSoftWraps,
  outlineHeadingsFor,
  pmDocToMarkdown,
  shouldParseMarkdownPaste,
} from "./markdownHybridMarkdown";
import { readRelativeAsset } from "../../state/tauriBridge";
import { bytesToBase64 } from "../base64";
import { collectSourceMapHeadings, type MappedMarkdownHeading } from "./markdownTools";
import {
  RenderedRawBlockView,
  type MarkdownSourceRange,
  type ProtectedRenderContext,
} from "./MarkdownProtectedBlock";
import type { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";
import { MarkdownSurfaceId } from "./core/MarkdownDocumentTypes";
import { commitPmTransactionToCore } from "./projection/pmProjectionSync";
import {
  blockStart,
  logicalSourceToPmPosition,
  pmSelectionToLogicalRange,
  positionedRawTextLeaves,
} from "./projection/pmSelectionBridge";
import { projectMarkdownToPm } from "./projection/MarkdownProjection";
import { markdownHybridSchema } from "./markdownHybridSchema";
import {
  getMarkdownTableContext,
  getMarkdownTableSourceRange,
  markdownTablePlugins,
} from "./tables/markdownTableCommands";
import type { MarkdownTableContext } from "./tables/markdownTableCommands";
import {
  decodeBase64Bytes,
  NativeMarkdownAssetClient,
  validateMarkdownAsset,
} from "./assets/markdownAsset";
import { DEFAULT_MARKDOWN_ASSET_SETTINGS } from "./assets/markdownAssetSettings";
import { smartPaste } from "./assets/smartPaste";
import { MarkdownImageNodeView } from "./inlineEditing/MarkdownImageNodeView";
import {
  insertLocalMarkdownImage,
  insertImageUrl as _insertImageUrl,
  kindForMime,
  mimeFromFileName,
  altPrefillFromFileName,
  isImageMime,
  type MarkdownLogicalBookmark,
} from "./assets/markdownImage";
import { MarkdownImageDialog } from "./commands/MarkdownImageDialog";
import { MarkdownTableEditor } from "./blockEditing/table/MarkdownTableEditor";
import { registerMarkdownDropTarget, type NativeDropPayload } from "../../app/dropCoordination";
import { useOptionalBlockDrafts } from "../../app/BlockDraftContext";
import {
  replaceWholeDocumentWithMarkdown,
  searchMappingsFor,
  selectBlockFromLeftEdge,
} from "./markdownHybridDom";
import {
  acquireMarkdownResource,
  createMarkdownWork,
  getMarkdownColdTabState,
  rememberMarkdownColdTabState,
} from "./markdownResourceLifecycle";

interface Props {
  text: string;
  onChange: (text: string) => void;
  onSave?: () => void;
  /** Reconcile parent document path after image insertion performs Save As. */
  onSaveAsSuccess?: (newPath: string) => Promise<void> | void;
  onEditorReady?: (view: EditorView | null) => void;
  registerSearchProvider?: (provider: SearchProvider | null) => void;
  documentPath?: string;
  onOpenPath?: (path: string) => void;
  onSourceJump?: (range: MarkdownSourceRange) => void;
  onCaretOffsetChange?: (offset: number) => void;
  onSelectionRangeChange?: (selection: { anchor: number; head: number }) => void;
  /** Fires whenever the caret's table context changes (including null on leaving a table), so an
   *  owning toolbar outside this component's own render tree can show contextual table controls. */
  onTableContextChange?: (context: MarkdownTableContext | null) => void;
  onToolbarStateChange?: (state: MarkdownToolbarState) => void;
  onTableEditRequest?: (range: MarkdownSourceRange) => void;
  tableEditRange?: MarkdownSourceRange | null;
  onTableEditClose?: () => void;
  requestImageDialog?: number;
  core?: MarkdownDocumentCore | null;
  /** Source-map headings already collected by the owning split pane. Supplying them keeps the scan
   *  to ONE pass per revision — both surfaces need the same list, and it is recomputed per keystroke. */
  mappedHeadings?: readonly MappedMarkdownHeading[];
}

export interface MarkdownToolbarState {
  readonly headingLevel: 1 | 2 | 3 | null;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly strike: boolean;
  readonly code: boolean;
}

const EMPTY_SEARCH: SearchResult = { count: 0, activeIndex: -1 };
const FIND_REPLACE_META = "viewright:markdown-find-replace";

function editablePmRangeForMatch(
  view: EditorView,
  mappings: TextNodeMapping[],
  match: TextMatch,
): { from: number; to: number } | null {
  try {
    const start = mapOffsetToDOM(mappings, match.start);
    const end = mapOffsetToDOM(mappings, match.end);
    const from = view.posAtDOM(start.node, start.offset, -1);
    const to = view.posAtDOM(end.node, end.offset, 1);
    if (from >= to) return null;
    const $from = view.state.doc.resolve(from);
    const $to = view.state.doc.resolve(to);
    if (!$from.sameParent($to) || !$from.parent.isTextblock) return null;
    return { from, to };
  } catch {
    return null;
  }
}

function isBlankDoc(doc: ProseMirrorNode) {
  return (
    doc.childCount === 1 && doc.firstChild?.type.name === "paragraph" && doc.textContent === ""
  );
}

function tableSourceRangeAtDom(view: EditorView, target: HTMLElement): MarkdownSourceRange | null {
  const frame = target.closest<HTMLElement>("[data-vr-markdown-table='true']");
  if (!frame) return null;
  let range: MarkdownSourceRange | null = null;
  view.state.doc.descendants((node, pos) => {
    if (node.type.spec.tableRole !== "table") return true;
    const dom = view.nodeDOM(pos);
    const currentFrame =
      dom instanceof HTMLElement
        ? (dom.closest<HTMLElement>("[data-vr-markdown-table='true']") ?? dom)
        : null;
    if (currentFrame !== frame) return true;
    try {
      const from = Number(node.attrs.sourceFrom ?? -1);
      const to = Number(node.attrs.sourceTo ?? -1);
      range =
        Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to >= from
          ? { from, to }
          : null;
    } catch {
      range = null;
    }
    return false;
  });
  return range;
}

function captureLogicalBookmark(
  core: MarkdownDocumentCore,
  view: EditorView,
  position?: { x: number; y: number },
): { bookmark: MarkdownLogicalBookmark; release: () => void } {
  const snapshot = core.snapshot();
  let selection: SelectionType = view.state.selection;
  if (position) {
    const point = view.posAtCoords({ left: position.x, top: position.y });
    if (point) {
      try {
        selection = Selection.near(view.state.doc.resolve(point.pos), 1);
      } catch {
        // Keep current selection when native coordinates resolve outside valid PM content.
      }
    }
  }
  const mapped = pmSelectionToLogicalRange(view.state.doc, selection, snapshot);
  const summaries: MarkdownLogicalBookmark["summaries"] = [];
  const unsubscribe = core.subscribe(0, (summary) => {
    if (summary.revision > snapshot.revision) summaries.push(summary);
  });
  return {
    bookmark: {
      from: Math.min(mapped.anchor, mapped.head),
      to: Math.max(mapped.anchor, mapped.head),
      revision: snapshot.revision,
      summaries,
    },
    release: unsubscribe,
  };
}

const _keepImageFns = [insertLocalMarkdownImage, _insertImageUrl] as const;
void _keepImageFns;
export function MarkdownEditor({
  text,
  onChange,
  onSaveAsSuccess,
  onEditorReady,
  registerSearchProvider,
  documentPath,
  onOpenPath,
  onSourceJump,
  onCaretOffsetChange,
  onSelectionRangeChange,
  onTableContextChange,
  onToolbarStateChange,
  onTableEditRequest,
  tableEditRange,
  onTableEditClose,
  requestImageDialog,
  core,
  mappedHeadings,
}: Props) {
  // Core-backed Markdown is always mounted under App's canonical provider.
  const blockDrafts = useOptionalBlockDrafts();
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
  const onSelectionRangeChangeRef = useRef(onSelectionRangeChange);
  const onTableContextChangeRef = useRef(onTableContextChange);
  const onToolbarStateChangeRef = useRef(onToolbarStateChange);
  const onTableEditCloseRef = useRef(onTableEditClose);
  const onTableEditRequestRef = useRef(onTableEditRequest);
  // Last table context reported upward. Used to dedupe equivalent contexts so ordinary
  // transactions (typing, caret moves inside an unchanged table) do not emit fresh objects
  // that would rerender the whole Markdown tree. `undefined` marks "nothing emitted yet".
  const lastTableContextRef = useRef<MarkdownTableContext | null | undefined>(undefined);
  const onEditorReadyRef = useRef(onEditorReady);
  const onSaveAsSuccessRef = useRef(onSaveAsSuccess);
  const renderContextRef = useRef<ProtectedRenderContext>({
    documentPath,
    onOpenPath,
    onSourceJump,
    sourceHeadings,
    registry: blockDrafts ?? undefined,
  });
  const searchStateRef = useRef<{ query: string; options: SearchOptions; activeIndex: number }>({
    query: "",
    options: { matchCase: false, wholeWord: false },
    activeIndex: -1,
  });
  const [imageDialogOpen, setImageDialogOpen] = useState(false);
  const imageSelectionRef = useRef<{ from: number; to: number } | undefined>(undefined);
  const seenImageDialogRequestRef = useRef(requestImageDialog ?? 0);

  useEffect(() => {
    onChangeRef.current = onChange;
    onCaretOffsetChangeRef.current = onCaretOffsetChange;
    onSelectionRangeChangeRef.current = onSelectionRangeChange;
    onTableContextChangeRef.current = onTableContextChange;
    onToolbarStateChangeRef.current = onToolbarStateChange;
    onTableEditCloseRef.current = onTableEditClose;
    onTableEditRequestRef.current = onTableEditRequest;
    onEditorReadyRef.current = onEditorReady;
    onSaveAsSuccessRef.current = onSaveAsSuccess;
    renderContextRef.current = {
      documentPath,
      onOpenPath,
      onSourceJump,
      sourceHeadings,
      registry: blockDrafts ?? undefined,
    };
  }, [
    onCaretOffsetChange,
    onSelectionRangeChange,
    onTableContextChange,
    onToolbarStateChange,
    onTableEditClose,
    onTableEditRequest,
    onChange,
    onEditorReady,
    onSaveAsSuccess,
    documentPath,
    onOpenPath,
    onSourceJump,
    sourceHeadings,
    blockDrafts,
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

  const replaceFindMatch = useCallback(
    (replacement: string): SearchResult => {
      const view = viewRef.current;
      const state = searchStateRef.current;
      if (!view || !state.query || state.activeIndex < 0) return EMPTY_SEARCH;
      const { text: flatText, mappings } = searchMappingsFor(view.dom);
      const matches = findLiteralMatches(flatText, state.query, state.options);
      const match = matches[state.activeIndex];
      const range = match ? editablePmRangeForMatch(view, mappings, match) : null;
      if (!range) return runFind(state.query, state.options, state.activeIndex + 1);
      view.dispatch(
        view.state.tr
          .insertText(replacement, range.from, range.to)
          .setMeta(FIND_REPLACE_META, { label: "Replace" }),
      );
      return runFind(state.query, state.options, state.activeIndex);
    },
    [runFind],
  );

  const replaceAllFindMatches = useCallback(
    (replacement: string): SearchResult => {
      const view = viewRef.current;
      const state = searchStateRef.current;
      if (!view || !state.query) return EMPTY_SEARCH;
      const { text: flatText, mappings } = searchMappingsFor(view.dom);
      const ranges = findLiteralMatches(flatText, state.query, state.options)
        .map((match) => editablePmRangeForMatch(view, mappings, match))
        .filter((range): range is { from: number; to: number } => range !== null)
        .sort((left, right) => right.from - left.from);
      if (!ranges.length) return runFind(state.query, state.options, 0);
      let transaction = view.state.tr;
      for (const range of ranges)
        transaction = transaction.insertText(replacement, range.from, range.to);
      view.dispatch(transaction.setMeta(FIND_REPLACE_META, { label: "Replace" }));
      return runFind(state.query, state.options, 0);
    },
    [runFind],
  );

  const refreshFind = useCallback(() => {
    const state = searchStateRef.current;
    if (state.query) runFind(state.query, state.options, state.activeIndex);
  }, [runFind]);

  // Reports the current table context upward, but only when it is semantically different from
  // the last reported value. This keeps equivalent contexts (same rows/columns/applicability,
  // or repeated `null`) from being re-emitted on every transaction.
  const emitTableContext = useCallback((view: EditorView | null) => {
    const next = getTableContext(view);
    if (sameTableContext(lastTableContextRef.current, next)) return;
    lastTableContextRef.current = next;
    onTableContextChangeRef.current?.(next);
  }, []);

  const emitToolbarState = useCallback((view: EditorView | null) => {
    if (!view) return;
    const { state } = view;
    const parent = state.selection.$from.parent;
    const level = parent.type.name === "heading" ? Number(parent.attrs.level) : 0;
    const headingLevel = level === 1 || level === 2 || level === 3 ? (level as 1 | 2 | 3) : null;
    const marks = state.selection.empty
      ? (state.storedMarks ?? state.selection.$from.marks())
      : null;
    const has = (name: string) =>
      marks
        ? marks.some((mark) => mark.type.name === name)
        : state.doc.rangeHasMark(
            state.selection.from,
            state.selection.to,
            state.schema.marks[name],
          );
    onToolbarStateChangeRef.current?.({
      headingLevel,
      bold: has("strong"),
      italic: has("em"),
      strike: has("delete"),
      code: has("code"),
    });
  }, []);

  const syncFromCore = useCallback(
    (
      view: EditorView,
      documentCore: MarkdownDocumentCore,
      selectionHint?: { anchor: number; head: number } | null,
    ) => {
      projectionRevisionRef.current = documentCore.state.revision;
      const preservedSelection = captureTopLevelSelection(view.state);
      const freshDoc = projectMarkdownToPm(documentCore, markdownHybridSchema);
      const mergedDoc = mergeDocsPreservingIdentities(view.state.doc, freshDoc);
      view.updateState(
        createStateFromMergedDoc(mergedDoc, documentCore, preservedSelection, selectionHint),
      );
      emitTableContext(view);
      emitToolbarState(view);
      queueMicrotask(refreshFind);
    },
    [refreshFind, emitTableContext, emitToolbarState],
  );

  const commitHybridProjection = useCallback(
    (
      before: ProseMirrorNode,
      after: ProseMirrorNode,
      options: Parameters<typeof commitPmTransactionToCore>[3],
    ) => {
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
      const logicalSelection = pmSelectionToLogicalRange(
        view.state.doc,
        view.state.selection,
        snapshot,
      );
      const client = new NativeMarkdownAssetClient();
      const saved: string[] = [];
      void (async () => {
        try {
          const result = await smartPaste({
            html,
            text,
            documentBasename: core.state.documentId.split(/[\\/]/).pop() ?? "document",
            settings: DEFAULT_MARKDOWN_ASSET_SETTINGS,
            insertAt: logicalSelection.head,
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
            fallbackSource: () => pmDocToMarkdown(after),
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

  // --- Image: Paste / Drop / Toolbar pipeline (M3) ---
  const insertImagesFromFiles = useCallback(
    async (
      files: File[],
      view: EditorView,
      bookmarkAndRelease?: { bookmark: MarkdownLogicalBookmark; release: () => void },
    ) => {
      if (!core || !files.length) return;
      const images = files.filter((f) => isImageMime(f.type) || !!mimeFromFileName(f.name));
      if (!images.length) return;
      const captured = bookmarkAndRelease ?? captureLogicalBookmark(core, view);
      let currentDocumentPath = documentPath;
      const client = new NativeMarkdownAssetClient();
      try {
        for (const file of images) {
          const kind = kindForMime(file.type) ?? mimeFromFileName(file.name);
          if (!kind) continue;
          const bytes = new Uint8Array(await file.arrayBuffer());
          const result = await insertLocalMarkdownImage({
            core,
            documentPath: currentDocumentPath,
            bookmark: captured.bookmark,
            file: { bytes, name: file.name, mime: kind },
            hintName: file.name,
            mimeKind: kind,
            alt: altPrefillFromFileName(file.name),
            assetClient: client,
            getDocumentText: () => core.snapshot().logicalSource,
            onSaveAsSuccess: (newPath) => {
              currentDocumentPath = newPath;
              onSaveAsSuccessRef.current?.(newPath);
            },
          });
          if (!result.ok) throw new Error(result.error ?? "Image insertion failed");
        }
      } catch (e) {
        console.error("[MarkdownEditor] image drop/paste failed:", e);
      } finally {
        captured.release();
      }
    },
    [core, documentPath],
  );

  const handleImagePaste = useCallback(
    (view: EditorView, event: ClipboardEvent): boolean => {
      if (!core) return false;
      const dt = event.clipboardData;
      if (!dt) return false;
      // 1) Check DataTransfer items for image/* kind=file
      const items = dt.items;
      if (items) {
        const imageFiles: File[] = [];
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (!it) continue;
          if (it.kind === "file" && it.type.startsWith("image/")) {
            const f = it.getAsFile();
            if (f) imageFiles.push(f);
          }
        }
        if (imageFiles.length) {
          event.preventDefault();
          void insertImagesFromFiles(imageFiles, view);
          return true;
        }
      }
      // 2) Check DataTransfer files (copied-file may appear here on some platforms)
      const files = dt.files;
      if (files && files.length) {
        const imgs = Array.from(files).filter(
          (f) => isImageMime(f.type) || !!mimeFromFileName(f.name),
        );
        if (imgs.length) {
          event.preventDefault();
          void insertImagesFromFiles(imgs, view);
          return true;
        }
      }
      // 3) Raw bitmap fallback via Tauri clipboard (async) – only if no html/text paste would otherwise handle
      // If html is empty, try async Tauri readClipboardContent
      const html = dt.getData("text/html");
      const plain = dt.getData("text/plain");
      if (!html && !plain) {
        // Tauri returns broker-granted paths for copied files/bitmaps. Suppress native open-file
        // handling when clipboard carries no text, then insert decoded bytes through normal asset flow.
        event.preventDefault();
        void (async () => {
          try {
            const { readClipboardContent } = await import("../../state/tauriBridge");
            const clip = await readClipboardContent();
            const paths =
              clip.kind === "image" && clip.path
                ? [clip.path]
                : clip.kind === "files"
                  ? clip.paths
                  : [];
            if (!paths.length) return;
            const { readRelativeAsset } = await import("../../state/tauriBridge");
            const files: File[] = [];
            for (const path of paths) {
              const name = path.split(/[\\/]/).pop() || "clipboard-image";
              const asset = await readRelativeAsset(path, name);
              if (!asset) continue;
              const kind = kindForMime(asset.mime) ?? mimeFromFileName(name);
              const bytes = decodeBase64Bytes(asset.base64);
              if (!kind || !bytes) continue;
              const fileBytes = new Uint8Array(new ArrayBuffer(bytes.byteLength));
              fileBytes.set(bytes);
              files.push(new File([fileBytes.buffer], name, { type: asset.mime }));
            }
            if (files.length) {
              await insertImagesFromFiles(files, view);
            }
          } catch {
            // ignore
          }
        })();
      }
      return false;
    },
    [core, insertImagesFromFiles],
  );

  const handleImageDrop = useCallback(
    (view: EditorView, event: DragEvent): boolean => {
      const dt = (event as unknown as { dataTransfer?: DataTransfer }).dataTransfer;
      if (!dt) return false;
      const files = Array.from(dt.files ?? []);
      const images = files.filter((f) => isImageMime(f.type) || !!mimeFromFileName(f.name));
      if (!images.length) return false;
      if (!core) return false;
      // Non-image drops retain existing app behavior (open-file).
      event.preventDefault();
      event.stopPropagation();
      const coords = { left: (event as MouseEvent).clientX, top: (event as MouseEvent).clientY };
      const pos = view.posAtCoords(coords);
      const captured = captureLogicalBookmark(core, view, {
        x: (event as MouseEvent).clientX,
        y: (event as MouseEvent).clientY,
      });
      if (pos && pos.pos !== undefined) {
        const tr = view.state.tr.setSelection(TextSelection.create(view.state.doc, pos.pos));
        view.dispatch(tr);
      }
      void insertImagesFromFiles(images, view, captured);
      return true;
    },
    [core, insertImagesFromFiles],
  );

  const consumeNativeImageDrop = useCallback(
    async (
      payload: NativeDropPayload,
      context: { isCancelled: () => boolean },
    ): Promise<readonly string[]> => {
      if (!core) return [];
      const view = viewRef.current;
      if (!view) return [];
      const captured = captureLogicalBookmark(core, view, payload.position);
      let currentDocumentPath = documentPath;
      const consumed: string[] = [];
      try {
        for (const path of payload.paths) {
          if (context.isCancelled()) break;
          const name = path.split(/[\\/]/).pop() || "dropped-image";
          const asset = await readRelativeAsset(path, name);
          if (context.isCancelled() || !asset) break;
          const bytes = decodeBase64Bytes(asset.base64);
          const mimeKind = kindForMime(asset.mime) ?? mimeFromFileName(name);
          if (context.isCancelled() || !bytes || !mimeKind) break;
          const result = await insertLocalMarkdownImage({
            core,
            documentPath: currentDocumentPath,
            bookmark: captured.bookmark,
            file: { bytes, name, mime: mimeKind },
            hintName: name,
            mimeKind,
            alt: altPrefillFromFileName(name),
            getDocumentText: () => core.snapshot().logicalSource,
            isCancelled: context.isCancelled,
            onSaveAsSuccess: async (newPath) => {
              currentDocumentPath = newPath;
              await onSaveAsSuccessRef.current?.(newPath);
            },
          });
          if (context.isCancelled() || !result.ok) break;
          consumed.push(path);
        }
      } finally {
        captured.release();
      }
      return consumed;
    },
    [core, documentPath],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !core) return;
    return registerMarkdownDropTarget(host, consumeNativeImageDrop);
  }, [core, consumeNativeImageDrop]);

  const focusFromShell = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const view = viewRef.current;
    const target = event.target as HTMLElement | null;
    if (!view || target?.closest(".ProseMirror")) return;
    if (selectBlockFromLeftEdge(view.dom, event.nativeEvent, event.currentTarget)) return;
    event.preventDefault();
    view.focus();
  }, []);

  const openImageDialog = useCallback(() => {
    const view = viewRef.current;
    if (core && view) {
      const selection = pmSelectionToLogicalRange(
        view.state.doc,
        view.state.selection,
        core.snapshot(),
      );
      imageSelectionRef.current = {
        from: Math.min(selection.anchor, selection.head),
        to: Math.max(selection.anchor, selection.head),
      };
    }
    setImageDialogOpen(true);
  }, [core]);

  useEffect(() => {
    if (
      requestImageDialog === undefined ||
      requestImageDialog === seenImageDialogRequestRef.current
    )
      return;
    seenImageDialogRequestRef.current = requestImageDialog;
    openImageDialog();
  }, [openImageDialog, requestImageDialog]);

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
                  "Mod-a": selectAllMarkdown,
                  "Mod-z": undo,
                  "Mod-y": redo,
                  "Mod-Shift-z": redo,
                }),
              ]),
          keymap(baseKeymap),
          ...markdownTablePlugins(),
        ],
      }),
    [core],
  );

  // Build EditorView before browser paint so a newly activated Markdown tab never exposes an empty host.
  // biome-ignore lint/correctness/useExhaustiveDependencies: hostRef and insertImagesFromFiles are stable refs, core is sufficient
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const resourceKey = documentPath ?? core?.state.documentId;
    const priorState = getMarkdownColdTabState(resourceKey);
    let restoreWork: ReturnType<typeof createMarkdownWork> | null = null;
    const releaseView = acquireMarkdownResource("prosemirror", resourceKey);
    // Cold-mount instrumentation. Naming follows the cold-mount-cost plan
    // (docs/plans/2026-07-10-viewright-cold-mount-architecture.md): parse vs EditorView split.
    const mountStart = performance.now();
    performance.mark("md:parse:start");
    const viewState = core
      ? createStateFromCore(core, undefined, priorState?.selection)
      : createState(latestTextRef.current);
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
        image: (node, view, getPos) =>
          new MarkdownImageNodeView(node, view, getPos as () => number | undefined, {
            core: core ?? null,
            documentPath,
          }),
      },
      attributes: {
        role: "textbox",
        "aria-label": "Markdown Hybrid editor",
        "aria-multiline": "true",
        class: "vr-pm-markdown-doc vr-markdown-document-geometry",
      },
      handleDOMEvents: {
        mousedown: (nextView, event) => selectBlockFromLeftEdge(nextView.dom, event as MouseEvent),
        dblclick: (nextView, event) => {
          const target = event.target as HTMLElement | null;
          if (!target?.closest("[data-vr-markdown-table='true']")) return false;
          // A table cell is still part of the table editing surface. Only controls that own
          // their own gesture (inputs, buttons, etc.) should keep the editor from opening.
          if (target.closest("input,textarea,button,select,a")) return false;
          const range =
            tableSourceRangeAtDom(nextView, target) ?? getMarkdownTableSourceRange(nextView.state);
          if (!range) return false;
          onTableEditRequestRef.current?.(range);
          return true;
        },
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
                fallbackSource: () => pmDocToMarkdown(nextView.state.doc),
              });
            } catch {
              syncFromCore(nextView, core);
            }
          });
          return false;
        },
        dragover: (_nextView, event) => {
          const dt = (event as DragEvent).dataTransfer;
          if (!dt) return false;
          const hasImage =
            Array.from(dt.types ?? []).some((t) => t === "Files") &&
            Array.from(dt.files ?? []).some(
              (f) => isImageMime(f.type) || !!mimeFromFileName(f.name),
            );
          if (hasImage || Array.from(dt.types ?? []).includes("Files")) {
            // Allow drop; set effect
            if (dt) dt.dropEffect = "copy";
            event.preventDefault();
            return true;
          }
          return false;
        },
        drop: (nextView, event) => {
          if (handleImageDrop(nextView, event as unknown as DragEvent)) return true;
          return false;
        },
        paste: (nextView, event) => {
          const clipboardEvent = event as ClipboardEvent;
          if (handleImagePaste(nextView, clipboardEvent)) return true;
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
        emitTableContext(view);
        emitToolbarState(view);
        if (transaction.selectionSet) {
          if (core) {
            const mapped = pmSelectionToLogicalRange(nextState.doc, nextState.selection);
            core.postSelectionHint({
              surface: "prosemirror",
              nodeId: mapped.nodeId as import("./core/MarkdownNodeIdFactory").MarkdownNodeId | null,
              anchor: mapped.anchor,
              head: mapped.head,
              assoc: mapped.assoc,
            });
            onCaretOffsetChangeRef.current?.(mapped.head);
            onSelectionRangeChangeRef.current?.({ anchor: mapped.anchor, head: mapped.head });
          } else {
            onCaretOffsetChangeRef.current?.(markdownOffsetForSelection(nextState));
          }
        }
        if (transaction.docChanged && !composingRef.current && !view.composing) {
          if (!core) {
            emitChange(nextState.doc);
          } else {
            try {
              const findReplace = transaction.getMeta(FIND_REPLACE_META) as
                | { label: "Replace" }
                | undefined;
              commitHybridProjection(before, nextState.doc, {
                origin: "hybrid",
                label: findReplace?.label ?? "Typing",
                coalesceKey: findReplace ? undefined : "hybrid:typing",
                isolateHistory: !!findReplace,
                expectedRevision: projectionRevisionRef.current,
                fallbackSource: () => pmDocToMarkdown(nextState.doc),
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
    setEditorMountVersion((version) => version + 1);
    const scrollHost = host.closest<HTMLElement>("[data-document-scroll]");
    if (scrollHost && priorState) {
      restoreWork = createMarkdownWork();
      requestAnimationFrame(() => {
        if (!restoreWork?.isCancelled()) {
          scrollHost.scrollTop = priorState.scrollTop;
          scrollHost.scrollLeft = priorState.scrollLeft;
          restoreWork?.complete();
        }
      });
    }
    emitTableContext(view);
    emitToolbarState(view);
    const unsubscribeCore = core?.subscribe(MarkdownSurfaceId.ProseMirror, (summary) => {
      projectionRevisionRef.current = summary.revision;
      const commands = summary.historyGroup.commands;
      const origin = commands[commands.length - 1]?.origin;
      if (committingHybridProjectionRef.current && origin === "hybrid") return;
      if (viewRef.current === view) syncFromCore(view, core, summary.selectionHint);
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
      let snapshot: ReturnType<MarkdownDocumentCore["snapshot"]> | undefined;
      try {
        snapshot = core?.snapshot();
      } catch {
        // Parent teardown can dispose the core before this mounted surface cleans up.
      }
      const selection =
        core && snapshot && viewRef.current === view
          ? pmSelectionToLogicalRange(view.state.doc, view.state.selection, snapshot)
          : null;
      rememberMarkdownColdTabState(resourceKey, {
        scrollTop: scrollHost?.scrollTop ?? 0,
        scrollLeft: scrollHost?.scrollLeft ?? 0,
        selection: selection ? { anchor: selection.anchor, head: selection.head } : undefined,
        renderedRevision: snapshot?.revision,
      });
      restoreWork?.cancel();
      releaseView();
      cancelContentPaint();
      unsubscribeCore?.();
      if (viewRef.current === view) viewRef.current = null;
      emitTableContext(null);
      onToolbarStateChangeRef.current?.({
        headingLevel: null,
        bold: false,
        italic: false,
        strike: false,
        code: false,
      });
      onEditorReadyRef.current?.(null);
      clearHighlights();
      view.destroy();
    };
  }, [
    createState,
    emitChange,
    emitTableContext,
    emitToolbarState,
    refreshFind,
    documentPath,
    core,
    syncFromCore,
    pasteThroughCore,
    commitHybridProjection,
    handleImageDrop,
    handleImagePaste,
    insertImagesFromFiles,
  ]);

  useEffect(() => {
    if (!registerSearchProvider) return;
    const provider: SearchProvider = {
      kind: "markdown-preview",
      canReplace: true,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: runFind,
      next: () => stepFind(1),
      prev: () => stepFind(-1),
      replace: replaceFindMatch,
      replaceAll: replaceAllFindMatches,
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
  }, [registerSearchProvider, replaceAllFindMatches, replaceFindMatch, runFind, stepFind]);

  useEffect(() => {
    const view = viewRef.current;
    if (core) return;
    if (!view || pmDocToMarkdown(view.state.doc) === text) return;
    view.updateState(createState(text));
    refreshFind();
  }, [core, createState, refreshFind, text]);

  const [tableEditorGeometry, setTableEditorGeometry] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
    maxHeight: number;
  } | null>(null);
  const [editorMountVersion, setEditorMountVersion] = useState(0);
  // editorMountVersion intentionally retriggers geometry after EditorView's
  // layout mount (including React StrictMode effect replay).
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount version is an explicit layout retry trigger
  useLayoutEffect(() => {
    const view = viewRef.current;
    const host = hostRef.current;
    const restoreOccludedTables = () => {
      view?.dom.classList.remove("vr-markdown-table-edit-open");
      host?.querySelectorAll<HTMLElement>(".vr-markdown-table-occluded").forEach((staleTable) => {
        staleTable.classList.remove("vr-markdown-table-occluded");
        staleTable.removeAttribute("aria-hidden");
        staleTable.style.removeProperty("visibility");
        staleTable.style.removeProperty("pointer-events");
      });
    };
    if (!view || !host || !tableEditRange) {
      restoreOccludedTables();
      setTableEditorGeometry(null);
      return;
    }
    // A table edit request can be replaced while React is replaying layout
    // effects. Clear any prior target before applying occlusion to current one.
    restoreOccludedTables();
    const findCurrentTable = () => {
      let currentTable: HTMLElement | null = null;
      view.state.doc.descendants((node, pos) => {
        if (
          node.type.spec.tableRole === "table" &&
          Number(node.attrs.sourceFrom) === tableEditRange.from &&
          Number(node.attrs.sourceTo) === tableEditRange.to
        ) {
          const dom = view.nodeDOM(pos);
          if (dom instanceof HTMLElement)
            currentTable = dom.closest<HTMLElement>("[data-vr-markdown-table='true']") ?? dom;
          return false;
        }
        return true;
      });
      return currentTable as HTMLElement | null;
    };
    const root = host.parentElement;
    const table = findCurrentTable();
    if (!table || !root) {
      setTableEditorGeometry(null);
      return;
    }
    table.classList.add("vr-markdown-table-occluded");
    view.dom.classList.add("vr-markdown-table-edit-open");
    table.setAttribute("aria-hidden", "true");
    // Keep the source table out of hit testing even when native WebKit has not
    // applied the stylesheet class yet during its first layout pass. Preserve
    // any author-provided inline values for cleanup.
    table.style.visibility = "hidden";
    table.style.pointerEvents = "none";
    const scrollHost = host.closest<HTMLElement>("[data-document-scroll]");
    if (scrollHost) {
      const tableRect = table.getBoundingClientRect();
      const scrollRect = scrollHost.getBoundingClientRect();
      const inset = 16;
      const safeTop = scrollRect.top + inset;
      const safeBottom = scrollRect.bottom - inset;
      const estimatedEditorHeight = Math.max(tableRect.height, table.scrollHeight, 192) + 72;
      if (tableRect.top < safeTop || tableRect.top + estimatedEditorHeight > safeBottom) {
        const desiredScrollTop = scrollHost.scrollTop + tableRect.top - safeTop;
        const maxScrollTop = Math.max(0, scrollHost.scrollHeight - scrollHost.clientHeight);
        scrollHost.scrollTop =
          maxScrollTop > 0
            ? Math.max(0, Math.min(desiredScrollTop, maxScrollTop))
            : Math.max(0, desiredScrollTop);
      }
    }
    let measureFrame = 0;
    const measure = () => {
      // ProseMirror can replace a selected table frame. Reacquire it so geometry
      // never falls back to a detached node's zero-sized viewport rectangle.
      const currentTable = findCurrentTable() ?? table;
      currentTable.classList.add("vr-markdown-table-occluded");
      currentTable.setAttribute("aria-hidden", "true");
      currentTable.style.visibility = "hidden";
      currentTable.style.pointerEvents = "none";
      const tableRect = currentTable.getBoundingClientRect();
      const renderedTable = currentTable.querySelector<HTMLElement>(".vr-pm-table");
      const renderedRect = renderedTable?.getBoundingClientRect();
      const rootRect = root.getBoundingClientRect();
      const scrollRect = scrollHost?.getBoundingClientRect();
      const rootWidth = Math.max(
        rootRect.width,
        root.clientWidth,
        host.clientWidth,
        scrollRect?.width ?? 0,
        scrollHost?.clientWidth ?? 0,
      );
      const inset = 16;
      const maxWidth = Math.max(240, rootWidth - inset * 2);
      // The scroll frame's client rect is only its clipped viewport. Include
      // its child table's overflow footprint so the editing surface covers
      // every rendered cell before containment clamps it to the document root.
      const renderedWidth = renderedRect
        ? Math.max(tableRect.right, renderedRect.right) -
          Math.min(tableRect.left, renderedRect.left)
        : tableRect.width;
      const renderedHeight = renderedRect
        ? Math.max(tableRect.bottom, renderedRect.bottom) -
          Math.min(tableRect.top, renderedRect.top)
        : tableRect.height;
      const width = Math.min(Math.max(renderedWidth, currentTable.scrollWidth, maxWidth), maxWidth);
      const left = Math.max(
        inset,
        Math.min(tableRect.left - rootRect.left, rootWidth - width - inset),
      );
      const availableHeight = Math.max(
        192,
        (scrollHost?.clientHeight || scrollRect?.height || window.innerHeight) - inset * 2,
      );
      setTableEditorGeometry({
        // Root-relative coordinates keep editor attached to its Markdown block;
        // it scrolls with document after one-time reveal above.
        top: tableRect.top - rootRect.top,
        left,
        width,
        height: Math.min(Math.max(renderedHeight, currentTable.scrollHeight, 192), availableHeight),
        maxHeight: availableHeight,
      });
    };
    measure();
    const ro =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            measure();
            if (typeof requestAnimationFrame === "function") {
              cancelAnimationFrame(measureFrame);
              measureFrame = requestAnimationFrame(measure);
            }
          });
    ro?.observe(table);
    ro?.observe(root);
    scrollHost?.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    if (typeof requestAnimationFrame === "function") {
      measureFrame = requestAnimationFrame(measure);
    }
    return () => {
      cancelAnimationFrame(measureFrame);
      ro?.disconnect();
      scrollHost?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      // Keep occlusion in place while this edit request remains open. The
      // next layout pass restores it through `restoreOccludedTables`; this
      // avoids exposing the source table during StrictMode/WebKit effect
      // replay while the grid overlay is still mounted.
    };
  }, [editorMountVersion, tableEditRange]);

  return (
    <div className="relative h-full min-h-0 min-w-0 bg-ink">
      <div ref={hostRef} className="min-h-full px-8 py-6" onMouseDown={focusFromShell} />
      {tableEditRange && tableEditorGeometry && core && (
        <div
          className="vr-markdown-table-block-editor absolute z-10 max-w-[calc(100%-2rem)] overflow-auto rounded-xl p-4 shadow-xl"
          data-testid="markdown-table-block-editor"
          style={{
            top: tableEditorGeometry.top,
            left: tableEditorGeometry.left,
            width: tableEditorGeometry.width,
            minHeight: tableEditorGeometry.height,
            maxHeight: tableEditorGeometry.maxHeight,
          }}
        >
          <MarkdownTableEditor
            core={core}
            range={tableEditRange}
            onClose={() => onTableEditCloseRef.current?.()}
          />
        </div>
      )}
      {imageDialogOpen && core && (
        <MarkdownImageDialog
          core={core}
          view={viewRef.current}
          documentPath={documentPath}
          initialSelection={imageSelectionRef.current}
          onClose={() => setImageDialogOpen(false)}
          onSaveAsSuccess={onSaveAsSuccess}
          getDocumentText={() => core.snapshot().logicalSource}
        />
      )}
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
      childPath: Array.from({ length: depth }, (_, current) =>
        state.selection.$head.index(current),
      ),
      offset: state.selection.$head.parentOffset,
    };
  }
  const index = state.selection.$head.index(0);
  let blockStart = 0;
  for (let current = 0; current < index; current++) blockStart += state.doc.child(current).nodeSize;
  return { kind: "top-level", index, relativeHead: state.selection.head - blockStart };
}

/**
 * Merge a freshly projected doc with the previous view doc, reusing
 * node identities where the v2 source-map attests the block is unchanged.
 * This guarantees at most one projection rebuild per Done while preserving
 * ProseMirror node objects for unaffected blocks, so decorations and
 * NodeViews survive. The projection cache already limits rebuilds to
 * revision changes; the merge limits churn to the affected block(s).
 */
function mergeDocsPreservingIdentities(
  oldDoc: ProseMirrorNode,
  freshDoc: ProseMirrorNode,
): ProseMirrorNode {
  if (oldDoc.eq(freshDoc)) return oldDoc;
  const oldById = new Map<string, ProseMirrorNode>();
  oldDoc.forEach((node) => {
    const id = String(node.attrs.blockId ?? "");
    if (id) oldById.set(id, node);
  });
  const newChildren: ProseMirrorNode[] = [];
  let allReused = true;
  freshDoc.forEach((node) => {
    const id = String(node.attrs.blockId ?? "");
    const sig = String(node.attrs.rawSignature ?? "");
    const old = id ? oldById.get(id) : null;
    if (
      old &&
      String(old.attrs.rawSignature ?? "") === sig &&
      old.type === node.type &&
      old.eq(node)
    ) {
      newChildren.push(old);
    } else {
      newChildren.push(node);
      allReused = false;
    }
  });
  if (
    allReused &&
    newChildren.length === oldDoc.childCount &&
    newChildren.every((c, i) => c === oldDoc.child(i)) &&
    String(oldDoc.attrs.trailing ?? "") === String(freshDoc.attrs.trailing ?? "")
  ) {
    return oldDoc;
  }
  return freshDoc.type.create(freshDoc.attrs, newChildren, freshDoc.marks);
}

function selectionForDoc(
  doc: ProseMirrorNode,
  core: MarkdownDocumentCore,
  preservedSelection?: TextblockSelection | TopLevelSelection,
  selectionHint?: { anchor: number; head: number } | null,
): Selection | undefined {
  if (selectionHint) {
    const snap = core.snapshot();
    const anchor = logicalSourceToPmPosition(doc, selectionHint.anchor, snap);
    const head = logicalSourceToPmPosition(doc, selectionHint.head, snap);
    return anchor === 0 && head >= doc.content.size
      ? new AllSelection(doc)
      : TextSelection.between(
          doc.resolve(Math.max(0, Math.min(anchor, doc.content.size))),
          doc.resolve(Math.max(0, Math.min(head, doc.content.size))),
        );
  }
  if (preservedSelection?.kind === "textblock") {
    let node: ProseMirrorNode = doc;
    let contentStart = 0;
    for (const requestedIndex of preservedSelection.childPath) {
      if (!node.childCount) break;
      const index = Math.min(requestedIndex, node.childCount - 1);
      for (let current = 0; current < index; current++)
        contentStart += node.child(current).nodeSize;
      node = node.child(index);
      contentStart += 1;
    }
    return TextSelection.near(
      doc.resolve(contentStart + Math.min(preservedSelection.offset, node.content.size)),
      -1,
    );
  }
  if (preservedSelection && doc.childCount > 0) {
    const index = Math.min(preservedSelection.index, doc.childCount - 1);
    let blockStart = 0;
    for (let current = 0; current < index; current++) blockStart += doc.child(current).nodeSize;
    const block = doc.child(index);
    const head =
      blockStart +
      Math.min(Math.max(preservedSelection.relativeHead, 1), Math.max(block.nodeSize - 1, 1));
    return TextSelection.near(doc.resolve(head), -1);
  }
  return undefined;
}

function createStateFromMergedDoc(
  doc: ProseMirrorNode,
  core: MarkdownDocumentCore,
  preservedSelection?: TextblockSelection | TopLevelSelection,
  selectionHint?: { anchor: number; head: number } | null,
): EditorState {
  const selection = selectionForDoc(doc, core, preservedSelection, selectionHint);
  return EditorState.create({
    doc,
    selection,
    plugins: [
      keymap({
        "Mod-a": selectAllMarkdown,
        "Mod-z": () => core.undo() !== null,
        "Mod-y": () => core.redo() !== null,
        "Mod-Shift-z": () => core.redo() !== null,
      }),
      keymap(baseKeymap),
      ...markdownTablePlugins(),
    ],
  });
}

function createStateFromCore(
  core: MarkdownDocumentCore,
  preservedSelection?: TextblockSelection | TopLevelSelection,
  selectionHint?: { anchor: number; head: number } | null,
): EditorState {
  const doc = projectMarkdownToPm(core, markdownHybridSchema);
  return createStateFromMergedDoc(doc, core, preservedSelection, selectionHint);
}

function getTableContext(view: EditorView | null): MarkdownTableContext | null {
  if (!view) return null;
  return getMarkdownTableContext(view.state);
}

// Structural equality over the semantic table-context fields only. Freshly-created context
// objects with the same rows/columns/applicability are considered equal so they can be deduped.
function sameTableContext(
  a: MarkdownTableContext | null | undefined,
  b: MarkdownTableContext | null | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.rows === b.rows &&
    a.columns === b.columns &&
    a.canAddRow === b.canAddRow &&
    a.canDeleteRow === b.canDeleteRow &&
    a.canAddColumn === b.canAddColumn &&
    a.canDeleteColumn === b.canDeleteColumn &&
    a.sourceRange?.from === b.sourceRange?.from &&
    a.sourceRange?.to === b.sourceRange?.to
  );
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

function selectAllMarkdown(
  state: EditorState,
  dispatch?: (tr: import("prosemirror-state").Transaction) => void,
): boolean {
  dispatch?.(state.tr.setSelection(new AllSelection(state.doc)));
  return true;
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
  const renderedBlockStart = blockStart(state.doc, topLevelIndex);
  const relativeHead = state.selection.head - renderedBlockStart - 1;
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
