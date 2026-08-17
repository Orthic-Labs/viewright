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
import { ListBullets } from "@phosphor-icons/react/dist/icons/ListBullets";
import { LinkSimple } from "@phosphor-icons/react/dist/icons/LinkSimple";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/icons/SlidersHorizontal";
import { TreeStructure } from "@phosphor-icons/react/dist/icons/TreeStructure";
import { WarningCircle } from "@phosphor-icons/react/dist/icons/WarningCircle";
import { X } from "@phosphor-icons/react/dist/icons/X";
import type { Icon } from "@phosphor-icons/react";
import { MarkdownIssuesPanel } from "../analysis/MarkdownIssuesPanel";
import { useMarkdownAnalysis } from "../analysis/useMarkdownAnalysis";
import { MarkdownInsertMenu } from "../insert/MarkdownInsertMenu";
import type { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { MarkdownPropertiesPanel } from "./MarkdownPropertiesPanel";
import { useMarkdownOutline } from "./useMarkdownOutline";
import type { OutlineNode } from "./markdownOutline";
import { MarkdownLinkPanel } from "../references/MarkdownLinkPanel";
import { acquireMarkdownResource } from "../markdownResourceLifecycle";
import { DocumentToolbarSearch, type DocumentSearchMode } from "../../DocumentToolbarFind";
import { BackToTopButton } from "../../BackToTopButton";
import { scrollBehaviorForMotion } from "../../../state/motion";

type WorkspaceSurface = "issues" | "properties" | "outline" | "insert" | "links";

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
  captureSelection?: () => void;
  selection?: { anchor: number; head: number };
  onInsertImage?: () => void;
  getEditorView?: () => import("prosemirror-view").EditorView | null;
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  onScroll?: UIEventHandler<HTMLDivElement>;
  findBar?: ReactNode;
  findMode?: DocumentSearchMode;
  onRequestFind?: () => void;
  onRequestReplace?: () => void;
}): ReactNode {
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
  const getInlineWrapDisabledReason = (): string | null => {
    if (!activeDraft) return null;
    if (activeDraft.status === "stale")
      return activeDraft.reason ?? "Block changed outside this editor.";
    if (activeDraft.status === "committing") return "Committing…";
    const sel = selection ?? { anchor: getInsertAt(), head: getInsertAt() };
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
    captureSelection?.();
    const disabled = getInlineWrapDisabledReason();
    if (disabled) return;
    if (activeDraft && blockDrafts) {
      const sel = selection ?? { anchor: getInsertAt(), head: getInsertAt() };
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
    const sel = selection ?? { anchor: getInsertAt(), head: getInsertAt() };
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
  const applyHeading = (level: 1 | 2 | 3) => {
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
          className="no-print relative z-20 w-full shrink-0 bg-ink px-8 pt-3"
        >
          <div
            ref={toolbarRef}
            className="vr-chrome vr-document-toolbar vr-document-toolbar-search-layout pointer-events-auto relative z-20 w-fit max-w-full overflow-visible rounded-xl border border-line bg-panel-2 text-muted shadow-lg"
          >
            <div
              role="toolbar"
              aria-label="Markdown tools"
              className="vr-document-toolbar-main flex min-w-0 flex-row flex-wrap items-center gap-1 p-1"
            >
              {/* Global formatting toolbar — single owner per pending.md; survives focus via captureSelection */}
              {(() => {
                const lineReason = getLinePrefixDisabledReason();
                const headingReason = activeDraft
                  ? "Finish block edit before changing block type"
                  : null;
                const inlineReason = getInlineWrapDisabledReason();
                const blockReason = getBlockInsertDisabledReason();
                return (
                  <>
                    <div className="flex items-center gap-0.5 border-r border-line pr-1">
                      <button
                        type="button"
                        aria-label="Heading 1"
                        title={headingReason ?? "Heading 1"}
                        aria-disabled={!!headingReason}
                        disabled={!!headingReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs hover:bg-ink ${headingReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyHeading(1)}
                      >
                        H1
                      </button>
                      <button
                        type="button"
                        aria-label="Heading 2"
                        title={headingReason ?? "Heading 2"}
                        aria-disabled={!!headingReason}
                        disabled={!!headingReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs hover:bg-ink ${headingReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyHeading(2)}
                      >
                        H2
                      </button>
                      <button
                        type="button"
                        aria-label="Heading 3"
                        title={headingReason ?? "Heading 3"}
                        aria-disabled={!!headingReason}
                        disabled={!!headingReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs hover:bg-ink ${headingReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyHeading(3)}
                      >
                        H3
                      </button>
                    </div>
                    <div className="flex items-center gap-0.5 border-r border-line pr-1">
                      <button
                        type="button"
                        aria-label="Bold"
                        title={inlineReason ?? "Bold (Ctrl+B)"}
                        aria-disabled={!!inlineReason}
                        disabled={!!inlineReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs font-bold hover:bg-ink ${inlineReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyInlineWrap("**", "**")}
                      >
                        B
                      </button>
                      <button
                        type="button"
                        aria-label="Italic"
                        title={inlineReason ?? "Italic (Ctrl+I)"}
                        aria-disabled={!!inlineReason}
                        disabled={!!inlineReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs italic hover:bg-ink ${inlineReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyInlineWrap("*", "*")}
                      >
                        I
                      </button>
                      <button
                        type="button"
                        aria-label="Strikethrough"
                        title={inlineReason ?? "Strikethrough"}
                        aria-disabled={!!inlineReason}
                        disabled={!!inlineReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs line-through hover:bg-ink ${inlineReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyInlineWrap("~~", "~~")}
                      >
                        S
                      </button>
                      <button
                        type="button"
                        aria-label="Inline code"
                        title={inlineReason ?? "Inline code"}
                        aria-disabled={!!inlineReason}
                        disabled={!!inlineReason}
                        className={`vr-press rounded px-1.5 py-1 font-mono text-xs hover:bg-ink ${inlineReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyInlineWrap("`", "`", "code")}
                      >
                        `
                      </button>
                    </div>
                    <div className="flex items-center gap-0.5 border-r border-line pr-1">
                      <button
                        type="button"
                        aria-label="Bullet list"
                        title={lineReason ?? "Bullet list"}
                        aria-disabled={!!lineReason}
                        disabled={!!lineReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs hover:bg-ink ${lineReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyLinePrefix("- ")}
                      >
                        •
                      </button>
                      <button
                        type="button"
                        aria-label="Ordered list"
                        title={lineReason ?? "Ordered list"}
                        aria-disabled={!!lineReason}
                        disabled={!!lineReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs hover:bg-ink ${lineReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyLinePrefix("1. ")}
                      >
                        1.
                      </button>
                      <button
                        type="button"
                        aria-label="Task list"
                        title={lineReason ?? "Task list"}
                        aria-disabled={!!lineReason}
                        disabled={!!lineReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs hover:bg-ink ${lineReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyLinePrefix("- [ ] ")}
                      >
                        ☐
                      </button>
                      <button
                        type="button"
                        aria-label="Quote"
                        title={lineReason ?? "Quote"}
                        aria-disabled={!!lineReason}
                        disabled={!!lineReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs hover:bg-ink ${lineReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyLinePrefix("> ")}
                      >
                        ❝
                      </button>
                    </div>
                    <div className="flex items-center gap-0.5 border-r border-line pr-1">
                      <button
                        type="button"
                        aria-label="Link"
                        title={inlineReason ?? "Link"}
                        aria-disabled={!!inlineReason}
                        disabled={!!inlineReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs hover:bg-ink ${inlineReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyInlineWrap("[", "](https://)", "text")}
                      >
                        Link
                      </button>
                      <button
                        type="button"
                        aria-label="Image"
                        title={blockReason ?? "Image"}
                        aria-disabled={!!blockReason}
                        disabled={!!blockReason}
                        className={`vr-press rounded px-1.5 py-1 text-xs hover:bg-ink ${blockReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          captureSelection?.();
                          if (blockReason) return;
                          onInsertImage?.();
                        }}
                      >
                        Img
                      </button>
                    </div>
                    <div className="flex items-center gap-0.5 border-r border-line pr-1">
                      <button
                        type="button"
                        aria-label="Code block"
                        title={blockReason ?? "Fenced code block"}
                        aria-disabled={!!blockReason}
                        disabled={!!blockReason}
                        className={`vr-press rounded px-1.5 py-1 font-mono text-xs hover:bg-ink ${blockReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyBlockInsert("\n```\n\n```\n")}
                      >
                        Code
                      </button>
                      <button
                        type="button"
                        aria-label="Math block"
                        title={blockReason ?? "Math block"}
                        aria-disabled={!!blockReason}
                        disabled={!!blockReason}
                        className={`vr-press rounded px-1.5 py-1 font-mono text-xs hover:bg-ink ${blockReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyBlockInsert("\n$$\n\n$$\n")}
                      >
                        Math
                      </button>
                      <button
                        type="button"
                        aria-label="Mermaid"
                        title={blockReason ?? "Mermaid diagram"}
                        aria-disabled={!!blockReason}
                        disabled={!!blockReason}
                        className={`vr-press rounded px-1.5 py-1 font-mono text-xs hover:bg-ink ${blockReason ? "opacity-40" : ""}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyBlockInsert("\n```mermaid\ngraph TD\n  A --> B\n```\n")}
                      >
                        Mermaid
                      </button>
                    </div>
                  </>
                );
              })()}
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
            </div>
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
  captureSelection?: () => void;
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
