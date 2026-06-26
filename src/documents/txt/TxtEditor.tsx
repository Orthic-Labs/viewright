import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import {
  Compartment,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Extension,
} from "@codemirror/state";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
  redo,
  toggleComment,
  undo,
} from "@codemirror/commands";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import {
  bracketMatching,
  foldAll,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  LanguageDescription,
  syntaxHighlighting,
  unfoldAll,
} from "@codemirror/language";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { markdown } from "@codemirror/lang-markdown";
import { linter, lintKeymap, type Diagnostic } from "@codemirror/lint";
import { highlightSelectionMatches } from "@codemirror/search";
import {
  Decoration,
  EditorView,
  dropCursor,
  gutter,
  GutterMarker,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
  WidgetType,
  type BlockInfo,
  type DecorationSet,
} from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import type { SearchProvider } from "../types";
import { useSettings } from "../../settings/settings";
import { LinkDialog } from "./LinkDialog";
import { MarkdownSourceToolbar } from "./MarkdownSourceToolbar";
import { formatMarkdownTables } from "../markdown/markdownTools";
import { findLiteralMatches, type TextMatch } from "../searchUtils";
import { scrollPosIntoView } from "./cmScroll";

const LINE_SELECT_CURSOR =
  'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2724%27 height=%2724%27 viewBox=%270 0 24 24%27%3E%3Cg transform=%27matrix(-1 0 0 1 24 0)%27%3E%3Cpath d=%27M5 3l10 9h-5l3 7-2.4 1-3-7L5 17V3z%27 fill=%27white%27 stroke=%27black%27 stroke-width=%271.5%27 stroke-linejoin=%27round%27/%3E%3C/g%3E%3C/svg%3E") 12 4, e-resize';

interface Props {
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
  /** Mono for source/code editing; reading font for plain txt. */
  mono?: boolean;
  /** Show the markdown formatting bar (txt + md/mdx source). Parity with new Notepad / md editors. */
  markdownToolbar?: boolean;
  /** Read-only source view — no editing or replace (e.g. navigated HTML sub-pages that aren't the entry file). */
  readOnly?: boolean;
  /** Source language profile. Markdown gets toolbar-aware shortcuts; HTML gets HTML parsing; plain is for TXT. */
  language?: "markdown" | "html" | "plain";
  registerSearchProvider: (provider: SearchProvider | null) => void;
  /** Shared FindBar element (or null), floated top-right inside the editor area. */
  findBar?: ReactNode;
  /** Optional right-side controls rendered in the source toolbar. */
  sourceToolbarActions?: ReactNode;
  initialViewState?: SourceEditorViewState | null;
  onViewStateChange?: (state: SourceEditorViewState) => void;
  onEditorReady?: (view: EditorView | null) => void;
  onSourceScrollLine?: (line: number) => void;
  autoFocus?: boolean;
  sourceFocusMode?: boolean;
  sourceTypewriterMode?: boolean;
}

export interface SourceEditorViewState {
  anchor: number;
  head: number;
  scrollTop: number;
  scrollLeft: number;
}

/** Pure core of the inline-wrap toolbar/shortcut action: wraps the selection [s,e) in
 *  `before`/`after`, keeping leading/trailing whitespace outside the markers and returning the new
 *  caret/selection. Exported so link/image/bold/italic wrapping is unit-testable without a DOM —
 *  this is where the link/image suffix bug ()(url) vs ](url)) lived. */
export function applyInlineWrap(v: string, s: number, e: number, before: string, after: string) {
  const sel = v.slice(s, e);
  const lead = (sel.match(/^\s*/) ?? [""])[0];
  const trail = (sel.match(/\s*$/) ?? [""])[0];
  const core = sel.slice(lead.length, sel.length - trail.length);
  if (!core) {
    return {
      value: v.slice(0, s) + before + after + v.slice(e),
      start: s + before.length,
      end: s + before.length,
    };
  }
  const cs = s + lead.length + before.length;
  return {
    value: v.slice(0, s) + lead + before + core + after + trail + v.slice(e),
    start: cs,
    end: cs + core.length,
  };
}

/** Build a Markdown link/image token from the dialog's Display text + Address. Exported for tests. */
export function buildMarkdownLink(prefix: "[" | "![", text: string, url: string) {
  return `${prefix}${text || (prefix === "![" ? "image" : "link")}](${url})`;
}

const VOID_HTML_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

function htmlTagName(token: string): string | null {
  return token.match(/^<\/?\s*([a-zA-Z][\w:-]*)/)?.[1].toLowerCase() ?? null;
}

function isHtmlMetaToken(token: string): boolean {
  return /^<!|^<\?/.test(token) && !/^<!\[CDATA\[/i.test(token);
}

function isHtmlClosingTag(token: string): boolean {
  return /^<\//.test(token);
}

function isHtmlSelfClosing(token: string): boolean {
  const name = htmlTagName(token);
  return !name || /\/>\s*$/.test(token) || VOID_HTML_TAGS.has(name) || isHtmlMetaToken(token);
}

function indentLine(level: number, text: string): string {
  return `${"  ".repeat(Math.max(0, level))}${text}`;
}

export function formatHtmlSource(source: string): string {
  const tokens = source
    .replace(/\r\n?/g, "\n")
    .split(/(<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\/?[^>]+>)/g)
    .map((token) => token.trim())
    .filter(Boolean);
  const lines: string[] = [];
  let level = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const isTag = token.startsWith("<") && token.endsWith(">");
    if (!isTag) {
      lines.push(indentLine(level, token));
      continue;
    }

    const name = htmlTagName(token);
    const next = tokens[i + 1];
    const afterNext = tokens[i + 2];
    if (
      !isHtmlClosingTag(token) &&
      name &&
      next &&
      afterNext &&
      !next.startsWith("<") &&
      isHtmlClosingTag(afterNext) &&
      htmlTagName(afterNext) === name
    ) {
      lines.push(indentLine(level, `${token}${next}${afterNext}`));
      i += 2;
      continue;
    }

    if (isHtmlClosingTag(token)) {
      level = Math.max(0, level - 1);
      lines.push(indentLine(level, token));
      continue;
    }

    lines.push(indentLine(level, token));
    if (!isHtmlSelfClosing(token)) level += 1;
  }

  return `${lines.join("\n")}\n`;
}

export function formatSource(language: "markdown" | "html" | "plain", source: string): string {
  if (language === "html") return formatHtmlSource(source);
  return `${source
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n*$/g, "")}\n`;
}

export function sourceDiagnostics(
  language: "markdown" | "html" | "plain",
  source: string,
): Diagnostic[] {
  if (language === "plain") return [];
  const diagnostics: Diagnostic[] = [];
  source
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .forEach((line, index, lines) => {
      if (/[ \t]+$/.test(line)) {
        const prior = lines.slice(0, index).join("\n");
        const lineStart = prior.length + (index === 0 ? 0 : 1);
        diagnostics.push({
          from: lineStart + line.search(/[ \t]+$/),
          to: lineStart + line.length,
          severity: "info",
          source: "ViewRight",
          message: "Trailing whitespace.",
        });
      }
    });

  if (language !== "html") return diagnostics.sort((a, b) => a.from - b.from || a.to - b.to);
  const stack: { name: string; from: number; to: number }[] = [];
  const tagPattern = /<!--[\s\S]*?-->|<![^>]*>|<\/?([a-zA-Z][\w:-]*)\b[^>]*>/g;
  while (true) {
    const match = tagPattern.exec(source);
    if (!match) break;
    const token = match[0];
    const name = htmlTagName(token);
    if (!name || isHtmlMetaToken(token) || token.startsWith("<!--") || isHtmlSelfClosing(token))
      continue;
    if (!isHtmlClosingTag(token)) {
      stack.push({ name, from: match.index, to: match.index + token.length });
      continue;
    }
    const open = stack.pop();
    if (!open) {
      diagnostics.push({
        from: match.index,
        to: match.index + token.length,
        severity: "warning",
        source: "ViewRight",
        message: `Closing </${name}> has no opening tag.`,
      });
    } else if (open.name !== name) {
      diagnostics.push({
        from: match.index,
        to: match.index + token.length,
        severity: "warning",
        source: "ViewRight",
        message: `Closing </${name}> does not match <${open.name}>.`,
      });
      stack.push(open);
    }
  }
  for (const open of stack.reverse()) {
    diagnostics.push({
      from: open.from,
      to: open.to,
      severity: "warning",
      source: "ViewRight",
      message: `<${open.name}> is not closed.`,
    });
  }
  return diagnostics.sort((a, b) => a.from - b.from || a.to - b.to);
}

const setSearchHighlights = StateEffect.define<{ matches: TextMatch[]; activeIndex: number }>();
const sourceTone = {
  text: "var(--paper)",
  tag: "color-mix(in srgb, var(--copper) 76%, var(--paper) 24%)",
  heading1: "color-mix(in srgb, var(--copper) 70%, var(--paper) 30%)",
  heading2: "color-mix(in srgb, var(--copper) 62%, var(--paper) 38%)",
  heading: "color-mix(in srgb, var(--copper) 58%, var(--paper) 42%)",
  list: "color-mix(in srgb, var(--accent-2) 58%, var(--paper) 42%)",
  quote: "color-mix(in srgb, var(--copper-hi) 58%, var(--paper) 42%)",
  attribute: "color-mix(in srgb, var(--accent-2) 64%, var(--paper) 36%)",
  value: "color-mix(in srgb, var(--accent-2) 52%, var(--paper) 48%)",
  punctuation: "color-mix(in srgb, var(--muted) 72%, var(--paper) 28%)",
  comment: "color-mix(in srgb, var(--muted-2) 70%, var(--paper) 30%)",
  literal: "color-mix(in srgb, var(--copper-hi) 68%, var(--paper) 32%)",
  code: "color-mix(in srgb, var(--paper) 86%, var(--accent-2) 14%)",
};
const sourceHighlightStyle = HighlightStyle.define([
  { tag: [t.content], color: sourceTone.text },
  { tag: [t.heading1], color: sourceTone.heading1, fontWeight: "700" },
  { tag: [t.heading2], color: sourceTone.heading2, fontWeight: "700" },
  {
    tag: [t.heading3, t.heading4, t.heading5, t.heading6, t.heading],
    color: sourceTone.heading,
    fontWeight: "700",
  },
  { tag: [t.tagName, t.keyword, t.operatorKeyword], color: sourceTone.tag },
  { tag: [t.attributeName, t.propertyName, t.variableName], color: sourceTone.attribute },
  { tag: [t.string, t.attributeValue, t.url], color: sourceTone.value },
  { tag: [t.number, t.atom], color: sourceTone.literal },
  { tag: [t.comment, t.docComment], color: sourceTone.comment, fontStyle: "italic" },
  { tag: [t.angleBracket, t.operator, t.punctuation, t.separator], color: sourceTone.punctuation },
  { tag: t.list, color: sourceTone.list },
  { tag: t.quote, color: sourceTone.quote, fontStyle: "italic" },
  {
    tag: t.link,
    color: sourceTone.heading2,
    textDecoration: "underline",
    textUnderlineOffset: "2px",
  },
  {
    tag: t.monospace,
    color: sourceTone.code,
    backgroundColor: "color-mix(in srgb, var(--panel-2) 72%, transparent)",
  },
  { tag: t.strong, color: sourceTone.heading2, fontWeight: "700" },
  { tag: t.emphasis, color: sourceTone.quote, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
]);
const searchHighlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setSearchHighlights))
        next = buildSearchDecorations(effect.value.matches, effect.value.activeIndex);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

class InvisibleCharWidget extends WidgetType {
  constructor(private readonly label: string) {
    super();
  }
  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-vr-invisibleChar";
    span.textContent = this.label;
    return span;
  }
}

function invisibleCharactersExtension(enabled: boolean): Extension[] {
  if (!enabled) return [];
  return [
    StateField.define<DecorationSet>({
      create(state) {
        return buildInvisibleDecorations(state.doc.toString());
      },
      update(value, tr) {
        return tr.docChanged
          ? buildInvisibleDecorations(tr.state.doc.toString())
          : value.map(tr.changes);
      },
      provide: (field) => EditorView.decorations.from(field),
    }),
  ];
}

function buildInvisibleDecorations(source: string): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === " ")
      builder.add(i, i + 1, Decoration.replace({ widget: new InvisibleCharWidget("·") }));
    else if (char === "\t")
      builder.add(i, i + 1, Decoration.replace({ widget: new InvisibleCharWidget("→") }));
  }
  return builder.finish();
}

function buildSearchDecorations(matches: TextMatch[], activeIndex: number): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  matches.forEach((match, index) => {
    if (match.end <= match.start) return;
    builder.add(
      match.start,
      match.end,
      Decoration.mark({
        class:
          index === activeIndex ? "cm-vr-searchMatch cm-vr-searchMatchActive" : "cm-vr-searchMatch",
      }),
    );
  });
  return builder.finish();
}

function languageExtension(language: "markdown" | "html" | "plain"): Extension[] {
  if (language === "markdown") {
    return [
      markdown({
        codeLanguages: [
          LanguageDescription.of({
            name: "javascript",
            alias: ["js", "jsx", "mjs", "cjs"],
            support: javascript(),
          }),
          LanguageDescription.of({
            name: "typescript",
            alias: ["ts", "tsx"],
            support: javascript({ typescript: true, jsx: true }),
          }),
        ],
      }),
    ];
  }
  if (language === "html") return [html({ autoCloseTags: true, selfClosingTags: true })];
  return [];
}

class LineSelectMarker extends GutterMarker {
  toDOM(): Node {
    const span = document.createElement("span");
    span.setAttribute("aria-hidden", "true");
    return span;
  }
}

function selectSourceLine(view: EditorView, pos: number) {
  const line = view.state.doc.lineAt(pos);
  view.dispatch({
    selection: { anchor: line.from, head: line.to },
    scrollIntoView: true,
    userEvent: "select.pointer",
  });
  view.focus();
}

const lineSelectMarker = new LineSelectMarker();
const plainLineSelectGutter = gutter({
  class: "cm-lineSelectGutter",
  lineMarker: () => lineSelectMarker,
  domEventHandlers: {
    mousedown: selectLineFromGutter,
  },
});

function selectLineFromGutter(view: EditorView, line: BlockInfo, event: Event): boolean {
  if (!(event instanceof MouseEvent) || event.button !== 0) return false;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest(".cm-foldGutter")) return false;
  selectSourceLine(view, line.from);
  event.preventDefault();
  return true;
}

function gutterExtension(language: "markdown" | "html" | "plain"): Extension[] {
  if (language === "plain") return [plainLineSelectGutter];
  return [
    lineNumbers({ domEventHandlers: { mousedown: selectLineFromGutter } }),
    foldGutter(),
    highlightActiveLineGutter(),
  ];
}

function editorDensity(language: "markdown" | "html" | "plain", useReadingFont: boolean) {
  if (language === "plain" && useReadingFont) {
    return {
      fontSize: "var(--doc-size)",
      lineHeight: "var(--doc-leading)",
      contentPadding: "14px 20px 72px",
    };
  }
  return language === "plain"
    ? { fontSize: "13px", lineHeight: "1.58", contentPadding: "14px 20px 72px" }
    : { fontSize: "var(--source-size)", lineHeight: "1.46", contentPadding: "10px 14px 72px 14px" };
}

function viewRightTheme(
  language: "markdown" | "html" | "plain",
  useReadingFont: boolean,
): Extension {
  const density = editorDensity(language, useReadingFont);
  const textFont = useReadingFont ? "var(--doc-font)" : "var(--font-mono)";
  const textColor = useReadingFont ? "var(--doc-fg)" : "var(--paper)";
  return EditorView.theme({
    "&": {
      height: "100%",
      backgroundColor: "transparent",
      color: textColor,
      fontSize: density.fontSize,
      letterSpacing: "0",
    },
    "&.cm-focused": {
      outline: "none",
    },
    ".cm-scroller": {
      fontFamily: textFont,
      fontSize: density.fontSize,
      lineHeight: density.lineHeight,
      overflow: "auto",
      textAlign: "left",
      textRendering: "optimizeLegibility",
    },
    ".cm-content": {
      minHeight: "100%",
      padding: density.contentPadding,
      caretColor: "var(--copper)",
      tabSize: "2",
    },
    ".cm-line": {
      padding: "0",
      color: textColor,
    },
    ".cm-gutters": {
      backgroundColor: "color-mix(in srgb, var(--panel) 72%, var(--ink) 28%)",
      color: "color-mix(in srgb, var(--muted) 82%, var(--paper) 18%)",
      borderRight: "1px solid color-mix(in srgb, var(--line) 78%, transparent)",
      flexShrink: "0",
      fontSize: "11px",
    },
    ".cm-gutter": {
      minWidth: "0",
    },
    ".cm-lineNumbers": {
      minWidth: "0",
    },
    ".cm-lineSelectGutter": {
      width: "1.15rem",
      minWidth: "1.15rem",
      backgroundColor: "transparent",
    },
    ".cm-lineSelectGutter .cm-gutterElement, .cm-lineNumbers .cm-gutterElement": {
      cursor: LINE_SELECT_CURSOR,
      userSelect: "none",
    },
    ".cm-lineNumbers .cm-gutterElement": {
      // No fixed width — let CodeMirror size the gutter to the doc's line-count digits (stable, no
      // jitter, and as narrow as a short file needs). The old clamp forced ~24-31px regardless.
      boxSizing: "border-box",
      minWidth: "0",
      padding: "0 0.3rem 0 0.25rem",
      fontVariantNumeric: "tabular-nums",
    },
    ".cm-foldGutter": {
      minWidth: "0",
    },
    ".cm-foldGutter .cm-gutterElement": {
      boxSizing: "border-box",
      minWidth: "0",
      width: "0.7rem",
      color: "var(--muted)",
      padding: "0",
    },
    ".cm-activeLine": {
      backgroundColor: "color-mix(in srgb, var(--copper) 7%, transparent)",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "color-mix(in srgb, var(--copper) 9%, transparent)",
      color: "var(--copper)",
    },
    ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
      backgroundColor: "color-mix(in srgb, var(--copper) 32%, transparent)",
    },
    ".cm-cursor": {
      borderLeftColor: "var(--copper)",
    },
    // Search highlights must read clearly over syntax-colored text in every theme. The old 30%/46%
    // washes were easy to miss (a single far-down match looked like nothing) — bump the fill and add
    // a hairline outline so each hit is unmistakable, and make the active hit visibly hotter.
    ".cm-vr-searchMatch": {
      backgroundColor: "color-mix(in srgb, var(--copper) 42%, transparent)",
      outline: "1px solid color-mix(in srgb, var(--copper) 60%, transparent)",
      borderRadius: "2px",
    },
    ".cm-vr-searchMatchActive": {
      backgroundColor: "color-mix(in srgb, var(--copper) 78%, transparent)",
      outline: "1.5px solid var(--copper-hi)",
    },
    ".cm-vr-invisibleChar": {
      color: "color-mix(in srgb, var(--muted-2) 76%, transparent)",
    },
    ".cm-diagnostic": {
      backgroundColor: "var(--panel-2)",
      color: "var(--paper)",
      borderColor: "var(--line)",
      fontFamily: "var(--font-mono)",
      fontSize: "12px",
    },
    ".cm-lintRange-warning": {
      backgroundImage:
        "linear-gradient(45deg, transparent 65%, var(--copper-hi) 65% 80%, transparent 80%)",
    },
    ".cm-lintRange-info": {
      backgroundImage:
        "linear-gradient(45deg, transparent 65%, var(--accent-2) 65% 80%, transparent 80%)",
    },
    ".cm-lint-marker-warning, .cm-lint-marker-info": {
      opacity: "0.86",
    },
    ".cm-matchingBracket": {
      backgroundColor: "color-mix(in srgb, var(--accent-2) 18%, transparent)",
      outline: "1px solid color-mix(in srgb, var(--accent-2) 42%, transparent)",
    },
    ".cm-nonmatchingBracket": {
      backgroundColor: "color-mix(in srgb, #b3402a 22%, transparent)",
      outline: "1px solid color-mix(in srgb, #b3402a 58%, transparent)",
    },
    ".cm-dropCursor": {
      borderLeftColor: "var(--copper-hi)",
    },
    ".cm-foldPlaceholder": {
      backgroundColor: "color-mix(in srgb, var(--panel-2) 72%, transparent)",
      borderColor: "var(--line)",
      color: "var(--paper)",
    },
    ".cm-panels, .cm-tooltip": {
      backgroundColor: "var(--panel-2)",
      color: "var(--paper)",
      borderColor: "var(--line)",
    },
    ".cm-tooltip-autocomplete": {
      borderRadius: "6px",
      boxShadow: "0 14px 34px color-mix(in srgb, #000 28%, transparent)",
      overflow: "hidden",
    },
    ".cm-tooltip-autocomplete ul": {
      fontFamily: "var(--font-mono)",
      fontSize: "12px",
      padding: "4px",
    },
    ".cm-tooltip-autocomplete ul li": {
      borderRadius: "4px",
      padding: "2px 8px",
    },
    ".cm-tooltip-autocomplete ul li[aria-selected]": {
      backgroundColor: "color-mix(in srgb, var(--copper) 24%, transparent)",
      color: "var(--paper)",
    },
  });
}

function readOnlyExtension(readOnly: boolean): Extension {
  return [EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)];
}

function contentAttributesExtension(spellcheck: boolean, readOnly: boolean): Extension {
  return EditorView.contentAttributes.of({
    spellcheck: String(spellcheck && !readOnly),
    "aria-label": "Source editor",
  });
}

function wordWrapExtension(wordWrap: boolean): Extension {
  return wordWrap
    ? [
        EditorView.lineWrapping,
        EditorView.theme({
          ".cm-scroller": { overflowX: "hidden !important" },
          ".cm-content": { minWidth: "0 !important" },
        }),
      ]
    : [];
}

function sourceWrapExtension(
  wordWrap: boolean,
  language: "markdown" | "html" | "plain",
  sourceWrap: boolean,
): Extension {
  return language === "plain" ? wordWrapExtension(wordWrap) : wordWrapExtension(sourceWrap);
}

// Paste an image straight into the source as a SELF-CONTAINED base64 data URI — `![](data:…)` for
// Markdown, `<img src="data:…">` for HTML — so the document carries its own pixels (no external file,
// no broken-link risk). The clipboard image bytes ride in on the DOM paste event (WebView2 exposes
// them as a file item), so no Rust round-trip is needed. Plain-text source has no image syntax, and a
// non-image paste falls through to CodeMirror's normal text paste.
/** The self-contained image token to insert for a pasted image: Markdown `![alt](dataUrl)` or HTML
 *  `<img src="dataUrl" alt="alt">`. Exported for tests. */
export function buildImageEmbed(
  language: "markdown" | "html" | "plain",
  dataUrl: string,
  alt = "",
): string {
  return language === "html" ? `<img src="${dataUrl}" alt="${alt}" />` : `![${alt}](${dataUrl})`;
}

function imagePasteExtension(language: "markdown" | "html" | "plain"): Extension {
  if (language === "plain") return [];
  return EditorView.domEventHandlers({
    paste(event, view) {
      const items = event.clipboardData?.items;
      if (!items) return false;
      const image = Array.from(items).find(
        (it) => it.kind === "file" && it.type.startsWith("image/"),
      );
      const file = image?.getAsFile();
      if (!file) return false; // not an image → let CodeMirror paste text as usual
      event.preventDefault();
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === "string" ? reader.result : "";
        if (!dataUrl) return;
        const snippet = buildImageEmbed(language, dataUrl);
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: snippet },
          selection: { anchor: from + snippet.length },
          scrollIntoView: true,
        });
      };
      reader.readAsDataURL(file);
      return true;
    },
  });
}

function diagnosticsExtension(language: "markdown" | "html" | "plain"): Extension[] {
  if (language === "plain") return [];
  // No lintGutter() — it adds a whole extra marker column to the gutter (too wide, especially in a
  // narrow split). The inline squiggles + hover tooltips still surface diagnostics.
  return [linter((view) => sourceDiagnostics(language, view.state.doc.toString()), { delay: 350 })];
}

function completionExtension(language: "markdown" | "html" | "plain"): Extension {
  return autocompletion({
    activateOnTyping: language !== "plain",
    defaultKeymap: false,
    icons: false,
  });
}

function sourceKeymap(
  markdownToolbar: boolean,
  onSave: () => void,
  onFormat: () => void,
  allowNextTabFocusRef: MutableRefObject<boolean>,
  wrapInline: (before: string, after: string) => void,
  openLink: (prefix: "[" | "![") => void,
): Extension {
  return keymap.of([
    {
      key: "Mod-s",
      run: () => {
        onSave();
        return true;
      },
    },
    {
      key: "Shift-Alt-f",
      run: () => {
        onFormat();
        return true;
      },
    },
    { key: "Mod-/", run: toggleComment },
    {
      key: "Escape",
      run: () => {
        allowNextTabFocusRef.current = true;
        return false;
      },
    },
    {
      key: "Tab",
      run: (view) => {
        if (allowNextTabFocusRef.current) {
          allowNextTabFocusRef.current = false;
          return false;
        }
        return indentMore(view);
      },
    },
    { key: "Shift-Tab", run: indentLess },
    ...(markdownToolbar
      ? [
          {
            key: "Mod-b",
            run: () => {
              wrapInline("**", "**");
              return true;
            },
          },
          {
            key: "Mod-i",
            run: () => {
              wrapInline("*", "*");
              return true;
            },
          },
          {
            key: "Mod-k",
            run: () => {
              openLink("[");
              return true;
            },
          },
        ]
      : []),
    ...defaultKeymap,
    ...historyKeymap,
    ...closeBracketsKeymap,
    ...completionKeymap,
    ...lintKeymap,
    ...foldKeymap,
  ]);
}

function SourceEditorToolbar({
  folded,
  showInvisibles,
  actions,
  onFormat,
  onToggleFold,
  onGoToLine,
  onToggleInvisibles,
}: {
  folded: boolean;
  showInvisibles: boolean;
  actions?: ReactNode;
  onFormat: () => void;
  onToggleFold: () => void;
  onGoToLine: () => void;
  onToggleInvisibles: () => void;
}) {
  return (
    <div className="no-print vr-chrome flex min-h-9 flex-shrink-0 flex-wrap items-center gap-1 border-b border-line bg-panel-2 px-2 py-1 font-mono text-[11px] text-muted">
      <button
        type="button"
        title="Format source"
        aria-label="Format source"
        onClick={onFormat}
        className="vr-press vr-focus rounded px-2 py-1 hover:bg-panel-2 hover:text-paper"
      >
        fmt
      </button>
      <span className="mx-1 h-5 w-px bg-line" />
      <button
        type="button"
        title={folded ? "Unfold all" : "Fold all"}
        aria-label={folded ? "Unfold all" : "Fold all"}
        aria-pressed={folded}
        onClick={onToggleFold}
        className={`vr-press vr-focus rounded px-2 py-1 hover:bg-panel-2 hover:text-paper ${folded ? "text-copper-hi" : ""}`}
      >
        {folded ? "unfold" : "fold"}
      </button>
      <button
        type="button"
        title="Go to line"
        aria-label="Go to line"
        onClick={onGoToLine}
        className="vr-press vr-focus rounded px-2 py-1 hover:bg-panel-2 hover:text-paper"
      >
        line
      </button>
      <span className="mx-1 h-5 w-px bg-line" />
      <button
        type="button"
        title={showInvisibles ? "Hide invisible characters" : "Show invisible characters"}
        aria-label={showInvisibles ? "Hide invisible characters" : "Show invisible characters"}
        aria-pressed={showInvisibles}
        onClick={onToggleInvisibles}
        className={`vr-press vr-focus rounded px-2 py-1 hover:bg-panel-2 hover:text-paper ${showInvisibles ? "text-copper-hi" : ""}`}
      >
        marks
      </button>
      {actions && (
        <>
          <div className="min-w-2 flex-1" />
          <div className="flex shrink-0 items-center gap-1">{actions}</div>
        </>
      )}
    </div>
  );
}

export function TextEditor({
  text,
  onChange,
  onSave,
  mono = false,
  markdownToolbar = false,
  readOnly = false,
  language = markdownToolbar ? "markdown" : "plain",
  registerSearchProvider,
  findBar,
  sourceToolbarActions,
  initialViewState = null,
  onViewStateChange,
  onEditorReady,
  onSourceScrollLine,
  autoFocus = false,
  sourceFocusMode = false,
  sourceTypewriterMode = false,
}: Props) {
  const { settings } = useSettings();
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const allowNextTabFocusRef = useRef(false);
  const suppressChangeRef = useRef(false);
  const textRef = useRef(text);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const formatOnSaveRef = useRef(false);
  const onViewStateChangeRef = useRef(onViewStateChange);
  const onEditorReadyRef = useRef(onEditorReady);
  const onSourceScrollLineRef = useRef(onSourceScrollLine);
  const readOnlyRef = useRef(readOnly);
  const registerSearchProviderRef = useRef(registerSearchProvider);
  const registeredProviderRef = useRef<SearchProvider | null>(null);
  const languageCompartment = useMemo(() => new Compartment(), []);
  const readOnlyCompartment = useMemo(() => new Compartment(), []);
  const contentAttributesCompartment = useMemo(() => new Compartment(), []);
  const wordWrapCompartment = useMemo(() => new Compartment(), []);
  const gutterCompartment = useMemo(() => new Compartment(), []);
  const themeCompartment = useMemo(() => new Compartment(), []);
  const keymapCompartment = useMemo(() => new Compartment(), []);
  const completionCompartment = useMemo(() => new Compartment(), []);
  const diagnosticsCompartment = useMemo(() => new Compartment(), []);
  const invisiblesCompartment = useMemo(() => new Compartment(), []);
  const sourceWrap = true;
  const [sourceFolded, setSourceFolded] = useState(false);
  const [showInvisibles, setShowInvisibles] = useState(false);
  const [goLineOpen, setGoLineOpen] = useState(false);
  const [goLineValue, setGoLineValue] = useState("");
  const useReadingFont = language === "plain" && !mono;
  // Memoize the theme so the SAME extension instance flows into both the initial `themeCompartment.of`
  // and the reconfigure effect. Rebuilding it per render churned CodeMirror's StyleModule (each
  // EditorView.theme() mints a new generated class, and the editor could end up tagged with a class
  // whose styles were already unmounted) — which silently dropped the source font-size/padding, so the
  // editor fell back to the inherited 16px instead of var(--source-size). That nondeterministic size is
  // the "font shift" seen on opening source.
  const themeExtension = useMemo(
    () => viewRightTheme(language, useReadingFont),
    [language, useReadingFont],
  );
  const searchRef = useRef<{
    query: string;
    options: { matchCase: boolean; wholeWord: boolean };
    matches: TextMatch[];
    activeIndex: number;
  }>({
    query: "",
    options: { matchCase: false, wholeWord: false },
    matches: [],
    activeIndex: -1,
  });
  // Link/image insertion via the shared Notepad-style dialog (Display text + Address).
  const [linkState, setLinkState] = useState<{
    start: number;
    end: number;
    text: string;
    prefix: "[" | "![";
  } | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);
  useEffect(() => {
    formatOnSaveRef.current = settings.formatOnSave;
  }, [settings.formatOnSave]);
  useEffect(() => {
    onViewStateChangeRef.current = onViewStateChange;
  }, [onViewStateChange]);
  useEffect(() => {
    onEditorReadyRef.current = onEditorReady;
  }, [onEditorReady]);
  useEffect(() => {
    onSourceScrollLineRef.current = onSourceScrollLine;
  }, [onSourceScrollLine]);
  useEffect(() => {
    const previousRegister = registerSearchProviderRef.current;
    if (previousRegister === registerSearchProvider) return;
    registerSearchProviderRef.current = registerSearchProvider;
    const provider = registeredProviderRef.current;
    if (!provider) return;
    previousRegister(null);
    registerSearchProvider(provider);
  }, [registerSearchProvider]);

  const edit = useCallback(
    (
      fn: (
        value: string,
        start: number,
        end: number,
      ) => { value: string; start: number; end: number },
    ) => {
      const view = viewRef.current;
      if (!view || readOnlyRef.current) return;
      const sel = view.state.selection.main;
      const result = fn(view.state.doc.toString(), sel.from, sel.to);
      view.focus();
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: result.value },
        selection: { anchor: result.start, head: result.end },
        userEvent: "input",
      });
    },
    [],
  );

  const wrapInline = useCallback(
    (before: string, after: string) =>
      edit((value, start, end) => applyInlineWrap(value, start, end, before, after)),
    [edit],
  );

  const openLink = useCallback((prefix: "[" | "![") => {
    const view = viewRef.current;
    if (!view || readOnlyRef.current) return;
    const sel = view.state.selection.main;
    setLinkState({
      start: sel.from,
      end: sel.to,
      text: view.state.sliceDoc(sel.from, sel.to),
      prefix,
    });
  }, []);

  const formatFromEditor = useCallback(() => {
    const view = viewRef.current;
    if (!view || readOnlyRef.current) return;
    const current = view.state.doc.toString();
    const next = formatSource(language, current);
    if (next === current) return;
    view.focus();
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next },
      selection: { anchor: Math.min(view.state.selection.main.head, next.length) },
      userEvent: "input.format",
    });
  }, [language]);

  const formatTablesFromEditor = useCallback(() => {
    const view = viewRef.current;
    if (!view || readOnlyRef.current || language !== "markdown") return;
    const current = view.state.doc.toString();
    const next = formatMarkdownTables(current);
    if (next === current) return;
    view.focus();
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next },
      selection: { anchor: Math.min(view.state.selection.main.head, next.length) },
      userEvent: "input.format",
    });
  }, [language]);

  // Format-on-save (opt-in). The format dispatch is synchronous, so editsRef is updated before onSave
  // reads it. Read the toggle through a ref so flipping it never reconfigures/recreates the editor.
  const saveFromEditor = useCallback(() => {
    if (formatOnSaveRef.current && language !== "plain") formatFromEditor();
    onSaveRef.current();
  }, [formatFromEditor, language]);

  const toggleFoldAll = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    if (sourceFolded) unfoldAll(view);
    else foldAll(view);
    setSourceFolded((value) => !value);
  }, [sourceFolded]);

  const goToLine = useCallback((lineNumber: number) => {
    const view = viewRef.current;
    if (!view) return;
    const line = view.state.doc.line(Math.max(1, Math.min(lineNumber, view.state.doc.lines)));
    view.focus();
    view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: "center" }),
    });
  }, []);

  const dispatchSearchHighlights = useCallback((matches: TextMatch[], activeIndex: number) => {
    const view = viewRef.current;
    if (!view) return;
    const active = activeIndex >= 0 ? matches[activeIndex] : null;
    const selection = active
      ? { anchor: active.start, head: active.end }
      : view.state.selection.main.empty
        ? undefined
        : { anchor: view.state.selection.main.head };
    // Put the selection on the active match, then scroll it into view. CodeMirror's own scroll
    // (effect + `scrollIntoView` flag) does NOT move this editor — so scroll imperatively (cmScroll).
    view.dispatch({
      effects: setSearchHighlights.of({ matches, activeIndex }),
      selection,
    });
    if (active) scrollPosIntoView(view, active.start);
  }, []);

  const runFind = useCallback(
    (query: string, options: { matchCase: boolean; wholeWord: boolean }) => {
      const view = viewRef.current;
      if (!view || !query) {
        searchRef.current = { query, options, matches: [], activeIndex: -1 };
        dispatchSearchHighlights([], -1);
        return { count: 0, activeIndex: -1 };
      }
      const source = view.state.doc.toString();
      const matches = findLiteralMatches(source, query, options);
      const activeIndex = matches.length ? 0 : -1;
      searchRef.current = { query, options, matches, activeIndex };
      dispatchSearchHighlights(matches, activeIndex);
      return { count: matches.length, activeIndex };
    },
    [dispatchSearchHighlights],
  );

  const stepSearch = useCallback(
    (delta: number) => {
      const cur = searchRef.current;
      const count = cur.matches.length;
      if (!count) return { count: 0, activeIndex: -1 };
      const activeIndex = (cur.activeIndex + delta + count) % count;
      searchRef.current = { ...cur, activeIndex };
      dispatchSearchHighlights(cur.matches, activeIndex);
      return { count, activeIndex };
    },
    [dispatchSearchHighlights],
  );

  const replaceAndFind = useCallback(
    (replacement: string, all: boolean) => {
      const view = viewRef.current;
      const cur = searchRef.current;
      if (!view || readOnlyRef.current)
        return { count: cur.matches.length, activeIndex: cur.activeIndex };
      const matches = all
        ? findLiteralMatches(view.state.doc.toString(), cur.query, cur.options)
        : cur.matches[cur.activeIndex]
          ? [cur.matches[cur.activeIndex]]
          : [];
      if (matches.length) {
        view.dispatch({
          changes: matches.map((match) => ({
            from: match.start,
            to: match.end,
            insert: replacement,
          })),
          userEvent: "input.replace",
        });
      }
      return runFind(cur.query, cur.options);
    },
    [runFind],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const extensions: Extension[] = [
      history(),
      dropCursor(),
      rectangularSelection(),
      highlightActiveLine(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      completionCompartment.of(completionExtension(language)),
      syntaxHighlighting(sourceHighlightStyle, { fallback: true }),
      highlightSelectionMatches(),
      searchHighlightField,
      gutterCompartment.of(gutterExtension(language)),
      diagnosticsCompartment.of(diagnosticsExtension(language)),
      themeCompartment.of(themeExtension),
      readOnlyCompartment.of(readOnlyExtension(readOnly)),
      contentAttributesCompartment.of(contentAttributesExtension(settings.spellcheck, readOnly)),
      wordWrapCompartment.of(sourceWrapExtension(settings.wordWrap, language, sourceWrap)),
      invisiblesCompartment.of(invisibleCharactersExtension(showInvisibles)),
      imagePasteExtension(language),
      EditorView.updateListener.of((update) => {
        if (update.selectionSet && sourceTypewriterMode) {
          const head = update.state.selection.main.head;
          update.view.dispatch({ effects: EditorView.scrollIntoView(head, { y: "center" }) });
        }
        if (!update.docChanged) return;
        const next = update.state.doc.toString();
        textRef.current = next;
        if (!suppressChangeRef.current) onChangeRef.current(next);
      }),
      keymapCompartment.of(
        sourceKeymap(
          markdownToolbar,
          saveFromEditor,
          formatFromEditor,
          allowNextTabFocusRef,
          wrapInline,
          openLink,
        ),
      ),
      languageCompartment.of(languageExtension(language)),
    ];

    const view = new EditorView({
      state: EditorState.create({
        doc: textRef.current,
        selection: initialViewState
          ? {
              anchor: Math.min(initialViewState.anchor, textRef.current.length),
              head: Math.min(initialViewState.head, textRef.current.length),
            }
          : undefined,
        extensions,
      }),
      parent: host,
    });
    viewRef.current = view;
    onEditorReadyRef.current?.(view);
    if (autoFocus && !readOnlyRef.current) {
      requestAnimationFrame(() => {
        if (viewRef.current === view) view.focus();
      });
    }
    const onSourceScroll = () => {
      const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop + 12);
      onSourceScrollLineRef.current?.(view.state.doc.lineAt(block.from).number);
    };
    view.scrollDOM.addEventListener("scroll", onSourceScroll, { passive: true });

    // Listen for undo/redo dispatched from the Edit menu (DocActionBar).
    const onUndo = () => {
      undo(view);
    };
    const onRedo = () => {
      redo(view);
    };
    window.addEventListener("viewright:undo", onUndo);
    window.addEventListener("viewright:redo", onRedo);
    // When this editor mounts inside the HTML source drawer as it flexes/animates open, CodeMirror can
    // measure a 0-height viewport at creation and render NO visible lines — the pane looks blank until a
    // scroll forces a remeasure. Nudge a remeasure across the next two frames, once the drawer has its
    // final size, so the content paints immediately.
    requestAnimationFrame(() => {
      if (viewRef.current !== view) return;
      view.requestMeasure();
      requestAnimationFrame(() => {
        if (viewRef.current === view) view.requestMeasure();
      });
    });
    if (initialViewState) {
      requestAnimationFrame(() => {
        if (viewRef.current === view) {
          view.scrollDOM.scrollTop = initialViewState.scrollTop;
          view.scrollDOM.scrollLeft = initialViewState.scrollLeft;
        }
      });
    }

    const provider: SearchProvider = {
      kind: "source",
      canReplace: !readOnlyRef.current,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: (query, options) => runFind(query, options),
      next: () => stepSearch(1),
      prev: () => stepSearch(-1),
      replace: (replacement) => replaceAndFind(replacement, false),
      replaceAll: (replacement) => replaceAndFind(replacement, true),
      close: () => {
        searchRef.current = {
          query: "",
          options: searchRef.current.options,
          matches: [],
          activeIndex: -1,
        };
        dispatchSearchHighlights([], -1);
      },
    };
    registeredProviderRef.current = provider;
    registerSearchProviderRef.current(provider);

    return () => {
      window.removeEventListener("viewright:undo", onUndo);
      window.removeEventListener("viewright:redo", onRedo);
      view.scrollDOM.removeEventListener("scroll", onSourceScroll);
      const sel = view.state.selection.main;
      onViewStateChangeRef.current?.({
        anchor: sel.anchor,
        head: sel.head,
        scrollTop: view.scrollDOM.scrollTop,
        scrollLeft: view.scrollDOM.scrollLeft,
      });
      registerSearchProviderRef.current(null);
      registeredProviderRef.current = null;
      onEditorReadyRef.current?.(null);
      view.destroy();
      if (viewRef.current === view) viewRef.current = null;
    };
  }, [
    contentAttributesCompartment,
    completionCompartment,
    diagnosticsCompartment,
    dispatchSearchHighlights,
    formatFromEditor,
    invisiblesCompartment,
    keymapCompartment,
    gutterCompartment,
    languageCompartment,
    openLink,
    readOnlyCompartment,
    replaceAndFind,
    runFind,
    saveFromEditor,
    stepSearch,
    themeCompartment,
    useReadingFont,
    wordWrapCompartment,
    wrapInline,
  ]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        languageCompartment.reconfigure(languageExtension(language)),
        gutterCompartment.reconfigure(gutterExtension(language)),
        completionCompartment.reconfigure(completionExtension(language)),
        diagnosticsCompartment.reconfigure(diagnosticsExtension(language)),
      ],
    });
  }, [
    completionCompartment,
    diagnosticsCompartment,
    gutterCompartment,
    language,
    languageCompartment,
  ]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: themeCompartment.reconfigure(themeExtension) });
  }, [themeCompartment, themeExtension]);

  useEffect(() => {
    readOnlyRef.current = readOnly;
    registeredProviderRef.current = registeredProviderRef.current
      ? { ...registeredProviderRef.current, canReplace: !readOnly }
      : null;
    if (registeredProviderRef.current)
      registerSearchProviderRef.current(registeredProviderRef.current);

    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        readOnlyCompartment.reconfigure(readOnlyExtension(readOnly)),
        contentAttributesCompartment.reconfigure(
          contentAttributesExtension(settings.spellcheck, readOnly),
        ),
      ],
    });
  }, [contentAttributesCompartment, readOnly, readOnlyCompartment, settings.spellcheck]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: wordWrapCompartment.reconfigure(
        sourceWrapExtension(settings.wordWrap, language, sourceWrap),
      ),
    });
  }, [language, settings.wordWrap, sourceWrap, wordWrapCompartment]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: invisiblesCompartment.reconfigure(invisibleCharactersExtension(showInvisibles)),
    });
  }, [invisiblesCompartment, showInvisibles]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: keymapCompartment.reconfigure(
        sourceKeymap(
          markdownToolbar,
          saveFromEditor,
          formatFromEditor,
          allowNextTabFocusRef,
          wrapInline,
          openLink,
        ),
      ),
    });
  }, [formatFromEditor, keymapCompartment, markdownToolbar, openLink, saveFromEditor, wrapInline]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (textRef.current === text && view.state.doc.toString() === text) return;
    suppressChangeRef.current = true;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    suppressChangeRef.current = false;
    textRef.current = text;
    if (searchRef.current.query) runFind(searchRef.current.query, searchRef.current.options);
  }, [runFind, text]);

  const insertLinkFromDialog = (label: string, url: string) => {
    const st = linkState;
    setLinkState(null);
    const view = viewRef.current;
    if (!view || !st || readOnlyRef.current) return;
    const md = buildMarkdownLink(st.prefix, label, url);
    view.focus();
    view.dispatch({
      changes: { from: st.start, to: st.end, insert: md },
      selection: { anchor: st.start + md.length },
      userEvent: "input",
    });
  };

  const linePrefix = (prefix: string) =>
    edit((value, start, end) => {
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      return {
        value: value.slice(0, lineStart) + prefix + value.slice(lineStart),
        start: start + prefix.length,
        end: end + prefix.length,
      };
    });

  const setHeading = (level: number) =>
    edit((value, start, end) => {
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const nextLine = value.indexOf("\n", start);
      const lineEnd = nextLine === -1 ? value.length : nextLine;
      const line = value.slice(lineStart, lineEnd);
      const stripped = line.replace(/^#{1,6}\s+/, "");
      const prefix = level === 0 ? "" : `${"#".repeat(level)} `;
      const nextLineText = prefix + stripped;
      const delta = nextLineText.length - line.length;
      return {
        value: value.slice(0, lineStart) + nextLineText + value.slice(lineEnd),
        start: start + delta,
        end: end + delta,
      };
    });

  const insertBlock = (block: string, caretOffset = block.length) =>
    edit((value, start) => {
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const prefix = start === lineStart ? "" : "\n";
      const insert = prefix + block;
      return {
        value: value.slice(0, start) + insert + value.slice(start),
        start: start + prefix.length + caretOffset,
        end: start + prefix.length + caretOffset,
      };
    });

  return (
    <>
      {linkState && (
        <LinkDialog
          initialText={linkState.text}
          onInsert={insertLinkFromDialog}
          onCancel={() => setLinkState(null)}
        />
      )}
      <div className="flex h-full min-w-0 flex-col overflow-hidden">
        {language !== "plain" && (
          <SourceEditorToolbar
            folded={sourceFolded}
            showInvisibles={showInvisibles}
            actions={sourceToolbarActions}
            onFormat={formatFromEditor}
            onToggleFold={toggleFoldAll}
            onGoToLine={() => setGoLineOpen(true)}
            onToggleInvisibles={() => setShowInvisibles((value) => !value)}
          />
        )}
        {/* Plain txt has no in-editor toolbar row — its spell-check + word-wrap toggles live in the
            app's View menu (DocActionBar), the same place md/html expose word wrap. md/html keep the
            SourceEditorToolbar / MarkdownSourceToolbar. */}
        {markdownToolbar && (
          <MarkdownSourceToolbar
            setHeading={setHeading}
            wrapInline={wrapInline}
            linePrefix={linePrefix}
            openLink={openLink}
            insertBlock={insertBlock}
            formatTables={formatTablesFromEditor}
          />
        )}
        {findBar && (
          <div className="no-print flex shrink-0 justify-end border-b border-line bg-panel px-2 py-1">
            {findBar}
          </div>
        )}
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          {goLineOpen && (
            <form
              className="absolute right-3 top-3 z-50 flex items-center gap-2 rounded border border-line bg-panel-2 px-2 py-1 font-mono text-[11px] text-muted shadow-xl"
              onSubmit={(e) => {
                e.preventDefault();
                const line = Number.parseInt(goLineValue, 10);
                if (Number.isFinite(line)) goToLine(line);
                setGoLineOpen(false);
                setGoLineValue("");
              }}
            >
              <label htmlFor="vr-source-go-line">line</label>
              <input
                id="vr-source-go-line"
                value={goLineValue}
                onChange={(e) => setGoLineValue(e.target.value)}
                className="w-20 rounded border border-line bg-ink px-2 py-1 text-paper outline-none focus:border-copper"
                inputMode="numeric"
              />
              <button
                type="submit"
                className="vr-press vr-focus rounded px-2 py-1 text-copper-hi hover:bg-panel"
              >
                go
              </button>
              <button
                type="button"
                className="vr-press vr-focus rounded px-2 py-1 hover:bg-panel hover:text-paper"
                onClick={() => {
                  setGoLineOpen(false);
                  setGoLineValue("");
                }}
              >
                close
              </button>
            </form>
          )}
          {/* data-vr-density drives the editor font-size/leading/padding via stable global CSS
              (styles/index.css). CodeMirror's per-instance EditorView.theme injection proved flaky
              for these size-critical props — its generated class could be applied while its StyleModule
              was unmounted, dropping the source font-size back to the inherited 16px. */}
          <div
            ref={hostRef}
            data-vr-density={useReadingFont ? "reading" : language === "plain" ? "plain" : "source"}
            className={`h-full w-full min-w-0 ${sourceFocusMode ? "vr-source-focus" : ""}`}
          />
        </div>
      </div>
    </>
  );
}
