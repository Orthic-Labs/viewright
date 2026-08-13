import { useEffect, useRef, useCallback, useState } from "react";
import {
  EditorState,
  NodeSelection,
  TextSelection,
  type Transaction,
  Plugin,
  PluginKey,
} from "prosemirror-state";
import { Fragment, type Node as PmNode } from "prosemirror-model";
import { EditorView } from "prosemirror-view";
import { history, undo, redo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { baseKeymap } from "prosemirror-commands";
import { dropCursor } from "prosemirror-dropcursor";
import DOMPurify from "dompurify";
import { htmlVisualSchema, parseHtmlToPm, bodyHtmlFromSource } from "./htmlPmParse";
import { serializePmToHtmlFragment } from "./htmlPmSerialize";
import { buildHtmlShellInfo } from "./sourceMap";
import {
  applyHtmlRawIslandPatch,
  createHtmlPatchForDoc,
  tryApplyHtmlPatchWithRevision,
  StaleRevisionError,
} from "./htmlSourcePatch";
import { sanitizeHtmlPasteFragment } from "./htmlVisualSanitize";
import { getVisualEligibility } from "./htmlVisualEligibility";
import { isAllowedVisualHref, isAllowedVisualImageSource } from "./htmlVisualSanitize";
import { HtmlVisualRawIsland } from "./HtmlVisualRawIsland";
import type { HtmlInspectTarget } from "./sourceMap";
import { readRelativeAsset } from "../../state/tauriBridge";
import {
  bytesToBase64,
  captureVisualInsertion,
  resolveVisualInsertion,
} from "./htmlVisualTransactions";

interface Props {
  source: string;
  revision: number;
  docPath?: string;
  initialTarget?: HtmlInspectTarget;
  onOpenLink?: (href: string) => void;
  onChange: (newSource: string, newRevision: number) => void;
  onEligibilityChange?: (eligible: boolean, reason?: string) => void;
}

type VisualSelectionContext =
  | { kind: "link"; from: number; to: number; href: string; title: string }
  | { kind: "image"; pos: number; attrs: { src: string; alt: string; title: string } }
  | {
      kind: "table";
      tablePos: number;
      sectionIndex: number;
      rowIndex: number;
      colIndex: number;
      canChangeColumns: boolean;
    }
  | null;

function selectionContext(view: EditorView): VisualSelectionContext {
  const { state } = view;
  const { selection } = state;
  const linkType = state.schema.marks.link;
  let linkMark = selection.$from.marks().find((mark) => mark.type === linkType);
  let from = selection.from;
  let to = selection.to;
  if (!selection.empty && !state.doc.rangeHasMark(from, to, linkType)) linkMark = undefined;
  if (linkMark && selection.empty) {
    while (from > 0 && state.doc.rangeHasMark(from - 1, from, linkType)) from -= 1;
    while (to < state.doc.content.size && state.doc.rangeHasMark(to, to + 1, linkType)) to += 1;
  }
  if (linkMark && to > from) {
    return {
      kind: "link",
      from,
      to,
      href: String(linkMark.attrs.href ?? ""),
      title: String(linkMark.attrs.title ?? ""),
    };
  }

  const selectedNode = selection instanceof NodeSelection ? selection.node : null;
  const imageNode =
    selectedNode?.type.name === "image"
      ? selectedNode
      : state.doc.nodeAt(selection.from)?.type.name === "image"
        ? state.doc.nodeAt(selection.from)
        : null;
  if (imageNode) {
    return {
      kind: "image",
      pos: selection.from,
      attrs: {
        src: String(imageNode.attrs.src ?? ""),
        alt: String(imageNode.attrs.alt ?? ""),
        title: String(imageNode.attrs.title ?? ""),
      },
    };
  }

  const $from = selection.$from;
  let tableDepth = -1;
  let rowDepth = -1;
  let sectionDepth = -1;
  let cellDepth = -1;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const name = $from.node(depth).type.name;
    if (name === "table" && tableDepth < 0) tableDepth = depth;
    if (name === "table_row" && rowDepth < 0) rowDepth = depth;
    if (["table_head", "table_body", "table_foot"].includes(name) && sectionDepth < 0)
      sectionDepth = depth;
    if (["table_cell", "table_header"].includes(name) && cellDepth < 0) cellDepth = depth;
  }
  if (tableDepth > 0 && rowDepth > 0 && sectionDepth > 0 && cellDepth > 0) {
    const table = $from.node(tableDepth);
    const section = $from.node(sectionDepth);
    const row = $from.node(rowDepth);
    const spansAreSimple = (() => {
      let simple = true;
      table.descendants((node) => {
        if (
          (node.type.name === "table_cell" || node.type.name === "table_header") &&
          (Number(node.attrs.colspan ?? 1) !== 1 || Number(node.attrs.rowspan ?? 1) !== 1)
        )
          simple = false;
        return simple;
      });
      return simple;
    })();
    return {
      kind: "table",
      tablePos: $from.before(tableDepth),
      sectionIndex: $from.index(tableDepth),
      rowIndex: $from.index(sectionDepth),
      colIndex: $from.index(rowDepth),
      canChangeColumns: spansAreSimple && section.childCount > 0 && row.childCount > 0,
    };
  }
  return null;
}

function createHtmlImageNodeView(node: PmNode, docPath: string | undefined) {
  const image = document.createElement("img");
  image.className = "max-w-full";
  image.draggable = true;
  let request = 0;
  const update = (next: PmNode) => {
    image.alt = String(next.attrs.alt ?? "");
    image.title = String(next.attrs.title ?? "");
    const src = String(next.attrs.src ?? "");
    image.dataset.vrLocalSrc = src;
    const current = ++request;
    if (src.startsWith("data:")) {
      image.src = src;
      return;
    }
    image.removeAttribute("src");
    if (!docPath || !src || !isAllowedVisualImageSource(src)) return;
    void readRelativeAsset(docPath, src).then((asset) => {
      if (current === request && asset) image.src = `data:${asset.mime};base64,${asset.base64}`;
    });
  };
  update(node);
  return {
    dom: image,
    update(next: PmNode) {
      if (next.type !== node.type) return false;
      node = next;
      update(next);
      return true;
    },
    destroy() {
      request += 1;
    },
  };
}

function currentTableCellPosition(view: EditorView): number | null {
  const $from = view.state.selection.$from;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if (["table_cell", "table_header"].includes($from.node(depth).type.name))
      return $from.before(depth);
  }
  return null;
}

function _isVisualPaste(e: ClipboardEvent): boolean {
  return !!e.clipboardData?.getData("text/html");
}
void _isVisualPaste;

/**
 * HtmlVisualEditor — ProseMirror visual editor for H1 fully eligible documents.
 * - Shell is locked and never projected into editor DOM (preserved via sourceMap bodyInner).
 * - Sanitizes every parse/paste via DOMPurify+policy.
 * - Visual never fetches remote (remote src stripped in projection).
 * - Image insertion via transactional asset service (reuses markdown asset Rust commands for H1).
 * - No-op zero mutation, text edit patches exact range (via htmlSourcePatch), reparse canonical after each transaction, reject stale revision.
 */
export function HtmlVisualEditor({
  source,
  revision,
  docPath,
  initialTarget,
  onOpenLink,
  onChange,
  onEligibilityChange,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorHostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const sourceRef = useRef(source);
  const revisionRef = useRef(revision);
  const prevDocRef = useRef<ReturnType<typeof parseHtmlToPm> | null>(null);
  const [rawIsland, setRawIsland] = useState<{
    raw: string;
    reason: string;
    range: { start: number; end: number };
    position: { left: number; top: number };
  } | null>(null);
  const [context, setContext] = useState<VisualSelectionContext>(null);
  const [linkHref, setLinkHref] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [imageSrc, setImageSrc] = useState("");
  const [imageAlt, setImageAlt] = useState("");

  useEffect(() => {
    if (context?.kind === "link") {
      setLinkHref(context.href);
      setLinkTitle(context.title);
    }
    if (context?.kind === "image") {
      setImageSrc(context.attrs.src);
      setImageAlt(context.attrs.alt);
    }
  }, [context]);

  sourceRef.current = source;
  // Parent's visual revision can lag one render behind a local transaction. Never roll back
  // transaction fencing to that older prop value; doc identity resets it in the mount effect.
  if (revision > revisionRef.current) revisionRef.current = revision;

  // Eligibility check: inform parent if source becomes ineligible (H1 vs shell)
  useEffect(() => {
    if (!onEligibilityChange) return;
    const { eligible, reason } = getVisualEligibility(source);
    onEligibilityChange(eligible, reason);
  }, [source, onEligibilityChange]);

  const handleTransaction = useCallback(
    (tr: Transaction): boolean => {
      const view = viewRef.current;
      if (!view) return false;
      const oldState = view.state;
      const newState = oldState.apply(tr);
      if (!tr.docChanged) {
        view.updateState(newState);
        setContext(selectionContext(view));
        return true;
      }
      const prevDoc =
        prevDocRef.current ??
        parseHtmlToPm(bodyHtmlFromSource(sourceRef.current), revisionRef.current);
      const nextDoc = newState.doc;
      // No-op guard: if structure+content sanitized equal, skip patch
      const prevBodyInner = bodyHtmlFromSource(sourceRef.current);
      const nextBodyInner = serializePmToHtmlFragment(nextDoc);
      // Compare sanitized canonical for no-op
      try {
        const sanitizedPrev = DOMPurify.sanitize(prevBodyInner) as unknown as string;
        const sanitizedNext = DOMPurify.sanitize(nextBodyInner) as unknown as string;
        if (sanitizedPrev === sanitizedNext && prevBodyInner.trim() === nextBodyInner.trim()) {
          // Still check if doc eq
          if (prevDoc.eq(nextDoc)) {
            view.updateState(newState);
            setContext(selectionContext(view));
            return true;
          }
        }
      } catch {
        // ignore
      }
      const shell = buildHtmlShellInfo(sourceRef.current);
      const patch = createHtmlPatchForDoc(sourceRef.current, prevDoc, nextDoc, shell);
      if (!patch) {
        prevDocRef.current = nextDoc;
        view.updateState(newState);
        setContext(selectionContext(view));
        return true;
      }
      try {
        const { newSource, newRevision } = tryApplyHtmlPatchWithRevision(
          sourceRef.current,
          revisionRef.current,
          revisionRef.current,
          patch,
        );
        // Reparse canonical source after each committed transaction — ensures next parse uses fresh body inner.
        // The shell (doctype/head) is preserved via patch range (bodyInner only), so unrelated source outside remains byte-identical.
        prevDocRef.current = nextDoc;
        sourceRef.current = newSource;
        revisionRef.current = newRevision;
        view.updateState(newState);
        setContext(selectionContext(view));
        onChange(newSource, newRevision);
        return true;
      } catch (e) {
        if (e instanceof StaleRevisionError) {
          // Reject stale transaction without adding its history entry or changing selection.
          const canonDoc = parseHtmlToPm(
            bodyHtmlFromSource(sourceRef.current),
            revisionRef.current,
          );
          if (!canonDoc.eq(view.state.doc)) {
            view.updateState(
              EditorState.create({
                schema: htmlVisualSchema,
                doc: canonDoc,
                plugins: oldState.plugins,
              }),
            );
            prevDocRef.current = canonDoc;
            setContext(selectionContext(view));
          }
        } else {
          console.error("HtmlVisualEditor patch failed", e);
        }
        return false;
      }
    },
    [onChange],
  );

  // Create EditorView on mount, rebuild when source changes externally (e.g., Source drawer edit)
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision and handleTransaction are refs-stable
  useEffect(() => {
    const container = editorHostRef.current;
    if (!container) return;
    revisionRef.current = revision;
    const bodyInner = bodyHtmlFromSource(source);
    const doc = parseHtmlToPm(bodyInner, revision);
    prevDocRef.current = doc;

    const pastePlugin = new Plugin({
      key: new PluginKey("htmlVisualPaste"),
      props: {
        handlePaste(view, event) {
          const e = event as ClipboardEvent;
          const html = e.clipboardData?.getData("text/html");
          if (html) {
            const sanitized = sanitizeHtmlPasteFragment(html);
            if (!sanitized) return false;
            // Let ProseMirror's default paste handle sanitized HTML? We inject sanitized via clipboardData override.
            // Simpler: prevent default and insert sanitized fragment via schema parsing? For H1, we sanitize then allow.
            // We replace clipboard HTML with sanitized version by creating a temporary dataTransfer.
            // Easier: prevent default and manually insert.
            e.preventDefault();
            // Use DOM to parse sanitized fragment and insert via tr
            void new DOMParser().parseFromString(`<body>${sanitized}</body>`, "text/html");
            // Walk and create inline nodes? For simplicity, insert as text with marks preserved via parseHtmlToPm fragment.
            // Create a fragment doc from sanitized, then slice its content and insert at selection.
            const fragPmDoc = parseHtmlToPm(sanitized, revisionRef.current);
            const slice = fragPmDoc.slice(0, fragPmDoc.content.size);
            const tr = view.state.tr.replaceSelection(slice);
            handleTransaction(tr);
            return true;
          }
          // For plain text or image files, let asset logic handle below
          const items = e.clipboardData?.items;
          if (items) {
            for (let i = 0; i < items.length; i++) {
              const item = items[i];
              if (item && item.kind === "file" && item.type.startsWith("image/")) {
                const file = item.getAsFile();
                if (file && docPath) {
                  e.preventDefault();
                  void handleImageFile(
                    file,
                    view,
                    docPath,
                    revisionRef.current,
                    () => revisionRef.current,
                    handleTransaction,
                  );
                  return true;
                }
              }
            }
          }
          return false;
        },
        handleDrop(view, event) {
          const e = event as DragEvent;
          const files = e.dataTransfer?.files;
          if (files && files.length > 0) {
            const file = files[0];
            if (file && file.type.startsWith("image/") && docPath) {
              e.preventDefault();
              void handleImageFile(
                file,
                view,
                docPath,
                revisionRef.current,
                () => revisionRef.current,
                handleTransaction,
              );
              return true;
            }
          }
          return false;
        },
        handleDOMEvents: {
          pointerdown(_view, event) {
            const target = event.target as Element | null;
            if (!target?.closest("a")) return false;
            event.stopPropagation();
            // Keep native selection mechanics; click/keyboard handlers below still block navigation.
            return false;
          },
          click(view, event) {
            const target = event.target as Element | null;
            if (!target?.closest("a")) return false;
            event.preventDefault();
            event.stopPropagation();
            setContext(selectionContext(view));
            return true;
          },
          keydown(view, event) {
            const keyboard = event as KeyboardEvent;
            const isModK =
              (keyboard.ctrlKey || keyboard.metaKey) && keyboard.key.toLowerCase() === "k";
            const isActivation = keyboard.key === "Enter" || keyboard.key === " ";
            const selected = selectionContext(view);
            if (isModK && selected?.kind !== "link" && view.state.selection.empty) return false;
            if (isModK || (isActivation && selected?.kind === "link")) {
              keyboard.preventDefault();
              keyboard.stopPropagation();
              setContext(selected);
              return true;
            }
            return false;
          },
        },
      },
    });

    const state = EditorState.create({
      schema: htmlVisualSchema,
      doc,
      plugins: [
        history(),
        keymap({ "Mod-z": undo, "Mod-y": redo, "Mod-Shift-z": redo }),
        keymap(baseKeymap),
        dropCursor({ color: "var(--copper)" }),
        pastePlugin,
        new Plugin({
          props: {
            handleDoubleClick(view, _pos, event) {
              const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
              if (!coords) return false;
              const resolved = view.state.doc.resolve(coords.pos);
              for (let depth = resolved.depth; depth >= 0; depth--) {
                const candidate = resolved.nodeAfter ?? resolved.nodeBefore;
                if (candidate?.type.name === "raw_html_island") {
                  const start = Number(candidate.attrs.sourceFrom);
                  const end = Number(candidate.attrs.sourceTo);
                  if (start >= 0 && end >= start) {
                    const rect = containerRef.current?.getBoundingClientRect();
                    setRawIsland({
                      raw: String(candidate.attrs.raw ?? ""),
                      reason: String(candidate.attrs.reason ?? "locked"),
                      range: { start, end },
                      position: {
                        left: Math.max(8, event.clientX - (rect?.left ?? 0)),
                        top: Math.max(8, event.clientY - (rect?.top ?? 0)),
                      },
                    });
                    return true;
                  }
                }
                if (depth > 0) resolved.node(depth - 1);
              }
              return false;
            },
            handleKeyDown(_view, event) {
              // Ctrl/Cmd+A selects complete Visual document, including locked islands as atomic nodes (H1 has none)
              if (
                (event.ctrlKey || event.metaKey) &&
                event.key.toLowerCase() === "a" &&
                !event.shiftKey &&
                !event.altKey
              ) {
                // Let ProseMirror's default select-all handle; it already selects doc
                return false;
              }
              return false;
            },
          },
        }),
      ],
    });

    const view = new EditorView(container, {
      state,
      dispatchTransaction: handleTransaction,
      nodeViews: {
        image: (node) => createHtmlImageNodeView(node, docPath),
      },
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Only recreate when source identity changes externally (prop change). Revision is tracked via refs.
  }, [docPath]);

  // When external source changes (e.g., drawer edit, external file change), reparse and update view if not already current.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    // Source-preserving local edits are not equal to canonical serialization; compare parsed docs.
    const bodyInner = bodyHtmlFromSource(source);
    const newDoc = parseHtmlToPm(bodyInner, revision);
    if (!newDoc.eq(view.state.doc)) {
      // External edit: reparse canonical source, new doc.
      const newState = EditorState.create({
        schema: htmlVisualSchema,
        doc: newDoc,
        plugins: view.state.plugins,
      });
      view.updateState(newState);
      prevDocRef.current = newDoc;
      setContext(selectionContext(view));
    }
  }, [source, revision]);

  useEffect(() => {
    const view = viewRef.current;
    const needle = initialTarget?.text?.trim();
    if (!view || !needle) return;
    let targetPos: number | null = null;
    view.state.doc.descendants((node, pos) => {
      if (targetPos !== null || !node.isText || !node.text) return;
      const index = node.text.indexOf(needle);
      if (index >= 0) targetPos = pos + index;
    });
    if (targetPos === null) return;
    const from = targetPos;
    const to = Math.min(view.state.doc.content.size, from + needle.length);
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)).scrollIntoView(),
    );
    view.focus();
  }, [initialTarget]);

  const applyLink = (remove = false) => {
    const view = viewRef.current;
    if (!view || context?.kind !== "link") return;
    if (!remove && !isAllowedVisualHref(linkHref)) return;
    const mark = htmlVisualSchema.marks.link;
    let tr = view.state.tr.removeMark(context.from, context.to, mark);
    if (!remove && linkHref.trim())
      tr = tr.addMark(context.from, context.to, mark.create({ href: linkHref, title: linkTitle }));
    handleTransaction(tr);
  };

  const applyImage = (remove = false) => {
    const view = viewRef.current;
    if (!view || context?.kind !== "image") return;
    if (!remove && !isAllowedVisualImageSource(imageSrc)) return;
    const node = view.state.doc.nodeAt(context.pos);
    if (!node || node.type.name !== "image") return;
    const tr = remove
      ? view.state.tr.delete(context.pos, context.pos + node.nodeSize)
      : view.state.tr.setNodeMarkup(context.pos, undefined, {
          ...node.attrs,
          src: imageSrc,
          alt: imageAlt,
        });
    handleTransaction(tr);
  };

  const replaceTable = (
    mutate: (table: PmNode, selected: VisualSelectionContext & { kind: "table" }) => PmNode | null,
  ) => {
    const view = viewRef.current;
    if (!view || context?.kind !== "table") return;
    const table = view.state.doc.nodeAt(context.tablePos);
    if (!table || table.type.name !== "table") return;
    const next = mutate(table, context);
    if (!next || next.eq(table)) return;
    handleTransaction(
      view.state.tr.replaceWith(context.tablePos, context.tablePos + table.nodeSize, next),
    );
  };

  const addTableRow = () =>
    replaceTable((table, selected) => {
      const sections = table.content.content.map((section, sectionIndex) => {
        if (sectionIndex !== selected.sectionIndex) return section;
        const row = section.child(selected.rowIndex);
        const cells = Array.from({ length: row.childCount }, (_, index) =>
          row.child(index).type.create(row.child(index).attrs),
        );
        const nextRow = row.type.create(row.attrs, Fragment.fromArray(cells));
        const rows = section.content.content.slice();
        rows.splice(selected.rowIndex + 1, 0, nextRow);
        return section.type.create(section.attrs, Fragment.fromArray(rows));
      });
      return table.type.create(table.attrs, Fragment.fromArray(sections));
    });

  const deleteTableRow = () =>
    replaceTable((table, selected) => {
      const section = table.child(selected.sectionIndex);
      if (section.childCount <= 1) return null;
      const rows = section.content.content.slice();
      rows.splice(selected.rowIndex, 1);
      const sections = table.content.content.slice();
      sections[selected.sectionIndex] = section.type.create(
        section.attrs,
        Fragment.fromArray(rows),
      );
      return table.type.create(table.attrs, Fragment.fromArray(sections));
    });

  const addTableColumn = () =>
    replaceTable((table, selected) => {
      if (!selected.canChangeColumns) return null;
      const sections = table.content.content.map((section) => {
        const rows = section.content.content.map((row) => {
          if (!row.childCount) return row;
          const at = Math.min(selected.colIndex, row.childCount - 1);
          const template = row.child(at);
          const cells = row.content.content.slice();
          cells.splice(at + 1, 0, template.type.create(template.attrs));
          return row.type.create(row.attrs, Fragment.fromArray(cells));
        });
        return section.type.create(section.attrs, Fragment.fromArray(rows));
      });
      return table.type.create(table.attrs, Fragment.fromArray(sections));
    });

  const deleteTableColumn = () =>
    replaceTable((table, selected) => {
      if (!selected.canChangeColumns) return null;
      const rows = table.content.content.flatMap((section) => section.content.content);
      if (rows.some((row) => row.childCount <= 1 || selected.colIndex >= row.childCount))
        return null;
      const sections = table.content.content.map((section) =>
        section.type.create(
          section.attrs,
          Fragment.fromArray(
            section.content.content.map((row) => {
              const cells = row.content.content.slice();
              cells.splice(selected.colIndex, 1);
              return row.type.create(row.attrs, Fragment.fromArray(cells));
            }),
          ),
        ),
      );
      return table.type.create(table.attrs, Fragment.fromArray(sections));
    });

  const alignTableCell = (align: "left" | "center" | "right" | null) => {
    const view = viewRef.current;
    const pos = view ? currentTableCellPosition(view) : null;
    if (!view || pos == null) return;
    const cell = view.state.doc.nodeAt(pos);
    if (!cell) return;
    handleTransaction(view.state.tr.setNodeMarkup(pos, undefined, { ...cell.attrs, align }));
  };

  const deleteTable = () => {
    const view = viewRef.current;
    if (!view || context?.kind !== "table") return;
    handleTransaction(
      view.state.tr.delete(
        context.tablePos,
        context.tablePos + (view.state.doc.nodeAt(context.tablePos)?.nodeSize ?? 0),
      ),
    );
  };

  return (
    <div
      ref={containerRef}
      className="html-visual-editor relative h-full w-full overflow-auto bg-ink p-4 focus:outline-none"
      data-testid="html-visual-editor"
      data-html-doc-path={docPath}
      data-html-visual-target={initialTarget?.text || undefined}
      style={{ minHeight: 240 }}
    >
      {context && (
        <div
          className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded border border-line bg-panel p-2 text-xs"
          data-testid="html-visual-context-controls"
        >
          {context.kind === "link" && (
            <>
              <label>
                Link{" "}
                <input
                  aria-label="Link URL"
                  value={linkHref}
                  onChange={(event) => setLinkHref(event.target.value)}
                  className="ml-1 w-48 rounded border border-line bg-ink px-1.5 py-1"
                />
              </label>
              <label>
                Title{" "}
                <input
                  aria-label="Link title"
                  value={linkTitle}
                  onChange={(event) => setLinkTitle(event.target.value)}
                  className="ml-1 w-32 rounded border border-line bg-ink px-1.5 py-1"
                />
              </label>
              <button
                type="button"
                className="vr-press rounded bg-copper px-2 py-1 text-white"
                onClick={() => applyLink()}
              >
                Apply link
              </button>
              <button
                type="button"
                className="vr-press rounded border border-line px-2 py-1"
                onClick={() => applyLink(true)}
              >
                Remove link
              </button>
              {onOpenLink && (
                <button
                  type="button"
                  className="vr-press rounded border border-line px-2 py-1"
                  onClick={() => onOpenLink(context.href)}
                >
                  Open link
                </button>
              )}
            </>
          )}
          {context.kind === "image" && (
            <>
              <label>
                Image src{" "}
                <input
                  aria-label="Image source"
                  value={imageSrc}
                  onChange={(event) => setImageSrc(event.target.value)}
                  className="ml-1 w-48 rounded border border-line bg-ink px-1.5 py-1"
                />
              </label>
              <label>
                Alt{" "}
                <input
                  aria-label="Image alt text"
                  value={imageAlt}
                  onChange={(event) => setImageAlt(event.target.value)}
                  className="ml-1 w-40 rounded border border-line bg-ink px-1.5 py-1"
                />
              </label>
              <button
                type="button"
                className="vr-press rounded bg-copper px-2 py-1 text-white"
                onClick={() => applyImage()}
              >
                Apply image
              </button>
              <button
                type="button"
                className="vr-press rounded border border-line px-2 py-1"
                onClick={() => applyImage(true)}
              >
                Delete image
              </button>
            </>
          )}
          {context.kind === "table" && (
            <>
              <button
                type="button"
                aria-label="Add table row"
                className="vr-press rounded border border-line px-2 py-1"
                onClick={addTableRow}
              >
                Add row
              </button>
              <button
                type="button"
                aria-label="Delete table row"
                className="vr-press rounded border border-line px-2 py-1"
                onClick={deleteTableRow}
              >
                Delete row
              </button>
              <button
                type="button"
                aria-label="Add table column"
                disabled={!context.canChangeColumns}
                className="vr-press rounded border border-line px-2 py-1 disabled:opacity-50"
                onClick={addTableColumn}
              >
                Add column
              </button>
              <button
                type="button"
                aria-label="Delete table column"
                disabled={!context.canChangeColumns}
                className="vr-press rounded border border-line px-2 py-1 disabled:opacity-50"
                onClick={deleteTableColumn}
              >
                Delete column
              </button>
              <button
                type="button"
                aria-label="Align table cell left"
                className="vr-press rounded border border-line px-2 py-1"
                onClick={() => alignTableCell("left")}
              >
                Left
              </button>
              <button
                type="button"
                aria-label="Align table cell center"
                className="vr-press rounded border border-line px-2 py-1"
                onClick={() => alignTableCell("center")}
              >
                Center
              </button>
              <button
                type="button"
                aria-label="Align table cell right"
                className="vr-press rounded border border-line px-2 py-1"
                onClick={() => alignTableCell("right")}
              >
                Right
              </button>
              <button
                type="button"
                aria-label="Clear table cell alignment"
                className="vr-press rounded border border-line px-2 py-1"
                onClick={() => alignTableCell(null)}
              >
                Auto
              </button>
              <button
                type="button"
                aria-label="Delete table"
                className="vr-press rounded border border-line px-2 py-1"
                onClick={deleteTable}
              >
                Delete table
              </button>
            </>
          )}
        </div>
      )}
      <div ref={editorHostRef} className="min-h-[240px]" />
      {rawIsland && (
        <div
          className="absolute z-20"
          style={{ left: rawIsland.position.left, top: rawIsland.position.top, right: 16 }}
        >
          <HtmlVisualRawIsland
            raw={rawIsland.raw}
            reason={rawIsland.reason}
            range={rawIsland.range}
            onCancel={() => setRawIsland(null)}
            onApply={(nextRaw, relativeRange) => {
              const shell = buildHtmlShellInfo(sourceRef.current);
              const absoluteRange = {
                start: shell.bodyInner.start + relativeRange.start,
                end: shell.bodyInner.start + relativeRange.end,
              };
              try {
                const result = applyHtmlRawIslandPatch(
                  sourceRef.current,
                  revisionRef.current,
                  revisionRef.current,
                  absoluteRange,
                  rawIsland.raw,
                  nextRaw,
                );
                sourceRef.current = result.newSource;
                revisionRef.current = result.newRevision;
                setRawIsland(null);
                onChange(result.newSource, result.newRevision);
              } catch (error) {
                console.error("HtmlVisualEditor raw island patch failed", error);
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

// ── Image insertion via transactional asset service (generalized) ───────────

async function handleImageFile(
  file: File,
  view: EditorView,
  docPath: string,
  revision: number,
  getCurrentRevision: () => number,
  commitTransaction: (transaction: Transaction) => boolean,
) {
  // Reuse markdown asset service; it is generic over document-asset transaction.
  // For HTML we store relative path same as markdown: <stem>.assets/<file>
  // Import lazily to avoid cycle
  try {
    const capture = captureVisualInsertion(view, revision);
    const { NativeMarkdownAssetClient } = await import("../markdown/assets/markdownAsset");
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    // Simple mime allowlist same as markdown asset
    const mime = file.type.split("/")[1] ?? "";
    const allowed = new Set(["png", "jpeg", "webp", "gif", "svg"] as const);
    const normalizedMime = mime === "jpg" ? "jpeg" : mime === "svg+xml" ? "svg" : mime;
    if (!allowed.has(normalizedMime as typeof allowed extends Set<infer T> ? T : never)) return;
    const mimeKind = normalizedMime as "png" | "jpeg" | "webp" | "gif" | "svg";
    const base64 = bytesToBase64(bytes);
    const client = new NativeMarkdownAssetClient();
    const saved = await client.save({
      payloadBase64: base64,
      hintName: file.name,
      mimeKind,
      documentPath: docPath,
    });
    const rollback = async () => {
      if (saved.rollbackToken) await client.rollback(saved.rollbackToken).catch(() => undefined);
    };
    if (getCurrentRevision() !== capture.revision) {
      await rollback();
      return;
    }
    const selection = resolveVisualInsertion(view, capture);
    if (!selection) {
      await rollback();
      return;
    }
    const alt =
      file.name
        .replace(/\.[^.]+$/, "")
        .replace(/[-_]+/g, " ")
        .trim() || "image";
    const imgNode = htmlVisualSchema.nodes.image.create({
      src: saved.relativePath,
      alt,
      title: "",
    });
    const tr = view.state.tr.setSelection(selection).replaceSelectionWith(imgNode);
    if (!commitTransaction(tr)) {
      await rollback();
      return;
    }
    if (saved.rollbackToken) await client.commit(saved.rollbackToken).catch(rollback);
  } catch (e) {
    console.error("HtmlVisualEditor image handling failed", e);
  }
}
