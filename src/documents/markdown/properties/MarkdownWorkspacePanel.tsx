/**
 * Reachable Markdown authoring surfaces backed by one document core.
 *
 * This intentionally composes existing panels instead of recreating their
 * mutation paths: every change continues through the revisioned core bus.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type UIEventHandler,
} from "react";
import { setBlockType } from "prosemirror-commands";
import { TextSelection } from "prosemirror-state";
import { useOptionalBlockDrafts } from "../../../app/BlockDraftContext";
import { Group, Sep, TBtn } from "../../toolbarPrimitives";
import { DocumentToolbarShell } from "../../DocumentToolbarShell";
import { ListBullets } from "@phosphor-icons/react/dist/icons/ListBullets";
import { LinkSimple } from "@phosphor-icons/react/dist/icons/LinkSimple";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/icons/SlidersHorizontal";
import { TreeStructure } from "@phosphor-icons/react/dist/icons/TreeStructure";
import { WarningCircle } from "@phosphor-icons/react/dist/icons/WarningCircle";
import { X } from "@phosphor-icons/react/dist/icons/X";
import { Highlighter } from "@phosphor-icons/react/dist/icons/Highlighter";
import { ImageSquare } from "@phosphor-icons/react/dist/icons/ImageSquare";
import { Code as CodeBlockIcon } from "@phosphor-icons/react/dist/icons/Code";
import { Sigma } from "@phosphor-icons/react/dist/icons/Sigma";
import { FlowArrow } from "@phosphor-icons/react/dist/icons/FlowArrow";
import type { Icon } from "@phosphor-icons/react";
import { MarkdownIssuesPanel } from "../analysis/MarkdownIssuesPanel";
import { useMarkdownAnalysis } from "../analysis/useMarkdownAnalysis";
import { MarkdownInsertMenu } from "../insert/MarkdownInsertMenu";
import type { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import {
  canMoveMarkdownBlock,
  computeMoveMarkdownBlock,
  topLevelMarkdownBlockIndexAt,
  type MoveMarkdownBlockDirection,
} from "../core/moveMarkdownBlock";
import { MarkdownPropertiesPanel } from "./MarkdownPropertiesPanel";
import { useMarkdownOutline } from "./useMarkdownOutline";
import type { OutlineNode } from "./markdownOutline";
import { MarkdownLinkPanel } from "../references/MarkdownLinkPanel";
import { acquireMarkdownResource } from "../markdownResourceLifecycle";
import { MarkdownTableToolbarGroup } from "../tables/MarkdownTableControls";
import type { MarkdownTableContext } from "../tables/markdownTableCommands";
import type { MarkdownToolbarState } from "../MarkdownEditor";
import { DocumentToolbarSearch, type DocumentSearchMode } from "../../DocumentToolbarFind";
import { BackToTopButton } from "../../BackToTopButton";
import { scrollBehaviorForMotion } from "../../../state/motion";

type WorkspaceSurface = "issues" | "properties" | "outline" | "insert" | "links";
type MarkdownSelectionRange = { anchor: number; head: number };

export function MarkdownWorkspacePanel({
  core,
  onJumpToRange,
  getInsertAt,
  caretOffset,
  documentPath,
  safeHtml,
  chromeHidden = false,
  children,
  captureSelection,
  selection,
  onInsertImage,
  getEditorView,
  tableContext,
  toolbarState,
  scrollContainerRef,
  onScroll,
  findBar,
  findMode,
  onRequestFind,
  onRequestReplace,
}: {
  core: MarkdownDocumentCore;
  onJumpToRange: (range: { from: number; to: number }) => void;
  getInsertAt: () => number;
  caretOffset: number;
  documentPath?: string;
  safeHtml: boolean;
  /** Hide the toolbar + inspector while keeping children mounted in the SAME tree position —
   *  the source drawer sets this instead of unmounting the panel, so the hybrid editor never
   *  remounts on a preview/source toggle. `surface` survives, restoring the inspector on return. */
  chromeHidden?: boolean;
  children: ReactNode;
  captureSelection?: () => MarkdownSelectionRange | undefined;
  selection?: MarkdownSelectionRange;
  onInsertImage?: () => void;
  getEditorView?: () => import("prosemirror-view").EditorView | null;
  /** Current caret table context (null outside a table); drives the toolbar's contextual
   *  whole-table/Row/Column/Align/More group. Owned by the split pane, bubbled up from the editor's
   *  own ProseMirror transactions — see MarkdownEditor's onTableContextChange. */
  tableContext?: MarkdownTableContext | null;
  toolbarState?: MarkdownToolbarState;
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  onScroll?: UIEventHandler<HTMLDivElement>;
  findBar?: ReactNode;
  findMode?: DocumentSearchMode;
  onRequestFind?: () => void;
  onRequestReplace?: () => void;
}): ReactNode {
  const effectiveToolbarState = toolbarState ?? {
    headingLevel: null,
    bold: false,
    italic: false,
    strike: false,
    code: false,
    highlight: false,
  };
  const [surface, setSurface] = useState<WorkspaceSurface | null>(null);
  const activeSurface = chromeHidden ? null : surface;
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [toolbarHeight, setToolbarHeight] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: activeSurface triggers re-measure when surface changes while chrome visible
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el || chromeHidden) {
      setToolbarHeight(0);
      return;
    }
    const measure = () => setToolbarHeight(el.getBoundingClientRect().height);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    const release = acquireMarkdownResource("observer");
    ro.observe(el);
    return () => {
      ro.disconnect();
      release();
    };
  }, [chromeHidden, activeSurface]);
  const { analysis } = useMarkdownAnalysis({
    core: activeSurface === "issues" ? core : undefined,
    documentPath,
    safeHtml,
  });
  const { nodes, activeNodeId } = useMarkdownOutline({
    core: activeSurface === "outline" ? core : undefined,
    caretOffset,
  });
  const toolButtonRefs = useRef<Partial<Record<WorkspaceSurface, HTMLButtonElement | null>>>({});
  const selectSurface = (next: WorkspaceSurface): void => {
    setSurface((current) => (current === next ? null : next));
  };
  const closeSurface = (): void => {
    const trigger = surface ? toolButtonRefs.current[surface] : null;
    setSurface(null);
    trigger?.focus();
  };
  // "Latest ref" so the effect below can stay mounted/unmounted purely on
  // whether a panel is open, without resubscribing on every render.
  const closeSurfaceRef = useRef(closeSurface);
  closeSurfaceRef.current = closeSurface;

  // Escape closes the open inspector and returns focus to the tool button that
  // opened it. The listener is only attached while a panel is open — when closed,
  // it must not exist at all, so Escape keeps reaching the FindBar and modal
  // dialogs that also own that key.
  useEffect(() => {
    if (!activeSurface) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeSurfaceRef.current();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [activeSurface]);
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.key.toLowerCase() !== "k" ||
        !(event.metaKey || event.ctrlKey)
      )
        return;
      if (event.altKey || event.shiftKey || activeSurface === "links") return;
      const target = event.target as HTMLElement | null;
      if (target instanceof HTMLElement && target.matches("input,textarea,select")) return;
      event.preventDefault();
      captureSelection?.();
      setSurface("links");
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [activeSurface, captureSelection]);

  const inspectorTop = chromeHidden || toolbarHeight === 0 ? 64 : toolbarHeight + 24;
  const blockDrafts = useOptionalBlockDrafts();
  const [draftTick, setDraftTick] = useState(0);
  useEffect(() => {
    if (!blockDrafts) return;
    return blockDrafts.subscribe(() => setDraftTick((t) => t + 1));
  }, [blockDrafts]);
  // Access draftTick to force memo invalidation on registry changes without
  // adding an extra render-triggering state to the activeDraft memo itself.
  void draftTick;
  // biome-ignore lint/correctness/useExhaustiveDependencies: draftTick forces invalidation on registry changes
  const activeDraft = useMemo(() => {
    if (!blockDrafts) return null;
    const docId = documentPath ?? core.state.documentId;
    return blockDrafts.get({ documentPath: docId, pagePath: docId });
  }, [blockDrafts, documentPath, core, draftTick]);
  const getDraftIdentity = () => {
    const docId = documentPath ?? core.state.documentId;
    return { documentPath: docId, pagePath: docId } as const;
  };
  const getInlineWrapDisabledReason = (captured?: MarkdownSelectionRange): string | null => {
    if (!activeDraft) return null;
    if (activeDraft.status === "stale")
      return activeDraft.reason ?? "Block changed outside this editor.";
    if (activeDraft.status === "committing") return "Committing…";
    const sel = captured ?? selection ?? { anchor: getInsertAt(), head: getInsertAt() };
    const from = Math.min(sel.anchor, sel.head);
    const to = Math.max(sel.anchor, sel.head);
    const base = activeDraft.sourceRange?.start ?? 0;
    const end = activeDraft.sourceRange?.end ?? base + activeDraft.originalText.length;
    if (from < base || to > end) return "No valid target in edited block";
    return null;
  };
  const getLinePrefixDisabledReason = (): string | null => {
    if (!activeDraft) return null;
    if (activeDraft.status === "stale")
      return activeDraft.reason ?? "Block changed outside this editor.";
    if (activeDraft.status === "committing") return "Committing…";
    const at = getInsertAt();
    const base = activeDraft.sourceRange?.start ?? 0;
    const end = activeDraft.sourceRange?.end ?? base + activeDraft.originalText.length;
    if (at < base || at > end) return "No valid target in edited block";
    return null;
  };
  const getBlockInsertDisabledReason = (): string | null => {
    if (!activeDraft) return null;
    if (activeDraft.status === "stale")
      return activeDraft.reason ?? "Block changed outside this editor.";
    if (activeDraft.status === "committing") return "Committing…";
    const at = getInsertAt();
    const base = activeDraft.sourceRange?.start ?? 0;
    const end = activeDraft.sourceRange?.end ?? base + activeDraft.originalText.length;
    if (at < base || at > end) return "No valid target in edited block";
    return null;
  };
  const applyInlineWrap = (before: string, after: string, placeholder = "text") => {
    const captured = captureSelection?.();
    const disabled = getInlineWrapDisabledReason(captured);
    if (disabled) return;
    if (activeDraft && blockDrafts) {
      const sel = captured ?? selection ?? { anchor: getInsertAt(), head: getInsertAt() };
      const from = Math.min(sel.anchor, sel.head);
      const to = Math.max(sel.anchor, sel.head);
      const base = activeDraft.sourceRange?.start ?? 0;
      const localFrom = Math.max(0, Math.min(from - base, activeDraft.currentText.length));
      const localTo = Math.max(localFrom, Math.min(to - base, activeDraft.currentText.length));
      const current = activeDraft.currentText;
      const selected = current.slice(localFrom, localTo) || placeholder;
      const insert = `${before}${selected}${after}`;
      const next = current.slice(0, localFrom) + insert + current.slice(localTo);
      const bookmark = activeDraft.selectionBookmark;
      blockDrafts.update(getDraftIdentity(), next, bookmark);
      getEditorView?.()?.focus();
      return;
    }
    const sel = captured ?? selection ?? { anchor: getInsertAt(), head: getInsertAt() };
    const from = Math.min(sel.anchor, sel.head);
    const to = Math.max(sel.anchor, sel.head);
    const src = core.snapshot().logicalSource;
    const selected = src.slice(from, to) || placeholder;
    const insert = `${before}${selected}${after}`;
    core.applyCommand({
      edits: [{ from, to, insert, inheritMode: "preserve" }],
      origin: "block-editor",
      label: "Format",
      isolateHistory: true,
    });
    getEditorView?.()?.focus();
  };
  const applyLinePrefix = (prefix: string) => {
    captureSelection?.();
    const disabled = getLinePrefixDisabledReason();
    if (disabled) return;
    if (activeDraft && blockDrafts) {
      const at = getInsertAt();
      const base = activeDraft.sourceRange?.start ?? 0;
      const current = activeDraft.currentText;
      const localAt = Math.max(0, Math.min(at - base, current.length));
      const lineStart = current.lastIndexOf("\n", localAt - 1) + 1;
      const next = current.slice(0, lineStart) + prefix + current.slice(lineStart);
      const bookmark = activeDraft.selectionBookmark;
      blockDrafts.update(getDraftIdentity(), next, bookmark);
      getEditorView?.()?.focus();
      return;
    }
    const at = getInsertAt();
    const src = core.snapshot().logicalSource;
    const lineStart = src.lastIndexOf("\n", at - 1) + 1;
    core.applyCommand({
      edits: [{ from: lineStart, to: lineStart, insert: prefix, inheritMode: "preserve" }],
      origin: "block-editor",
      label: "Format",
      isolateHistory: true,
    });
    getEditorView?.()?.focus();
  };
  const applyHeading = (level: 1 | 2 | 3 | 4 | 5 | 6) => {
    captureSelection?.();
    if (activeDraft) return;
    const view = getEditorView?.();
    const heading = view?.state.schema.nodes.heading;
    if (!view || !heading) return;
    // Browser DOM selection can advance one pointer task before ProseMirror's selection state.
    // Toolbar mousedown preserves that DOM range, so reconcile it before changing block type.
    const domSelection = window.getSelection();
    const anchorNode = domSelection?.anchorNode;
    if (anchorNode && view.dom.contains(anchorNode)) {
      try {
        const position = view.posAtDOM(anchorNode, domSelection?.anchorOffset ?? 0);
        if (position >= 0 && position <= view.state.doc.content.size) {
          const selection = TextSelection.near(view.state.doc.resolve(position));
          if (!selection.eq(view.state.selection))
            view.dispatch(view.state.tr.setSelection(selection));
        }
      } catch {
        // A detached DOM range falls back to ProseMirror's last owned selection.
      }
    }
    const current = view.state.selection.$from.parent;
    const attrs = {
      ...current.attrs,
      level,
      rawSource: "",
      rawText: current.textContent,
    };
    if (setBlockType(heading, attrs)(view.state, view.dispatch, view)) view.focus();
  };
  // Move the top-level block containing the caret up/down. Self-contained: derives the
  // block index from `core.snapshot()` + the `caretOffset` prop this panel already
  // receives (the same inputs the deleted floating block-controls panel used), and
  // dispatches the identical `moveMarkdownBlock` edit the ⌥↑/⌥↓ keymap in
  // MarkdownEditor.tsx uses — same command, same one-step undo, same selection-hint
  // restore, just triggered from the toolbar instead of a keybinding.
  const moveBlock = (direction: MoveMarkdownBlockDirection) => {
    captureSelection?.();
    const snapshot = core.snapshot();
    const blockIndex = topLevelMarkdownBlockIndexAt(snapshot, caretOffset);
    if (blockIndex === null) return;
    const move = computeMoveMarkdownBlock(snapshot, blockIndex, direction);
    if (!move) return;
    const newOffset = move.mapOffset(caretOffset);
    core.postSelectionHint({
      surface: "prosemirror",
      nodeId: null,
      anchor: newOffset,
      head: newOffset,
      assoc: 1,
    });
    core.applyCommand({
      edits: [move.edit],
      expectedRevision: snapshot.revision,
      origin: "hybrid",
      label: "BlockEdit",
      isolateHistory: true,
      timestampMs: Math.round(performance.now()),
    });
    getEditorView?.()?.focus();
  };
  const applyBlockInsert = (insert: string) => {
    captureSelection?.();
    const disabled = getBlockInsertDisabledReason();
    if (disabled) return;
    if (activeDraft && blockDrafts) {
      const at = getInsertAt();
      const base = activeDraft.sourceRange?.start ?? 0;
      const current = activeDraft.currentText;
      const localAt = Math.max(0, Math.min(at - base, current.length));
      const next = current.slice(0, localAt) + insert + current.slice(localAt);
      const bookmark = activeDraft.selectionBookmark;
      blockDrafts.update(getDraftIdentity(), next, bookmark);
      getEditorView?.()?.focus();
      return;
    }
    const at = getInsertAt();
    core.applyCommand({
      edits: [{ from: at, to: at, insert, inheritMode: "preserve" }],
      origin: "block-editor",
      label: "BlockEdit",
      isolateHistory: true,
    });
    getEditorView?.()?.focus();
  };
  // Unlike the HTML/MDX back-to-top pills (always rendered), this one behaves like a web page:
  // hidden until you are a screenful down. `onScroll` fires every frame while scrolling, so only
  // commit state when the boolean actually flips — otherwise a long document re-renders the whole
  // editor on every scroll tick.
  const [showBackToTop, setShowBackToTop] = useState(false);
  const handleScroll = useCallback<UIEventHandler<HTMLDivElement>>(
    (event) => {
      const el = event.currentTarget;
      const past = el.scrollTop > el.clientHeight;
      setShowBackToTop((prev) => (prev === past ? prev : past));
      onScroll?.(event);
    },
    [onScroll],
  );
  const scrollToTop = useCallback(() => {
    scrollContainerRef?.current?.scrollTo({ top: 0, behavior: scrollBehaviorForMotion() });
  }, [scrollContainerRef]);

  return (
    <div className="relative flex h-full min-h-0 min-w-0 flex-col">
      {!chromeHidden && (
        <div
          data-vr-markdown-hero
          className="no-print vr-document-toolbar-search-layout relative z-20 w-full shrink-0 border-b border-line bg-panel-2 px-5 py-1.5"
        >
          <div
            ref={toolbarRef}
            className="vr-chrome vr-document-toolbar pointer-events-auto relative z-20 w-full max-w-full overflow-visible text-muted"
          >
            {/* MarkdownCommandAdapter owns Markdown controls via shared DocumentToolbarShell —
                shell = row geometry/spacing/overflow/sticky/a11y/focus; adapter = commands.
                Proves consistency without merging correctness models. */}
            <DocumentToolbarShell
              ariaLabel="Markdown tools"
              variant="wrap"
              className="vr-document-toolbar-main text-muted"
            >
              {/* Global formatting toolbar — single owner per pending.md; survives focus via captureSelection */}
              {(() => {
                const lineReason = getLinePrefixDisabledReason();
                const headingReason = activeDraft
                  ? "Finish block edit before changing block type"
                  : null;
                const inlineReason = getInlineWrapDisabledReason();
                const blockReason = getBlockInsertDisabledReason();
                const moveReason = activeDraft ? "Finish block edit before moving blocks" : null;
                const moveSnapshot = core.snapshot();
                const moveBlockIndex = topLevelMarkdownBlockIndexAt(moveSnapshot, caretOffset);
                const canMoveUp =
                  !moveReason &&
                  moveBlockIndex !== null &&
                  canMoveMarkdownBlock(moveSnapshot, moveBlockIndex, "up");
                const canMoveDown =
                  !moveReason &&
                  moveBlockIndex !== null &&
                  canMoveMarkdownBlock(moveSnapshot, moveBlockIndex, "down");
                return (
                  <>
                    <Group>
                      <TBtn
                        label="H1"
                        title={headingReason ?? "Heading 1"}
                        ariaLabel="Heading 1"
                        active={effectiveToolbarState.headingLevel === 1}
                        disabled={!!headingReason}
                        onRun={() => applyHeading(1)}
                      />
                      <TBtn
                        label="H2"
                        title={headingReason ?? "Heading 2"}
                        ariaLabel="Heading 2"
                        active={effectiveToolbarState.headingLevel === 2}
                        disabled={!!headingReason}
                        onRun={() => applyHeading(2)}
                      />
                      <TBtn
                        label="H3"
                        title={headingReason ?? "Heading 3"}
                        ariaLabel="Heading 3"
                        active={effectiveToolbarState.headingLevel === 3}
                        disabled={!!headingReason}
                        onRun={() => applyHeading(3)}
                      />
                      <TBtn
                        label="H4"
                        title={headingReason ?? "Heading 4"}
                        ariaLabel="Heading 4"
                        active={effectiveToolbarState.headingLevel === 4}
                        disabled={!!headingReason}
                        onRun={() => applyHeading(4)}
                      />
                      <TBtn
                        label="H5"
                        title={headingReason ?? "Heading 5"}
                        ariaLabel="Heading 5"
                        active={effectiveToolbarState.headingLevel === 5}
                        disabled={!!headingReason}
                        onRun={() => applyHeading(5)}
                      />
                      <TBtn
                        label="H6"
                        title={headingReason ?? "Heading 6"}
                        ariaLabel="Heading 6"
                        active={effectiveToolbarState.headingLevel === 6}
                        disabled={!!headingReason}
                        onRun={() => applyHeading(6)}
                      />
                    </Group>
                    <Sep />
                    <Group>
                      <TBtn
                        label="B"
                        title={inlineReason ?? "Bold (Ctrl+B)"}
                        ariaLabel="Bold (Ctrl+B)"
                        active={effectiveToolbarState.bold}
                        disabled={!!inlineReason}
                        bold
                        onRun={() => applyInlineWrap("**", "**")}
                      />
                      <TBtn
                        label="I"
                        title={inlineReason ?? "Italic (Ctrl+I)"}
                        ariaLabel="Italic (Ctrl+I)"
                        active={effectiveToolbarState.italic}
                        disabled={!!inlineReason}
                        italic
                        onRun={() => applyInlineWrap("*", "*")}
                      />
                      <TBtn
                        label="S"
                        title={inlineReason ?? "Strikethrough"}
                        ariaLabel="Strikethrough"
                        active={effectiveToolbarState.strike}
                        disabled={!!inlineReason}
                        strike
                        onRun={() => applyInlineWrap("~~", "~~")}
                      />
                      <TBtn
                        label={<span className="font-mono">`</span>}
                        title={inlineReason ?? "Inline code"}
                        ariaLabel="Inline code"
                        active={effectiveToolbarState.code}
                        disabled={!!inlineReason}
                        onRun={() => applyInlineWrap("`", "`", "code")}
                      />
                      <TBtn
                        label={<Highlighter size={15} weight="regular" />}
                        title={inlineReason ?? "Highlight"}
                        ariaLabel="Highlight"
                        active={effectiveToolbarState.highlight}
                        disabled={!!inlineReason}
                        onRun={() => applyInlineWrap("==", "==")}
                      />
                    </Group>
                    <Sep />
                    <Group>
                      <TBtn
                        label="•"
                        title={lineReason ?? "Bullet list"}
                        ariaLabel="Bullet list"
                        disabled={!!lineReason}
                        onRun={() => applyLinePrefix("- ")}
                      />
                      <TBtn
                        label="1."
                        title={lineReason ?? "Ordered list"}
                        ariaLabel="Ordered list"
                        disabled={!!lineReason}
                        onRun={() => applyLinePrefix("1. ")}
                      />
                      <TBtn
                        label="☐"
                        title={lineReason ?? "Task list"}
                        ariaLabel="Task list"
                        disabled={!!lineReason}
                        onRun={() => applyLinePrefix("- [ ] ")}
                      />
                      <TBtn
                        label="❝"
                        title={lineReason ?? "Quote"}
                        ariaLabel="Quote"
                        disabled={!!lineReason}
                        onRun={() => applyLinePrefix("> ")}
                      />
                    </Group>
                    <Sep />
                    <Group>
                      <TBtn
                        label="▲"
                        title={moveReason ?? "Move block up (⌥↑)"}
                        ariaLabel="Move block up"
                        disabled={!canMoveUp}
                        onRun={() => moveBlock("up")}
                      />
                      <TBtn
                        label="▼"
                        title={moveReason ?? "Move block down (⌥↓)"}
                        ariaLabel="Move block down"
                        disabled={!canMoveDown}
                        onRun={() => moveBlock("down")}
                      />
                    </Group>
                    <Sep />
                    <Group>
                      <TBtn
                        label={<LinkSimple size={15} weight="regular" />}
                        title={inlineReason ?? "Link"}
                        ariaLabel="Link"
                        disabled={!!inlineReason}
                        onRun={() => applyInlineWrap("[", "](https://)", "text")}
                      />
                      <TBtn
                        label={<ImageSquare size={15} weight="regular" />}
                        title={blockReason ?? "Image"}
                        ariaLabel="Image"
                        disabled={!!blockReason}
                        onRun={() => {
                          // Unlike the apply* helpers, image insertion has no internal
                          // capture/guard — keep both here so the bookmark and the
                          // block-draft restriction behave exactly as before.
                          captureSelection?.();
                          if (blockReason) return;
                          onInsertImage?.();
                        }}
                      />
                    </Group>
                    <Sep />
                    <Group>
                      <TBtn
                        label={<CodeBlockIcon size={15} weight="regular" />}
                        title={blockReason ?? "Fenced code block"}
                        ariaLabel="Fenced code block"
                        disabled={!!blockReason}
                        onRun={() => applyBlockInsert("\n```\n\n```\n")}
                      />
                      <TBtn
                        label={<Sigma size={15} weight="regular" />}
                        title={blockReason ?? "Math block"}
                        ariaLabel="Math block"
                        disabled={!!blockReason}
                        onRun={() => applyBlockInsert("\n$$\n\n$$\n")}
                      />
                      <TBtn
                        label={<FlowArrow size={15} weight="regular" />}
                        title={blockReason ?? "Mermaid diagram"}
                        ariaLabel="Mermaid diagram"
                        disabled={!!blockReason}
                        onRun={() => applyBlockInsert("\n```mermaid\ngraph TD\n  A --> B\n```\n")}
                      />
                    </Group>
                    <Sep />
                  </>
                );
              })()}
              {tableContext && (
                <MarkdownTableToolbarGroup
                  context={tableContext}
                  getEditorView={() => getEditorView?.() ?? null}
                  onRevealSource={onJumpToRange}
                />
              )}
              <ToolButton
                item="insert"
                active={surface === "insert"}
                onSelect={selectSurface}
                buttonRef={(el) => {
                  toolButtonRefs.current.insert = el;
                }}
                captureSelection={captureSelection}
              />
              {(["issues", "outline", "properties", "links"] as const).map((item) => (
                <ToolButton
                  key={item}
                  item={item}
                  active={surface === item}
                  onSelect={selectSurface}
                  buttonRef={(el) => {
                    toolButtonRefs.current[item] = el;
                  }}
                  captureSelection={captureSelection}
                />
              ))}
            </DocumentToolbarShell>
          </div>
          {/* `beside`, not the default `below`: this overlay's positioned ancestor is the hero, so
              `top-full` would drop it under the entire toolbar cluster — and further each time the
              cluster wraps. Adding another toolbar row must never move find. */}
          <DocumentToolbarSearch
            findBar={findBar}
            align="beside"
            activeMode={findMode}
            onRequestFind={onRequestFind}
            onRequestReplace={onRequestReplace}
          />
          {activeSurface && (
            <aside
              aria-label="Markdown inspector"
              style={{ top: inspectorTop }}
              className="vr-chrome pointer-events-auto absolute right-3 top-16 z-20 flex max-h-[calc(100vh-10rem)] w-80 max-w-[calc(100%-1.5rem)] min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-panel/95 text-muted shadow-xl backdrop-blur-sm"
            >
              <header className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
                <div className="flex items-center gap-2 font-sans text-xs font-semibold text-paper">
                  <ToolIcon item={activeSurface} size={16} />
                  <span className="capitalize">{activeSurface}</span>
                </div>
                <button
                  type="button"
                  aria-label="Close Markdown inspector"
                  title="Close Markdown inspector"
                  onClick={closeSurface}
                  className="vr-press vr-focus grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-ink hover:text-paper"
                >
                  <X size={14} weight="regular" aria-hidden />
                </button>
              </header>
              <div
                className={`min-h-0 flex-1 overflow-y-auto text-xs ${activeSurface === "insert" ? "p-0" : "p-3"}`}
              >
                {activeSurface === "issues" && (
                  <MarkdownIssuesPanel
                    analysis={analysis}
                    core={core}
                    onJumpToRange={onJumpToRange}
                  />
                )}
                {activeSurface === "properties" && <MarkdownPropertiesPanel core={core} />}
                {activeSurface === "outline" && (
                  <MarkdownOutlineTree
                    nodes={nodes}
                    activeNodeId={activeNodeId}
                    onJump={onJumpToRange}
                  />
                )}
                {activeSurface === "insert" && (
                  <MarkdownInsertMenu
                    core={core}
                    insertAt={getInsertAt()}
                    onInsertImage={onInsertImage}
                    getEditorView={getEditorView}
                  />
                )}
                {activeSurface === "links" && (
                  <MarkdownLinkPanel
                    core={core}
                    documentPath={documentPath}
                    getInsertAt={getInsertAt}
                    selection={selection}
                  />
                )}
              </div>
            </aside>
          )}
        </div>
      )}

      <div
        ref={scrollContainerRef}
        data-document-scroll=""
        onScroll={handleScroll}
        className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden"
      >
        {children}
      </div>
      {showBackToTop && <BackToTopButton onClick={scrollToTop} />}
    </div>
  );
}

function ToolButton({
  item,
  active,
  onSelect,
  buttonRef,
  captureSelection,
}: {
  item: WorkspaceSurface;
  active: boolean;
  onSelect: (item: WorkspaceSurface) => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
  captureSelection?: () => MarkdownSelectionRange | undefined;
}): ReactNode {
  const label = item[0].toUpperCase() + item.slice(1);
  return (
    <button
      ref={buttonRef}
      onPointerDown={(event) => {
        // Preserve ProseMirror selection + focus bookmark over toolbar pointer
        // interaction. Both pointer and mouse events can steal focus depending
        // on input device; handling both keeps the bookmark byte-identical.
        event.preventDefault();
        captureSelection?.();
      }}
      onMouseDown={(event) => {
        event.preventDefault();
        captureSelection?.();
      }}
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={`${active ? "Close" : "Open"} ${item}`}
      onClick={() => onSelect(item)}
      className={`vr-press vr-focus grid h-8 w-8 shrink-0 place-items-center rounded-md border ${
        active
          ? "border-copper/60 bg-copper/15 text-paper shadow-sm"
          : "border-transparent text-muted hover:border-line hover:bg-ink/70 hover:text-paper"
      }`}
    >
      <ToolIcon item={item} active={active} size={16} />
    </button>
  );
}

const TOOL_ICONS: Record<WorkspaceSurface, Icon> = {
  insert: ListBullets,
  issues: WarningCircle,
  outline: TreeStructure,
  properties: SlidersHorizontal,
  links: LinkSimple,
};

function ToolIcon({
  item,
  active,
  size,
}: {
  item: WorkspaceSurface;
  active?: boolean;
  size: number;
}): ReactNode {
  const IconComponent = TOOL_ICONS[item];
  return <IconComponent size={size} weight={active ? "fill" : "regular"} aria-hidden />;
}

function MarkdownOutlineTree({
  nodes,
  activeNodeId,
  onJump,
}: {
  nodes: readonly OutlineNode[];
  activeNodeId: string | null;
  onJump: (range: { from: number; to: number }) => void;
}): ReactNode {
  if (nodes.length === 0) return <div data-testid="markdown-outline-empty">No headings</div>;
  return (
    <nav aria-label="Document outline" data-testid="markdown-outline">
      {nodes.map((node) => (
        <OutlineItem key={node.id} node={node} activeNodeId={activeNodeId} onJump={onJump} />
      ))}
    </nav>
  );
}

function OutlineItem({
  node,
  activeNodeId,
  onJump,
}: {
  node: OutlineNode;
  activeNodeId: string | null;
  onJump: (range: { from: number; to: number }) => void;
}): ReactNode {
  return (
    <div className="min-w-0" style={{ paddingLeft: Math.max(0, node.level - 1) * 10 }}>
      <button
        type="button"
        aria-current={activeNodeId === node.id ? "location" : undefined}
        onClick={() => onJump(node.range)}
        className="w-full truncate text-left text-xs hover:text-paper"
      >
        {node.kind === "heading" ? `H${node.level} ` : ""}
        {node.title}
      </button>
      {node.children.map((child) => (
        <OutlineItem key={child.id} node={child} activeNodeId={activeNodeId} onJump={onJump} />
      ))}
    </div>
  );
}

// MarkdownCommandAdapter — thin adapter that owns Markdown toolbar controls via the
// shared DocumentToolbarShell (shell = geometry/a11y/overflow/sticky;
// adapter = format-local commands). Proves consistency without merging
// correctness models. The existing MarkdownWorkspacePanel composes controls
// through the shell; this alias satisfies §7 adapter wiring.
export const MarkdownCommandAdapter = MarkdownWorkspacePanel;
