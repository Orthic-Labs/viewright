import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";
import { Schema } from "prosemirror-model";
import { EditorState, Plugin, PluginKey, TextSelection } from "prosemirror-state";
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
import { trackHtmlProseMirror } from "./htmlResourceLifecycle";
import {
  htmlTextOffsetFromPoint,
  htmlWordSelectionFromPoint,
  type HtmlInlineStyle,
} from "./sourceMap";
import type { RichBlockOp } from "./htmlOperationPlanner";
import {
  EMPTY_HTML_TEXT_STYLE,
  hasHtmlTextStyle,
  safeHtmlTextStyleValue,
  type HtmlTextStyleAttrs,
  type HtmlTextStyleProperty,
} from "./htmlTextStyle";

// Inline targets already provide their authored outer element. Give their EditorView an inline
// top document so PM does not add a nested same-tag block node. Container targets retain block doc.
const inlineNodes = htmlVisualSchema.spec.nodes.update("doc", {
  ...htmlVisualSchema.spec.nodes.get("doc"),
  content: "inline*",
});
const htmlInlineSchema = new Schema({ nodes: inlineNodes, marks: htmlVisualSchema.spec.marks });

function isInlineTargetTag(tag: string): boolean {
  return tag === "p" || tag === "span" || /^h[1-6]$/.test(tag);
}

function restoreTargetSnapshot(
  target: HTMLElement,
  original: { tagName: string; attributes: Array<[string, string]>; innerHTML: string },
): HTMLElement {
  const restored =
    target.tagName.toLowerCase() === original.tagName
      ? target
      : target.ownerDocument.createElement(original.tagName);
  for (const attribute of Array.from(restored.attributes)) restored.removeAttribute(attribute.name);
  for (const [name, value] of original.attributes) restored.setAttribute(name, value);
  restored.innerHTML = original.innerHTML;
  if (restored !== target) target.replaceWith(restored);
  return restored;
}

function parseInframeInline(inner: string, revision: number) {
  const parsed = parseHtmlToPm(`<p>${sanitizeHtmlForVisual(inner)}</p>`, revision);
  const paragraph = parsed.firstChild;
  return htmlInlineSchema.nodeFromJSON({
    type: "doc",
    attrs: { revision, sourceFrom: -1, sourceTo: -1 },
    content: paragraph?.content.toJSON() ?? [],
  });
}

function serializeInframeInline(doc: ReturnType<typeof parseInframeInline>): string {
  let html = sanitizeHtmlForVisual(serializePmToHtmlFragment(doc));
  // ProseMirror renders overlapping marks as split anchors (e.g. `<a>hello </a><strong><a>world
  // </a></strong>`). Rejoin that transient representation before narrow source surgery so an
  // authored anchor remains one wrapper with its original attributes/quoting supplied by source.
  const splitLink =
    /(<a\b([^>]*)>([\s\S]*?)<\/a>)(<([a-z][\w-]*)>\s*<a\b([^>]*)>([\s\S]*?)<\/a>\s*<\/\5>)/gi;
  const splitLinkWithMark =
    /(<a\b([^>]*)>([\s\S]*?)<\/a>)\s*(<a\b([^>]*)>\s*<([a-z][\w-]*)>([\s\S]*?)<\/\6>\s*<\/a>)/gi;
  let previous = "";
  while (html !== previous) {
    previous = html;
    html = html.replace(
      splitLink,
      (_match, _first, firstAttrs, firstInner, _mark, mark, secondAttrs, secondInner) =>
        firstAttrs.trim() === secondAttrs.trim()
          ? `<a${firstAttrs}>${firstInner}<${mark}>${secondInner}</${mark}></a>`
          : _match,
    );
    html = html.replace(
      splitLinkWithMark,
      (_match, _first, firstAttrs, firstInner, _second, secondAttrs, mark, secondInner) =>
        firstAttrs.trim() === secondAttrs.trim()
          ? `<a${firstAttrs}>${firstInner}<${mark}>${secondInner}</${mark}></a>`
          : _match,
    );
  }
  return html;
}

function syncSelectionFromIframeDom(view: EditorView): boolean {
  const root = view.dom.getRootNode() as Document | ShadowRoot;
  const rootSelection =
    "getSelection" in root && typeof root.getSelection === "function" ? root.getSelection() : null;
  const documentSelection = view.dom.ownerDocument.getSelection();
  const windowSelection = view.dom.ownerDocument.defaultView?.getSelection() ?? null;
  const selection = [rootSelection, documentSelection, windowSelection].find(
    (candidate) =>
      !!candidate?.anchorNode &&
      !!candidate.focusNode &&
      view.dom.contains(candidate.anchorNode) &&
      view.dom.contains(candidate.focusNode),
  );
  if (!selection?.anchorNode || !selection.focusNode) return false;
  try {
    let anchor: number;
    let head: number;
    try {
      anchor = view.posAtDOM(selection.anchorNode, selection.anchorOffset, 1);
      head = view.posAtDOM(selection.focusNode, selection.focusOffset, -1);
    } catch {
      // WKWebView can expose a native selection whose DOM nodes are visible but not accepted by
      // ProseMirror's DOM-position mapper. Text offsets remain stable across inline mark wrappers.
      const textOffset = (node: Node, offset: number) => {
        const range = view.dom.ownerDocument.createRange();
        range.selectNodeContents(view.dom);
        range.setEnd(node, offset);
        return range.toString().length;
      };
      anchor = positionForTextOffset(
        view.state.doc,
        textOffset(selection.anchorNode, selection.anchorOffset),
      );
      head = positionForTextOffset(
        view.state.doc,
        textOffset(selection.focusNode, selection.focusOffset),
      );
    }
    const next = TextSelection.between(
      view.state.doc.resolve(anchor),
      view.state.doc.resolve(head),
    );
    if (!next.eq(view.state.selection)) {
      view.dispatch(view.state.tr.setSelection(next));
      return true;
    }
  } catch {
    // DOM selection can briefly point at a detached node during iframe/host replacement.
  }
  return false;
}

function positionForTextOffset(doc: EditorState["doc"], target: number): number {
  let consumed = 0;
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (found !== null || !node.isText) return found === null;
    const length = node.text?.length ?? 0;
    if (target <= consumed + length) {
      found = pos + Math.max(0, target - consumed);
      return false;
    }
    consumed += length;
    return true;
  });
  return found ?? doc.content.size;
}

function initialTextSelection(
  state: EditorState,
  bookmark: BlockDraftSnapshot["selectionBookmark"],
): TextSelection | null {
  if (!bookmark || typeof bookmark !== "object") return null;
  const value = bookmark as { kind?: unknown; from?: unknown; to?: unknown };
  if (
    value.kind !== "html-text" ||
    typeof value.from !== "number" ||
    typeof value.to !== "number" ||
    value.from < 0 ||
    value.to <= value.from
  )
    return null;
  const from = positionForTextOffset(state.doc, value.from);
  const to = positionForTextOffset(state.doc, value.to);
  if (from >= to) return null;
  return TextSelection.create(state.doc, from, to);
}

// A page with no authored background paints on the browser canvas, which is white in our isolated
// preview. Falling back to the dark app panel makes ordinary black page text unreadable while it is
// edited. Match the preview canvas instead; authored opaque backgrounds are still preserved below.
const OPAQUE_EDITOR_FALLBACK_BG = "rgb(255, 255, 255)";

export type HtmlEditorToolbarState = {
  canAddLink: boolean;
  marks: Record<
    "strong" | "em" | "code" | "strike" | "underline",
    { active: boolean; enabled: boolean }
  >;
  textStyle: Record<
    HtmlTextStyleProperty,
    { value: string | null; mixed: boolean; enabled: boolean }
  >;
};

function toolbarStateFor(view: EditorView): HtmlEditorToolbarState {
  const state = view.state;
  const marks = state.storedMarks ?? state.selection.$from.marks();
  const stateForMark = (name: "strong" | "em" | "code" | "strike" | "underline") => {
    const type = state.schema.marks[name];
    return {
      active: !!type?.isInSet(marks),
      enabled: !!type && toggleMark(type)(state),
    };
  };
  const styleType = state.schema.marks.textStyle;
  const stateForStyle = (property: HtmlTextStyleProperty) => {
    const values = new Set<string | null>();
    if (state.selection.empty) {
      const mark = styleType?.isInSet(marks);
      values.add((mark?.attrs[property] as string | null | undefined) ?? null);
    } else {
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node) => {
        if (!node.isText) return;
        const mark = styleType?.isInSet(node.marks);
        values.add((mark?.attrs[property] as string | null | undefined) ?? null);
      });
    }
    return {
      value: values.size === 1 ? ([...values][0] ?? null) : null,
      mixed: values.size > 1,
      enabled: !!styleType,
    };
  };
  return {
    canAddLink: !state.selection.empty,
    marks: {
      strong: stateForMark("strong"),
      em: stateForMark("em"),
      code: stateForMark("code"),
      strike: stateForMark("strike"),
      underline: stateForMark("underline"),
    },
    textStyle: {
      fontFamily: stateForStyle("fontFamily"),
      fontSize: stateForStyle("fontSize"),
      color: stateForStyle("color"),
      backgroundColor: stateForStyle("backgroundColor"),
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

// Improvement #4 (markdown input rules): typing a markdown block-start marker followed by a
// space transforms the block the same way the block-type dropdown does — a tag rename over the
// same `changeBlockType` path, never a private mutation. Scope is deliberately limited to
// transforms `changeBlockType` already supports (RENAMEABLE_TAGS): heading levels, blockquote,
// and code. List markers are not included: turning a `<p>` into `<ul><li>` is a structural
// reshape (new wrapper + list item), not a tag rename, and the single-block editor has no
// planner op for that yet — forcing it here would mean a private splice outside
// `commitHtmlMutation`, which the source-patch invariant forbids.
const HTML_MARKDOWN_HEADING_RULE = /^(#{1,6})$/;
const HTML_MARKDOWN_BLOCKQUOTE_RULE = /^>$/;
const HTML_MARKDOWN_CODE_FENCE_RULE = /^```$/;

/**
 * Pure trigger-detection for the markdown input rules. `currentTag` gates eligibility (only a
 * plain paragraph transforms; a block that already declares h1-h6/blockquote/pre does not
 * re-trigger), and `textBeforeCaret` is the block-local text already typed before the
 * just-pressed space. Exported standalone so the decision logic is unit-testable without
 * driving a real contentEditable `beforeinput` event through jsdom.
 */
export function resolveMarkdownBlockRule(currentTag: string, textBeforeCaret: string): string | null {
  if (currentTag !== "p") return null;
  const heading = textBeforeCaret.match(HTML_MARKDOWN_HEADING_RULE);
  if (heading) return `h${heading[1].length}`;
  if (HTML_MARKDOWN_BLOCKQUOTE_RULE.test(textBeforeCaret)) return "blockquote";
  if (HTML_MARKDOWN_CODE_FENCE_RULE.test(textBeforeCaret)) return "pre";
  return null;
}

function markdownBlockRulesPlugin(
  tagRef: { current: string },
  applyBlockTypeRef: { current: (nextTag: string) => void },
) {
  return new Plugin({
    key: new PluginKey("htmlSafeBlockMarkdownRules"),
    props: {
      handleTextInput(view, from, to, text) {
        if (text !== " ") return false;
        const $from = view.state.doc.resolve(from);
        const before = $from.parent.textBetween(0, $from.parentOffset);
        const nextTag = resolveMarkdownBlockRule(tagRef.current, before);
        if (!nextTag) return false;
        const markerStart = from - before.length;
        view.dispatch(view.state.tr.delete(markerStart, to));
        applyBlockTypeRef.current(nextTag);
        return true;
      },
    },
  });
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
  toggleMark: (name: "strong" | "em" | "code" | "strike" | "underline") => void;
  /** Set or clear one safe inline CSS property without changing other text-style properties. */
  applyTextStyle: (property: HtmlTextStyleProperty, value: string | null) => void;
  /** Open the add-link prompt for the current selection; errors if it is empty. */
  requestAddLink: () => void;
  /** Open the edit-link prompt prefilled with the given href. */
  requestEditLink: (href: string) => void;
  /** Open the replace-image prompt prefilled with the given src. */
  requestReplaceImage: (src: string) => void;
  /** Open the image-insert prompt for this block. */
  requestInsertImage: () => void;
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
    backgroundColor: resolveOpaqueEditorBackground(visualStyle?.backgroundColor),
    textAlign: visualStyle?.textAlign as CSSProperties["textAlign"],
    padding: visualStyle?.padding,
  };
}

export function HtmlSafeBlockEditor({
  ref,
  identity,
  snapshot,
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
  onIframeTargetChange,
}: {
  /** Parent-facing session controls (the rich-edit session seam). */
  ref?: Ref<HtmlSafeBlockEditorHandle>;
  identity: BlockDraftIdentity;
  snapshot: BlockDraftSnapshot;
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
  /** CE-5 in-flow mount: transient editor mounts inside Safe iframe's target element. */
  iframeTarget?: HTMLElement | null;
  /** CE-5 in-flow mount. When absent, editor uses its standalone test/document seam. */
  mountMode?: "inframe";
  /** Monotonic iframe document generation. Changes destroy the old EditorView so a stale controller never dispatches into a replacement document. */
  iframeGeneration?: string | number;
  /** Reports an outer target replacement back to HtmlDocument without remounting EditorView. */
  onIframeTargetChange?: (target: HTMLElement) => void;
}) {
  const drafts = useBlockDrafts();
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toolbarStateChangeRef = useRef(onToolbarStateChange);
  toolbarStateChangeRef.current = onToolbarStateChange;
  const tag = (snapshot.targetTag ?? snapshot.blockKind).replace(/^html:/, "") || "p";
  const currentTagRef = useRef(tag);
  currentTagRef.current = tag;
  // Improvement #4: latest changeBlockType closure, read by the markdown input-rules plugin
  // (built once per mount effect run) so it always dispatches through the current render's path.
  const changeBlockTypeRef = useRef<(nextTag: string) => void>(() => {});
  const mountedTagRef = useRef(tag);
  const mountedElementRef = useRef<HTMLElement | null>(null);
  const [mountVersion, setMountVersion] = useState(0);
  const propertiesTag = propertyTargetTag ?? tag;
  const snapshotCurrentTextRef = useRef(snapshot.currentText);
  snapshotCurrentTextRef.current = snapshot.currentText;
  const snapshotBlockKindRef = useRef(snapshot.blockKind);
  snapshotBlockKindRef.current = snapshot.blockKind;
  const targetTagRef = useRef<string | undefined>(snapshot.targetTag);
  targetTagRef.current = snapshot.targetTag;
  const targetElementRef = useRef<HTMLElement | null>(null);
  const targetGenerationRef = useRef<string | number | undefined>(iframeGeneration);
  const lifecycleGenerationRef = useRef<string | number | undefined>(iframeGeneration);
  lifecycleGenerationRef.current = iframeGeneration;
  const originalTargetRef = useRef<{
    tagName: string;
    attributes: Array<[string, string]>;
    innerHTML: string;
  } | null>(null);
  const onIframeTargetChangeRef = useRef(onIframeTargetChange);
  onIframeTargetChangeRef.current = onIframeTargetChange;

  const inframeMount = mountMode === "inframe" && iframeTarget ? iframeTarget : null;
  const isInframe = !!inframeMount;
  // Standalone unit callers may omit mountMode; keep that seam flow-mounted for focused editor
  // tests. Production HtmlDocument always passes mountMode="inframe" and never reaches this path.
  const isStandalone = mountMode === undefined;

  // Target replacement (heading rename or iframe rebuild) must not remount the editor. Keep current
  // DOM identity in a ref; detached old targets are replaced by HtmlDocument's fresh resolution.
  if (isInframe && inframeMount) {
    if (
      targetGenerationRef.current !== iframeGeneration ||
      !targetElementRef.current ||
      !targetElementRef.current.isConnected
    ) {
      targetGenerationRef.current = iframeGeneration;
      targetElementRef.current = inframeMount;
      originalTargetRef.current = null;
    }
    if (!originalTargetRef.current) {
      originalTargetRef.current = {
        tagName: inframeMount.tagName.toLowerCase(),
        attributes: Array.from(inframeMount.attributes).map((attribute) => [
          attribute.name,
          attribute.value,
        ]),
        innerHTML: inframeMount.innerHTML,
      };
    }
  }

  // Inject minimal editor CSS into the iframe document when in-frame so
  // ProseMirror's contentEditable area is visible without relying on parent CSS.
  // iframeGeneration intentionally invalidates the style when Safe iframe DOM is replaced.
  // biome-ignore lint/correctness/useExhaustiveDependencies: generation is an explicit iframe lifecycle key
  useEffect(() => {
    // mountVersion is an explicit remount signal after authored root tag replacement.
    void mountVersion;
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

  // Generation invalidation: iframe document changes destroy old EditorView. A same-generation
  // heading rename replaces the authored host, then this effect remounts the same EditorState so
  // local history/selection survive the tag change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mountVersion intentionally retriggers root remount after tag replacement
  useEffect(() => {
    // CE-5 — when an iframe target is provided, mount directly into its
    // actual document flow slot (contract 14 §6.3 Option A: mount onto the targetElement
    // preserving outer tag/id/class/data/aria, width/margins, typography, background/border).
    const mount = targetElementRef.current ?? inframeMount ?? (isStandalone ? host.current : null);
    if (!mount) return;
    if (isInframe) {
      Object.assign(
        mount.style,
        editorTypographyForTag(
          tag,
          snapshotBlockKindRef.current.replace(/^html:/, "").toLowerCase(),
          visualStyle,
        ),
      );
    }
    const priorView = viewRef.current;
    const mountedTag = mountedTagRef.current;
    if (priorView && isInframe && mountedElementRef.current === mount) return;
    const preservedState =
      priorView && isInframe && mountedElementRef.current !== mount ? priorView.state : null;
    if (priorView && preservedState) {
      priorView.destroy();
      viewRef.current = null;
      mountedElementRef.current = null;
      trackHtmlProseMirror(-1);
    }
    // Inline in-frame targets use a fragment doc; container targets keep block semantics.
    const inlineFragment = isInframe && isInlineTargetTag(tag);
    const editorSchema = inlineFragment ? htmlInlineSchema : htmlVisualSchema;
    const initial = inlineFragment
      ? parseInframeInline(snapshotCurrentTextRef.current, Number(snapshot.originalRevision) || 0)
      : parseHtmlToPm(
          wrapped(tag, snapshotCurrentTextRef.current),
          Number(snapshot.originalRevision) || 0,
        );
    const markdownRules = markdownBlockRulesPlugin(currentTagRef, changeBlockTypeRef);
    const paste = new Plugin({
      key: new PluginKey("htmlSafeBlockPaste"),
      props: {
        handlePaste(view, event) {
          const html = event.clipboardData?.getData("text/html");
          if (!html) return false;
          event.preventDefault();
          const pasted = sanitizeHtmlPasteFragment(html);
          const parsed = inlineFragment
            ? parseInframeInline(pasted, 0)
            : parseHtmlToPm(wrapped(tag, pasted), 0);
          view.dispatch(view.state.tr.replaceSelection(parsed.slice(0, parsed.content.size)));
          return true;
        },
      },
    });
    const nextState =
      preservedState && preservedState.schema === editorSchema
        ? preservedState
        : EditorState.create({
            schema: editorSchema,
            doc: initial,
            plugins: [
              history(),
              keymap({ "Mod-z": undo, "Mod-y": redo, "Mod-Shift-z": redo }),
              keymap(baseKeymap),
              markdownRules,
              paste,
            ],
          });
    const view = new EditorView(
      { mount },
      {
        state: nextState,
        dispatchTransaction(transaction) {
          if (view.isDestroyed) return;
          const next = view.state.apply(transaction);
          view.updateState(next);
          toolbarStateChangeRef.current?.(toolbarStateFor(view));
          if (transaction.docChanged)
            drafts.update({
              identity,
              currentText: inlineFragment
                ? serializeInframeInline(next.doc as ReturnType<typeof parseInframeInline>)
                : innerFromDoc(
                    (targetTagRef.current ?? snapshotBlockKindRef.current).replace(/^html:/, "") ||
                      "p",
                    next.doc,
                  ),
              targetTag: targetTagRef.current,
            });
        },
      },
    );
    trackHtmlProseMirror(1);
    viewRef.current = view;
    mountedElementRef.current = mount;
    mountedTagRef.current = tag;
    if (!preservedState) {
      const selected = initialTextSelection(view.state, snapshot.selectionBookmark);
      if (selected) view.dispatch(view.state.tr.setSelection(selected));
    }
    toolbarStateChangeRef.current?.(toolbarStateFor(view));
    const onSelectionChange = () => {
      if (viewRef.current !== view) return;
      syncSelectionFromIframeDom(view);
      toolbarStateChangeRef.current?.(toolbarStateFor(view));
    };
    mount.ownerDocument.addEventListener("selectionchange", onSelectionChange);
    let pointerAnchor: number | null = null;
    const applyPointerSelection = (anchor: number, head: number) => {
      const next = TextSelection.between(
        view.state.doc.resolve(positionForTextOffset(view.state.doc, anchor)),
        view.state.doc.resolve(positionForTextOffset(view.state.doc, head)),
      );
      if (!next.eq(view.state.selection)) view.dispatch(view.state.tr.setSelection(next));
      toolbarStateChangeRef.current?.(toolbarStateFor(view));
    };
    const onPointerDown = (event: MouseEvent) => {
      pointerAnchor = htmlTextOffsetFromPoint(view.dom, event.clientX, event.clientY) ?? null;
    };
    const onPointerUp = (event: MouseEvent) => {
      const anchor = pointerAnchor;
      pointerAnchor = null;
      const head = htmlTextOffsetFromPoint(view.dom, event.clientX, event.clientY);
      if (anchor === null || head === undefined || anchor === head) return;
      applyPointerSelection(anchor, head);
    };
    const onDoubleClick = (event: MouseEvent) => {
      const word = htmlWordSelectionFromPoint(view.dom, event.clientX, event.clientY);
      if (word) applyPointerSelection(word.from, word.to);
    };
    view.dom.addEventListener("mousedown", onPointerDown, true);
    view.dom.addEventListener("mouseup", onPointerUp, true);
    view.dom.addEventListener("dblclick", onDoubleClick, true);
    view.focus();
    if (preservedState && !preservedState.selection.empty) {
      view.dispatch(view.state.tr.setSelection(preservedState.selection));
    }
    return () => {
      mount.ownerDocument.removeEventListener("selectionchange", onSelectionChange);
      view.dom.removeEventListener("mousedown", onPointerDown, true);
      view.dom.removeEventListener("mouseup", onPointerUp, true);
      view.dom.removeEventListener("dblclick", onDoubleClick, true);
      if (currentTagRef.current !== mountedTag) return;
      // Parent target replacement in same iframe generation keeps current view alive. A changed
      // generation still destroys old view even when fresh target has already been resolved.
      if (
        isInframe &&
        lifecycleGenerationRef.current === iframeGeneration &&
        targetElementRef.current !== mount
      ) {
        return;
      }
      view.destroy();
      viewRef.current = null;
      if (mountedElementRef.current === mount) mountedElementRef.current = null;
      trackHtmlProseMirror(-1);
      // On cancel/discard, restore original DOM if document is still same generation. On Done the
      // source commits & iframe rebuilds from canonical, so restoration is moot.
      const original = originalTargetRef.current;
      const currentTarget = targetElementRef.current;
      if (isInframe && original && currentTarget?.isConnected) {
        try {
          const restored = restoreTargetSnapshot(currentTarget, original);
          targetElementRef.current = restored;
          if (restored !== currentTarget) onIframeTargetChangeRef.current?.(restored);
        } catch {
          // Doc may be unmounted; ignore.
        }
      }
    };
  }, [
    drafts,
    identity,
    snapshot.originalRevision,
    tag,
    mountVersion,
    inframeMount,
    iframeGeneration,
    isInframe,
    isStandalone,
    visualStyle,
  ]);

  // A dependency change during heading replacement intentionally leaves old lifecycle cleanup
  // pending until replacement view mounts. Component unmount still needs unconditional teardown.
  useEffect(() => {
    return () => {
      const view = viewRef.current;
      if (!view) return;
      view.destroy();
      viewRef.current = null;
      mountedElementRef.current = null;
      trackHtmlProseMirror(-1);
      const original = originalTargetRef.current;
      const currentTarget = targetElementRef.current;
      if (isInframe && original && currentTarget?.isConnected) {
        try {
          const restored = restoreTargetSnapshot(currentTarget, original);
          targetElementRef.current = restored;
          if (restored !== currentTarget) onIframeTargetChangeRef.current?.(restored);
        } catch {
          // Doc may be unmounted; ignore.
        }
      }
    };
    // This effect is deliberately mount-scoped: refs hold current view/target across replacements.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInframe]);

  // A block rename is a draft-only operation until Done. Update the existing PM node in place so
  // its rendered tag/heading level changes immediately without remounting the editor or losing the
  // user's selection/caret. The canonical HTML source is touched only by the registry commit path.
  useEffect(() => {
    const view = viewRef.current;
    if (isInframe) {
      const current = targetElementRef.current;
      if (!current || current.tagName.toLowerCase() === tag) return;
      const replacement = current.ownerDocument.createElement(tag);
      const original = originalTargetRef.current;
      if (original) {
        for (const [name, value] of original.attributes) replacement.setAttribute(name, value);
      } else {
        for (const attribute of Array.from(current.attributes)) {
          replacement.setAttribute(attribute.name, attribute.value);
        }
      }
      current.replaceWith(replacement);
      targetElementRef.current = replacement;
      onIframeTargetChangeRef.current?.(replacement);
      // EditorView cannot change its mounted root tag. The lifecycle effect remounts the same
      // EditorState on this replacement, preserving history & logical selection.
      setMountVersion((version) => version + 1);
      return;
    }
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
  }, [isInframe, tag]);

  const discard = async () => {
    const result = await drafts.resolve(identity, "view-change", "discard");
    if (result.outcome === "discarded" || result.outcome === "missing") onClose();
  };
  const done = async () => {
    const view = viewRef.current;
    if (view)
      drafts.update({
        identity,
        currentText: isInlineTargetTag(tag)
          ? serializeInframeInline(view.state.doc as ReturnType<typeof parseInframeInline>)
          : innerFromDoc(tag, view.state.doc),
        targetTag: targetTagRef.current,
      });
    const result = await drafts.resolve(identity, "manual-save", "done");
    if (result.outcome === "done") onClose();
    else if (result.outcome === "failed") setError(result.reason);
  };
  const changeBlockType = (nextTag: string) => {
    const view = viewRef.current;
    const currentInner = view
      ? isInframe && isInlineTargetTag(tag)
        ? serializeInframeInline(view.state.doc as ReturnType<typeof parseInframeInline>)
        : innerFromDoc(tag, view.state.doc)
      : snapshot.currentText;
    targetTagRef.current = nextTag;
    drafts.update({ identity, currentText: currentInner, targetTag: nextTag });
  };
  changeBlockTypeRef.current = changeBlockType;
  const mark = (name: "strong" | "em" | "code" | "strike" | "underline") => {
    const view = viewRef.current;
    const type = view?.state.schema.marks[name];
    if (view) {
      syncSelectionFromIframeDom(view);
    }
    if (view && type) {
      toggleMark(type)(view.state, view.dispatch, view);
    }
  };
  const applyTextStyle = (property: HtmlTextStyleProperty, rawValue: string | null) => {
    const view = viewRef.current;
    const type = view?.state.schema.marks.textStyle;
    if (!view || !type) return;
    syncSelectionFromIframeDom(view);
    const value = safeHtmlTextStyleValue(property, rawValue);
    const { from, to, empty } = view.state.selection;
    let tr = view.state.tr;
    if (empty) {
      const marks = view.state.storedMarks ?? view.state.selection.$from.marks();
      const existing = type.isInSet(marks);
      const attrs: HtmlTextStyleAttrs = {
        ...EMPTY_HTML_TEXT_STYLE,
        ...(existing?.attrs as Partial<HtmlTextStyleAttrs> | undefined),
        [property]: value,
      };
      tr = tr.removeStoredMark(type);
      if (hasHtmlTextStyle(attrs)) tr = tr.addStoredMark(type.create(attrs));
    } else {
      view.state.doc.nodesBetween(from, to, (node, pos) => {
        if (!node.isText) return;
        const segmentFrom = Math.max(from, pos);
        const segmentTo = Math.min(to, pos + node.nodeSize);
        if (segmentFrom >= segmentTo) return;
        const existing = type.isInSet(node.marks);
        const attrs: HtmlTextStyleAttrs = {
          ...EMPTY_HTML_TEXT_STYLE,
          ...(existing?.attrs as Partial<HtmlTextStyleAttrs> | undefined),
          [property]: value,
        };
        tr = tr.removeMark(segmentFrom, segmentTo, type);
        if (hasHtmlTextStyle(attrs)) tr = tr.addMark(segmentFrom, segmentTo, type.create(attrs));
      });
    }
    view.dispatch(tr);
    view.focus();
    toolbarStateChangeRef.current?.(toolbarStateFor(view));
  };

  // Selection captured when the "Add link" prompt opens: focusing the prompt input moves DOM
  // focus off the editor, so the range is stored here and applied on submit. The new <a> is a
  // ProseMirror mark that serializes into the block's inner HTML on Done and commits through the
  // normal replaceText transaction — no separate source path, no FragmentSourceMap needed.
  const pendingLinkRange = useRef<{ from: number; to: number } | null>(null);
  const applyLinkMark = (href: string) => {
    const view = viewRef.current;
    const type = view?.state.schema.marks.link;
    const range = pendingLinkRange.current;
    pendingLinkRange.current = null;
    if (!view || !type || !range || range.from >= range.to || !href) return;
    view.dispatch(view.state.tr.addMark(range.from, range.to, type.create({ href })));
    view.focus();
  };

  const [prompt, setPrompt] = useState<{
    kind: "link" | "addLink" | "image" | "imageInsert";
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
  const openPrompt = (kind: "link" | "addLink" | "image" | "imageInsert", initial = "") => {
    setPrompt({ kind, initial });
    setPromptValue(initial);
  };
  const requestAddLink = () => {
    const view = viewRef.current;
    if (view) syncSelectionFromIframeDom(view);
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
    applyTextStyle,
    requestAddLink,
    requestEditLink: (href) => openPrompt("link", href),
    requestReplaceImage: (src) => openPrompt("image", src),
    requestInsertImage: () => openPrompt("imageInsert", ""),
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
    else if (prompt.kind === "imageInsert")
      onRichOp({ kind: "imageInsert", src: promptValue.trim(), position: "end" });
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
          <p
            role="alert"
            className="absolute left-1/2 top-2 z-20 -translate-x-1/2 rounded bg-panel px-2 py-1 text-xs text-red-300 shadow-xl"
          >
            {error}
          </p>
        )}
        {prompt && (
          <div
            className="absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-1 rounded border border-copper bg-panel-2 p-1 text-xs shadow-xl"
            data-testid="html-rich-edit-prompt"
          >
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
            className="absolute left-1/2 top-2 z-20 w-72 -translate-x-1/2 rounded border border-copper bg-panel-2 p-2 text-xs shadow-xl"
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
              <label htmlFor="html-property-name-inframe" className="text-muted">
                Name
              </label>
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
              <label htmlFor="html-property-value-inframe" className="text-muted">
                Value
              </label>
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
      </>
    );
  }

  // A Safe target may briefly be unresolved while iframe DOM is loading. Do not mount any parent
  // overlay during that gap; render only after in-frame target resolution.
  if (!isInframe && !isStandalone) return null;

  // Click elsewhere must NOT silently commit: no document-level click handler commits.
  // Only Done commits; Cancel/Escape discard; focus loss is ignored.
  // Standalone test seam only; production always mounts in Safe iframe flow.
  return (
    <section
      className="relative rounded-sm border border-copper shadow-[0_0_0_2px_rgba(184,112,72,0.22)]"
      data-testid="html-safe-block-editor"
      role="group"
      aria-label="Inline HTML editor"
      style={editorStyle}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
        if (event.key === "Escape") {
          event.preventDefault();
          if (prompt) setPrompt(null);
          else if (propertiesOpen) setPropertiesOpen(false);
          else void discard();
        } else if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
          // Sanctioned "minus drag-and-drop" reorder shortcut; the editor owns Alt+arrow
          // while a block session is open. Delegates to the same onRichOp path the
          // toolbar's Move up/down buttons use — no separate mutation authority.
          event.preventDefault();
          onRichOp?.({ kind: event.key === "ArrowUp" ? "moveUp" : "moveDown" });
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
