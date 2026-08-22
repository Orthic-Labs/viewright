import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
  type RefObject,
} from "react";
import { EditorState, Plugin, PluginKey } from "prosemirror-state";
import { toggleMark } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { baseKeymap } from "prosemirror-commands";
import { EditorView } from "prosemirror-view";
import { useBlockDrafts } from "../../app/BlockDraftContext";
import type { BlockDraftIdentity, BlockDraftSnapshot } from "../../app/blockDrafts";
import { htmlVisualSchema, parseHtmlToPm } from "./htmlPmParse";
import { serializePmToHtmlFragment } from "./htmlPmSerialize";
import { sanitizeHtmlForVisual, sanitizeHtmlPasteFragment } from "./htmlVisualSanitize";
import { trackHtmlObserver, trackHtmlProseMirror } from "./htmlResourceLifecycle";
import type { HtmlInlineStyle } from "./sourceMap";
import type { RichBlockOp } from "./htmlOperationPlanner";

// A page with no authored background paints on the browser canvas, which is white in our isolated
// preview. Falling back to the dark app panel makes ordinary black page text unreadable while it is
// edited. Match the preview canvas instead; authored opaque backgrounds are still preserved below.
const OPAQUE_EDITOR_FALLBACK_BG = "rgb(255, 255, 255)";

export type HtmlEditorToolbarState = {
  canAddLink: boolean;
  marks: Record<"strong" | "em" | "code" | "strike", { active: boolean; enabled: boolean }>;
};

function toolbarStateFor(view: EditorView): HtmlEditorToolbarState {
  const state = view.state;
  const marks = state.storedMarks ?? state.selection.$from.marks();
  const stateForMark = (name: "strong" | "em" | "code" | "strike") => {
    const type = htmlVisualSchema.marks[name];
    return {
      active: !!type?.isInSet(marks),
      enabled: !!type && toggleMark(type)(state),
    };
  };
  return {
    canAddLink: !state.selection.empty,
    marks: {
      strong: stateForMark("strong"),
      em: stateForMark("em"),
      code: stateForMark("code"),
      strike: stateForMark("strike"),
    },
  };
}

// getComputedStyle().backgroundColor almost never comes back undefined/"" — an element with no
// author background still reports "rgba(0, 0, 0, 0)" (fully transparent), which is truthy as a
// string. Treat that (and "transparent", and any alpha-0 rgba()/hsla()) as absent so the editor
// never renders see-through over the original block text (ghost text).
export function resolveOpaqueEditorBackground(captured: string | undefined): string {
  if (!captured) return OPAQUE_EDITOR_FALLBACK_BG;
  const value = captured.trim().toLowerCase();
  if (value === "" || value === "transparent") return OPAQUE_EDITOR_FALLBACK_BG;
  const alphaMatch = value.match(/^(?:rgba|hsla)\([^)]*,\s*([\d.]+)\s*\)$/);
  if (alphaMatch && Number.parseFloat(alphaMatch[1]) === 0) return OPAQUE_EDITOR_FALLBACK_BG;
  return captured;
}

function wrapped(tag: string, inner: string): string {
  const clean = sanitizeHtmlForVisual(inner);
  if (tag === "li") return `<ul><li>${clean}</li></ul>`;
  if (tag === "td" || tag === "th")
    return `<table><tbody><tr><${tag}>${clean}</${tag}></tr></tbody></table>`;
  return `<${tag}>${clean}</${tag}>`;
}

/** Map the renameable HTML block tags to their existing visual-schema node types. */
function visualNodeForTag(tag: string) {
  switch (tag) {
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6":
      return htmlVisualSchema.nodes.heading;
    case "blockquote":
      return htmlVisualSchema.nodes.blockquote;
    case "article":
      return htmlVisualSchema.nodes.article;
    case "section":
      return htmlVisualSchema.nodes.section;
    case "div":
      return htmlVisualSchema.nodes.html_div;
    case "pre":
      return htmlVisualSchema.nodes.code_block;
    case "p":
      return htmlVisualSchema.nodes.paragraph;
    default:
      return null;
  }
}

function visualAttrsForTag(tag: string, current: Record<string, unknown>) {
  if (/^h[1-6]$/.test(tag)) return { ...current, level: Number(tag.slice(1)) };
  return current;
}

export function innerFromDoc(tag: string, doc: ReturnType<typeof parseHtmlToPm>): string {
  const serialized = serializePmToHtmlFragment(doc);
  let topLevelBlocks = 0;
  doc.forEach(() => {
    topLevelBlocks++;
  });
  if (topLevelBlocks !== 1) return sanitizeHtmlForVisual(serialized);
  const container = document.createElement("div");
  container.innerHTML = serialized;
  const wrapper = container.firstElementChild;
  if (!wrapper) return sanitizeHtmlForVisual(serialized);
  const wrapperTag = wrapper.tagName.toLowerCase();
  if (wrapperTag === tag) return wrapper.innerHTML;
  if ((wrapperTag === "ul" || wrapperTag === "ol") && tag === "li") {
    const items = Array.from(wrapper.children).filter((child) => child.tagName === "LI");
    if (items.length === 1) return (items[0] as HTMLElement).innerHTML;
    return wrapper.innerHTML;
  }
  if (wrapperTag === "table" && (tag === "td" || tag === "th")) {
    const row = wrapper.querySelector("tr");
    const cells = row
      ? Array.from(row.children).filter((child) => child.tagName === "TD" || child.tagName === "TH")
      : [];
    if (cells.length === 1) return (cells[0] as HTMLElement).innerHTML;
    return row ? row.innerHTML : sanitizeHtmlForVisual(serialized);
  }
  return sanitizeHtmlForVisual(serialized);
}

/**
 * Narrow parent-facing controls for the transient rich-edit session. This is
 * the seam the document top toolbar drives for HTML rich editing; it
 * intentionally never exposes the raw ProseMirror view.
 */
export type HtmlSafeBlockEditorHandle = {
  /** Focus the transient editor without moving its selection. */
  focus: () => void;
  /** Rename the edited block, same path as the floating block-type select. */
  changeBlockType: (nextTag: string) => void;
  /** Toggle an inline mark on the current selection, same path as B/I/code/S. */
  toggleMark: (name: "strong" | "em" | "code" | "strike") => void;
  /** Open the add-link prompt for the current selection; errors if it is empty. */
  requestAddLink: () => void;
  /** Open the edit-link prompt prefilled with the given href. */
  requestEditLink: (href: string) => void;
  /** Open the replace-image prompt prefilled with the given src. */
  requestReplaceImage: (src: string) => void;
  /** Open HTML-local Properties for one arbitrary source-backed attribute. */
  requestProperties: () => void;
  /** Commit the draft, same path as Done. */
  done: () => Promise<void>;
  /** Discard the draft and close, same path as Cancel/Escape. */
  cancel: () => Promise<void>;
};

export interface HtmlPropertyAttribute {
  name: string;
  value: string;
}

/** Keep a draft-only heading rename visibly meaningful even while canonical HTML stays unchanged. */
export function editorTypographyForTag(
  tag: string,
  originalTag: string,
  visualStyle?: HtmlInlineStyle,
): CSSProperties {
  const headingSizes: Record<string, string> = {
    h1: "2em",
    h2: "1.5em",
    h3: "1.17em",
    h4: "1em",
    h5: "0.83em",
    h6: "0.67em",
  };
  const changedHeading = /^h[1-6]$/.test(tag) && tag !== originalTag;
  return {
    fontFamily: visualStyle?.fontFamily,
    fontSize: changedHeading ? headingSizes[tag] : visualStyle?.fontSize,
    fontWeight: changedHeading ? "bold" : visualStyle?.fontWeight,
    fontStyle: visualStyle?.fontStyle,
    lineHeight: visualStyle?.lineHeight,
    letterSpacing: visualStyle?.letterSpacing,
    color: visualStyle?.color,
    backgroundColor: visualStyle?.backgroundColor,
    textAlign: visualStyle?.textAlign as CSSProperties["textAlign"],
    padding: visualStyle?.padding,
  };
}

export function HtmlSafeBlockEditor({
  ref,
  identity,
  snapshot,
  geometry,
  visualStyle,
  onClose,
  onRichOp,
  onToolbarStateChange,
  propertyTargetTag,
  propertyAttributes,
  onEditSource,
  iframeTarget,
  mountMode,
  iframeGeneration,
}: {
  /** Parent-facing session controls (the rich-edit session seam). */
  ref?: Ref<HtmlSafeBlockEditorHandle>;
  identity: BlockDraftIdentity;
  snapshot: BlockDraftSnapshot;
  /** Geometry is only used for the overlay fallback (interactive mode). In-frame mount uses normal flow. */
  geometry?: { left: number; top: number; width: number; height: number };
  visualStyle?: HtmlInlineStyle;
  onClose: () => void;
  /** Structural/attribute actions on the selected block or its inline anchor. */
  onRichOp?: (op: RichBlockOp) => void;
  /** Selection-derived mark state for document chrome; this remains a transient PM seam. */
  onToolbarStateChange?: (state: HtmlEditorToolbarState) => void;
  /** Inline source target for Properties, e.g. an image inside an editable paragraph. */
  propertyTargetTag?: string;
  /** Authored attributes for the exact target, resolved from canonical source. */
  propertyAttributes?: readonly HtmlPropertyAttribute[];
  /** Advanced escape hatch: reveal this exact target in Source. */
  onEditSource?: () => void | Promise<void>;
  /** CE-5 in-flow mount: when provided, the transient editor mounts inside the
   *  safe iframe's actual target element (contract 14 §6.3) instead of the
   *  parent-window fixed overlay. When absent, the existing fixed-overlay path
   *  remains for browser QA and Interactive-mode fallback. */
  iframeTarget?: HTMLElement | null;
  mountMode?: "overlay" | "inframe";
  /** Monotonic iframe document generation. Changes destroy the old EditorView so a stale controller never dispatches into a replacement document. */
  iframeGeneration?: string | number;
}) {
  const drafts = useBlockDrafts();
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const wrapperRef = useRef<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toolbarStateChangeRef = useRef(onToolbarStateChange);
  toolbarStateChangeRef.current = onToolbarStateChange;
  // Geometry is only relevant for the overlay fallback. In-frame mode uses normal document flow.
  const [liveGeometry, setLiveGeometry] = useState(geometry ?? { left: 0, top: 0, width: 0, height: 0 });
  const tag = (snapshot.targetTag ?? snapshot.blockKind).replace(/^html:/, "") || "p";
  const propertiesTag = propertyTargetTag ?? tag;
  const targetTagRef = useRef<string | undefined>(snapshot.targetTag);
  targetTagRef.current = snapshot.targetTag;

  const inframeMount = mountMode === "inframe" && iframeTarget ? iframeTarget : null;
  const isInframe = !!inframeMount;

  // Keep overlay positioned by reported geometry — only for the overlay fallback (interactive mode).
  // In-frame mode does not use parent geometry, viewport clamping, or occlusion.
  useEffect(() => {
    if (isInframe) return;
    if (geometry) setLiveGeometry(geometry);
  }, [geometry, isInframe]);

  // Observe the overlay itself for size changes that could push it off-screen; re-clamp.
  // Disabled for in-frame: growth is normal flow and pushes following sibling.
  useEffect(() => {
    if (isInframe) return;
    const el = wrapperRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setLiveGeometry((prev) => ({ ...prev }));
    });
    trackHtmlObserver(1);
    observer.observe(el);
    return () => {
      observer.disconnect();
      trackHtmlObserver(-1);
    };
  }, [isInframe]);

  // Inject minimal editor CSS into the iframe document when in-frame so
  // ProseMirror's contentEditable area is visible without relying on parent CSS.
  useEffect(() => {
    if (!isInframe || !inframeMount) return;
    const doc = inframeMount.ownerDocument;
    if (!doc) return;
    // Re-ensure style exists; if generation changes we may have a new document without the style.
    if (doc.getElementById("viewright-html-inframe-style")) return;
    const style = doc.createElement("style");
    style.id = "viewright-html-inframe-style";
    style.textContent = `.ProseMirror{outline:none;white-space:pre-wrap;word-wrap:break-word;min-height:1em}.ProseMirror p{margin:0}`;
    doc.head?.appendChild(style);
    return () => {
      // Do not remove on unmount if document is already replaced; style lives with its document.
      if (style.parentNode) style.remove();
    };
  }, [isInframe, inframeMount, iframeGeneration]);

  // Generation invalidation: iframe document changes must destroy old EditorView.
  // The view is keyed by inframeMount element identity + iframeGeneration.
  // When generation changes, the effect below tears down the view before mounting a new one.

  // EditorView is mount-owned. Draft text & target tag update through transactions/effects below;
  // recreating this view for each draft tick would lose selection & history.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-only EditorView lifecycle (generation invalidates explicitly)
  useEffect(() => {
    // CE-5 — when an iframe target is provided, mount directly into its
    // actual document flow slot (contract 14 §6.3 Option A: mount onto the targetElement
    // preserving outer tag/id/class/data/aria, width/margins, typography, background/border).
    // Otherwise fall back to the parent-window overlay (interactive mode fallback).
    const mount = inframeMount ?? host.current;
    if (!mount) return;
    // Preserve original innerHTML for cancel restoration when in-frame.
    const originalInner = isInframe ? inframeMount?.innerHTML ?? null : null;
    // For in-frame, the mount element is the authored element itself — keep its tag/id/class/data/aria.
    // ProseMirror will take over its inner content while outer tag and styles remain for flow.
    const initial = parseHtmlToPm(
      wrapped(tag, snapshot.currentText),
      Number(snapshot.originalRevision) || 0,
    );
    const paste = new Plugin({
      key: new PluginKey("htmlSafeBlockPaste"),
      props: {
        handlePaste(view, event) {
          const html = event.clipboardData?.getData("text/html");
          if (!html) return false;
          event.preventDefault();
          const parsed = parseHtmlToPm(wrapped(tag, sanitizeHtmlPasteFragment(html)), 0);
          view.dispatch(view.state.tr.replaceSelection(parsed.slice(0, parsed.content.size)));
          return true;
        },
      },
    });
    const view = new EditorView(mount, {
      state: EditorState.create({
        schema: htmlVisualSchema,
        doc: initial,
        plugins: [
          history(),
          keymap({ "Mod-z": undo, "Mod-y": redo, "Mod-Shift-z": redo }),
          keymap(baseKeymap),
          paste,
        ],
      }),
      dispatchTransaction(transaction) {
        const next = view.state.apply(transaction);
        view.updateState(next);
        toolbarStateChangeRef.current?.(toolbarStateFor(view));
        if (transaction.docChanged)
          drafts.update({
            identity,
            currentText: innerFromDoc(
              (targetTagRef.current ?? snapshot.blockKind).replace(/^html:/, "") || "p",
              next.doc,
            ),
            targetTag: targetTagRef.current,
          });
      },
    });
    trackHtmlProseMirror(1);
    viewRef.current = view;
    toolbarStateChangeRef.current?.(toolbarStateFor(view));
    view.focus();
    return () => {
      view.destroy();
      viewRef.current = null;
      trackHtmlProseMirror(-1);
      // On cancel/discard, restore original DOM if the document is still the same generation.
      // On Done the source commits and the iframe rebuilds from canonical, so restoration is moot.
      if (isInframe && inframeMount && originalInner !== null && inframeMount.isConnected) {
        try {
          // Only restore if editor still owns the mount (not already replaced by rebuild).
          // The destroy already cleared ProseMirror's DOM; put back original for zero-write cancel.
          if (inframeMount.innerHTML !== originalInner) {
            // Check if mount still has ProseMirror artifacts; simplest restore via innerHTML.
            // This preserves outer tag/id/class/data/aria already on the mount element.
            inframeMount.innerHTML = originalInner;
          }
        } catch {
          // Doc may be unmounted; ignore.
        }
      }
    };
  }, [drafts, identity, snapshot.originalRevision, inframeMount, iframeGeneration, isInframe, tag]);

  // A block rename is a draft-only operation until Done. Update the existing PM node in place so
  // its rendered tag/heading level changes immediately without remounting the editor or losing the
  // user's selection/caret. The canonical HTML source is touched only by the registry commit path.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const first = view.state.doc.firstChild;
    const nodeType = visualNodeForTag(tag);
    if (!first || !nodeType) return;
    const attrs = visualAttrsForTag(tag, first.attrs as Record<string, unknown>);
    const sameType = first.type === nodeType;
    const sameHeadingLevel =
      !/^h[1-6]$/.test(tag) || Number(first.attrs.level) === Number(attrs.level);
    if (sameType && sameHeadingLevel) return;
    view.dispatch(view.state.tr.setNodeMarkup(0, nodeType, attrs));
    toolbarStateChangeRef.current?.(toolbarStateFor(view));
  }, [tag]);

  const discard = async () => {
    const result = await drafts.resolve(identity, "view-change", "discard");
    if (result.outcome === "discarded" || result.outcome === "missing") onClose();
  };
  const done = async () => {
    const view = viewRef.current;
    if (view)
      drafts.update({
        identity,
        currentText: innerFromDoc(tag, view.state.doc),
        targetTag: targetTagRef.current,
      });
    const result = await drafts.resolve(identity, "manual-save", "done");
    if (result.outcome === "done") onClose();
    else if (result.outcome === "failed") setError(result.reason);
  };
  const changeBlockType = (nextTag: string) => {
    const view = viewRef.current;
    const currentInner = view ? innerFromDoc(tag, view.state.doc) : snapshot.currentText;
    targetTagRef.current = nextTag;
    drafts.update({ identity, currentText: currentInner, targetTag: nextTag });
  };
  const mark = (name: "strong" | "em" | "code" | "strike") => {
    const view = viewRef.current;
    const type = htmlVisualSchema.marks[name];
    if (view && type) toggleMark(type)(view.state, view.dispatch, view);
  };

  // Selection captured when the "Add link" prompt opens: focusing the prompt input moves DOM
  // focus off the editor, so the range is stored here and applied on submit. The new <a> is a
  // ProseMirror mark that serializes into the block's inner HTML on Done and commits through the
  // normal replaceText transaction — no separate source path, no FragmentSourceMap needed.
  const pendingLinkRange = useRef<{ from: number; to: number } | null>(null);
  const applyLinkMark = (href: string) => {
    const view = viewRef.current;
    const type = htmlVisualSchema.marks.link;
    const range = pendingLinkRange.current;
    pendingLinkRange.current = null;
    if (!view || !type || !range || range.from >= range.to || !href) return;
    view.dispatch(view.state.tr.addMark(range.from, range.to, type.create({ href })));
    view.focus();
  };

  const [prompt, setPrompt] = useState<{
    kind: "link" | "addLink" | "image";
    initial: string;
  } | null>(null);
  const [promptValue, setPromptValue] = useState("");
  const promptInputRef = useRef<HTMLInputElement>(null);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [attributeName, setAttributeName] = useState("");
  const [attributeValue, setAttributeValue] = useState("");
  const attributeNameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (prompt) promptInputRef.current?.focus();
  }, [prompt]);
  useEffect(() => {
    if (propertiesOpen) attributeNameRef.current?.focus();
  }, [propertiesOpen]);
  const openPrompt = (kind: "link" | "addLink" | "image", initial = "") => {
    setPrompt({ kind, initial });
    setPromptValue(initial);
  };
  const requestAddLink = () => {
    const view = viewRef.current;
    if (!view || view.state.selection.empty) {
      setError("Select some text first, then add a link.");
      return;
    }
    const { from, to } = view.state.selection;
    pendingLinkRange.current = { from, to };
    openPrompt("addLink", "https://");
  };
  useImperativeHandle(ref, () => ({
    focus: () => viewRef.current?.focus(),
    changeBlockType,
    toggleMark: mark,
    requestAddLink,
    requestEditLink: (href) => openPrompt("link", href),
    requestReplaceImage: (src) => openPrompt("image", src),
    requestProperties: () => {
      setError(null);
      setAttributeName("");
      setAttributeValue("");
      setPropertiesOpen(true);
    },
    done,
    cancel: discard,
  }));
  const submitPrompt = () => {
    if (!prompt) return;
    if (prompt.kind === "addLink") {
      applyLinkMark(promptValue.trim());
      setPrompt(null);
      return;
    }
    if (!onRichOp) return;
    if (prompt.kind === "link") onRichOp({ kind: "setLink", href: promptValue.trim() });
    else if (prompt.kind === "image") onRichOp({ kind: "imageReplace", src: promptValue.trim() });
    setPrompt(null);
  };
  const submitProperties = () => {
    const name = attributeName.trim().toLowerCase();
    if (!name) {
      setError("Attribute needs a name.");
      return;
    }
    onRichOp?.({ kind: "setAttribute", name, value: attributeValue });
    setPropertiesOpen(false);
  };

  const originalTag = snapshot.blockKind.replace(/^html:/, "").toLowerCase();
  const editorStyle = editorTypographyForTag(tag, originalTag, visualStyle);

  // CE-5 in-frame path: editor lives inside the safe iframe's target element
  // at its document position (spatial continuity, SC-2). Parent only shows
  // prompts/properties chrome; no fixed overlay, no geometry translation.
  if (isInframe) {
    return (
      <>
        <div
          ref={host}
          style={{ display: "none" }}
          aria-hidden="true"
          data-testid="html-safe-block-editor-inframe-placeholder"
        />
        {error && (
          <p role="alert" className="fixed left-1/2 top-2 -translate-x-1/2 rounded bg-panel px-2 py-1 text-xs text-red-300 shadow-xl">
            {error}
          </p>
        )}
        {prompt && (
          <div className="fixed left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-1 rounded border border-copper bg-panel-2 p-1 text-xs shadow-xl">
            <span className="px-1 text-muted">{prompt.kind === "link" || prompt.kind === "addLink" ? "Link URL" : "Image URL"}</span>
            <input
              ref={promptInputRef}
              aria-label={prompt.kind === "link" || prompt.kind === "addLink" ? "Link URL" : "Image URL"}
              value={promptValue}
              onChange={(event) => setPromptValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  submitPrompt();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setPrompt(null);
                }
              }}
              onMouseDown={(event) => event.stopPropagation()}
              className="w-52 rounded border border-line bg-ink px-2 py-1 text-paper outline-none focus:border-copper"
            />
            <button type="button" aria-label="Apply prompt" className="vr-press rounded border border-line px-2 py-1 text-muted hover:text-paper" onMouseDown={(event) => event.preventDefault()} onClick={submitPrompt}>Apply</button>
            <button type="button" aria-label="Cancel prompt" className="vr-press rounded border border-line px-2 py-1 text-muted hover:text-paper" onMouseDown={(event) => event.preventDefault()} onClick={() => setPrompt(null)}>Cancel</button>
          </div>
        )}
        {propertiesOpen && (
          <div
            className="absolute left-0 top-full z-20 mt-1 w-72 rounded border border-copper bg-panel-2 p-2 text-xs shadow-xl"
            role="group"
            aria-label="HTML properties"
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            style={{ position: "fixed", left: "50%", top: "8px", transform: "translateX(-50%)" }}
          >
            <div className="mb-2 text-muted">
              <span className="text-paper">Properties</span>
              <span className="ml-2 font-mono">&lt;{propertiesTag}&gt;</span>
            </div>
            <div className="mb-2 space-y-1" data-testid="html-authored-attributes">
              <div className="text-[10px] uppercase tracking-wide text-muted">Authored attributes</div>
              {propertyAttributes?.length ? (
                propertyAttributes.map((attribute) => (
                  <div key={attribute.name} className="grid grid-cols-[76px_minmax(0,1fr)_42px] items-center gap-1">
                    <span className="truncate font-mono text-muted" title={attribute.name}>{attribute.name}</span>
                    <input
                      aria-label={`Attribute value: ${attribute.name}`}
                      defaultValue={attribute.value}
                      className="min-w-0 rounded border border-line bg-ink px-2 py-1 text-paper outline-none focus:border-copper"
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          onRichOp?.({ kind: "setAttribute", name: attribute.name, value: event.currentTarget.value });
                          setPropertiesOpen(false);
                        }
                      }}
                    />
                    <button
                      type="button"
                      aria-label={`Remove attribute: ${attribute.name}`}
                      className="vr-press rounded border border-line px-1 py-1 text-muted hover:text-paper"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        onRichOp?.({ kind: "removeAttribute", name: attribute.name });
                        setPropertiesOpen(false);
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))
              ) : (
                <div className="text-muted">No authored attributes</div>
              )}
            </div>
            <div className="mb-1 text-[10px] uppercase tracking-wide text-muted">Add attribute</div>
            <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-1.5">
              <label htmlFor="html-property-name-inframe" className="text-muted">Name</label>
              <input
                ref={attributeNameRef}
                id="html-property-name-inframe"
                aria-label="Attribute name"
                value={attributeName}
                onChange={(event) => setAttributeName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    setPropertiesOpen(false);
                  }
                }}
                placeholder="data-label"
                className="min-w-0 rounded border border-line bg-ink px-2 py-1 text-paper outline-none focus:border-copper"
              />
              <label htmlFor="html-property-value-inframe" className="text-muted">Value</label>
              <input
                id="html-property-value-inframe"
                aria-label="Attribute value"
                value={attributeValue}
                onChange={(event) => setAttributeValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submitProperties();
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    setPropertiesOpen(false);
                  }
                }}
                placeholder="value"
                className="min-w-0 rounded border border-line bg-ink px-2 py-1 text-paper outline-none focus:border-copper"
              />
            </div>
            <div className="mt-2 flex justify-end gap-1">
              <button type="button" aria-label="Edit target source" className="vr-press mr-auto rounded border border-line px-2 py-1 text-muted hover:text-paper" onMouseDown={(event) => event.preventDefault()} onClick={() => { setPropertiesOpen(false); void onEditSource?.(); }}>Edit target source</button>
              <button type="button" aria-label="Cancel properties" className="vr-press rounded border border-line px-2 py-1 text-muted hover:text-paper" onMouseDown={(event) => event.preventDefault()} onClick={() => setPropertiesOpen(false)}>Cancel</button>
              <button type="button" aria-label="Apply properties" className="vr-press rounded border border-line px-2 py-1 text-muted hover:text-paper" onMouseDown={(event) => event.preventDefault()} onClick={submitProperties}>Apply</button>
            </div>
          </div>
        )}
      </>
    );
  }

  // Click elsewhere must NOT silently commit: no document-level click handler commits.
  // Only Done commits; Cancel/Escape discard; focus loss is ignored.
  // Overlay fallback only for interactive mode where same-origin not available.
  return (
    <section
      ref={wrapperRef as unknown as RefObject<HTMLDivElement>}
      className="fixed z-30 rounded-sm border border-copper shadow-[0_0_0_2px_rgba(184,112,72,0.22)]"
      data-testid="html-safe-block-editor"
      role="group"
      aria-label="Inline HTML editor"
      style={{
        backgroundColor: resolveOpaqueEditorBackground(visualStyle?.backgroundColor),
        left: Math.max(
          8,
          Math.min(window.innerWidth - Math.max(120, liveGeometry.width) - 8, liveGeometry.left),
        ),
        top: Math.max(
          8,
          Math.min(window.innerHeight - Math.max(32, liveGeometry.height) - 8, liveGeometry.top),
        ),
        width: Math.max(120, liveGeometry.width),
        minHeight: Math.max(32, liveGeometry.height),
      }}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
        if (event.key === "Escape") {
          event.preventDefault();
          if (prompt) setPrompt(null);
          else if (propertiesOpen) setPropertiesOpen(false);
          else void discard();
        }
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div
        ref={host}
        className="min-h-[inherit] [&_.ProseMirror]:min-h-[inherit] [&_.ProseMirror]:outline-none [&_.ProseMirror>*:first-child]:mt-0 [&_.ProseMirror>*:last-child]:mb-0"
        style={editorStyle}
      />
      {error && (
        <p
          role="alert"
          className="absolute left-0 top-full mt-1 rounded bg-panel px-2 py-1 text-xs text-red-300 shadow-xl"
        >
          {error}
        </p>
      )}
      {prompt && (
        <div className="absolute left-0 top-full z-20 mt-1 flex items-center gap-1 rounded border border-copper bg-panel-2 p-1 text-xs shadow-xl">
          <span className="px-1 text-muted">
            {prompt.kind === "link" || prompt.kind === "addLink" ? "Link URL" : "Image URL"}
          </span>
          <input
            ref={promptInputRef}
            aria-label={
              prompt.kind === "link" || prompt.kind === "addLink" ? "Link URL" : "Image URL"
            }
            value={promptValue}
            onChange={(event) => setPromptValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submitPrompt();
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setPrompt(null);
              }
            }}
            onMouseDown={(event) => event.stopPropagation()}
            className="w-52 rounded border border-line bg-ink px-2 py-1 text-paper outline-none focus:border-copper"
          />
          <button
            type="button"
            aria-label="Apply prompt"
            className="vr-press rounded border border-line px-2 py-1 text-muted hover:text-paper"
            onMouseDown={(event) => event.preventDefault()}
            onClick={submitPrompt}
          >
            Apply
          </button>
          <button
            type="button"
            aria-label="Cancel prompt"
            className="vr-press rounded border border-line px-2 py-1 text-muted hover:text-paper"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setPrompt(null)}
          >
            Cancel
          </button>
        </div>
      )}
      {propertiesOpen && (
        <div
          className="absolute left-0 top-full z-20 mt-1 w-72 rounded border border-copper bg-panel-2 p-2 text-xs shadow-xl"
          role="group"
          aria-label="HTML properties"
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="mb-2 text-muted">
            <span className="text-paper">Properties</span>
            <span className="ml-2 font-mono">&lt;{propertiesTag}&gt;</span>
          </div>
          <div className="mb-2 space-y-1" data-testid="html-authored-attributes">
            <div className="text-[10px] uppercase tracking-wide text-muted">
              Authored attributes
            </div>
            {propertyAttributes?.length ? (
              propertyAttributes.map((attribute) => (
                <div
                  key={attribute.name}
                  className="grid grid-cols-[76px_minmax(0,1fr)_42px] items-center gap-1"
                >
                  <span className="truncate font-mono text-muted" title={attribute.name}>
                    {attribute.name}
                  </span>
                  <input
                    aria-label={`Attribute value: ${attribute.name}`}
                    defaultValue={attribute.value}
                    className="min-w-0 rounded border border-line bg-ink px-2 py-1 text-paper outline-none focus:border-copper"
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        onRichOp?.({
                          kind: "setAttribute",
                          name: attribute.name,
                          value: event.currentTarget.value,
                        });
                        setPropertiesOpen(false);
                      }
                    }}
                  />
                  <button
                    type="button"
                    aria-label={`Remove attribute: ${attribute.name}`}
                    className="vr-press rounded border border-line px-1 py-1 text-muted hover:text-paper"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onRichOp?.({ kind: "removeAttribute", name: attribute.name });
                      setPropertiesOpen(false);
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))
            ) : (
              <div className="text-muted">No authored attributes</div>
            )}
          </div>
          <div className="mb-1 text-[10px] uppercase tracking-wide text-muted">Add attribute</div>
          <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-1.5">
            <label htmlFor="html-property-name" className="text-muted">
              Name
            </label>
            <input
              ref={attributeNameRef}
              id="html-property-name"
              aria-label="Attribute name"
              value={attributeName}
              onChange={(event) => setAttributeName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setPropertiesOpen(false);
                }
              }}
              placeholder="data-label"
              className="min-w-0 rounded border border-line bg-ink px-2 py-1 text-paper outline-none focus:border-copper"
            />
            <label htmlFor="html-property-value" className="text-muted">
              Value
            </label>
            <input
              id="html-property-value"
              aria-label="Attribute value"
              value={attributeValue}
              onChange={(event) => setAttributeValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  submitProperties();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setPropertiesOpen(false);
                }
              }}
              placeholder="value"
              className="min-w-0 rounded border border-line bg-ink px-2 py-1 text-paper outline-none focus:border-copper"
            />
          </div>
          <div className="mt-2 flex justify-end gap-1">
            <button
              type="button"
              aria-label="Edit target source"
              className="vr-press mr-auto rounded border border-line px-2 py-1 text-muted hover:text-paper"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setPropertiesOpen(false);
                void onEditSource?.();
              }}
            >
              Edit target source
            </button>
            <button
              type="button"
              aria-label="Cancel properties"
              className="vr-press rounded border border-line px-2 py-1 text-muted hover:text-paper"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setPropertiesOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              aria-label="Apply properties"
              className="vr-press rounded border border-line px-2 py-1 text-muted hover:text-paper"
              onMouseDown={(event) => event.preventDefault()}
              onClick={submitProperties}
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
