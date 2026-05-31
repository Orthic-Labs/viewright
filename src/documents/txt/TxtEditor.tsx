import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { Compartment, EditorState, RangeSetBuilder, StateEffect, StateField, type Extension } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from "@codemirror/commands";
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { bracketMatching, foldGutter, foldKeymap, HighlightStyle, indentOnInput, LanguageDescription, syntaxHighlighting } from "@codemirror/language";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { markdown } from "@codemirror/lang-markdown";
import { highlightSelectionMatches } from "@codemirror/search";
import {
  Decoration,
  EditorView,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
  type DecorationSet,
} from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import type { SearchProvider } from "../types";
import { useSettings } from "../../settings/settings";
import { LinkDialog } from "./LinkDialog";
import { MarkdownSourceToolbar } from "./MarkdownSourceToolbar";
import { findLiteralMatches, type TextMatch } from "../searchUtils";

interface Props {
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
  /** Mono for source/code editing; reading font for plain txt. */
  mono?: boolean;
  /** Show the markdown formatting bar (txt + md/mdx source). Parity with new Notepad / md editors. */
  markdownToolbar?: boolean;
  /** Read-only source view (no edit/replace) — used by HTML Code mode for a navigated, non-entry page. */
  readOnly?: boolean;
  /** Source language profile. Markdown gets toolbar-aware shortcuts; HTML gets HTML parsing; plain is for TXT. */
  language?: "markdown" | "html" | "plain";
  registerSearchProvider: (provider: SearchProvider | null) => void;
  /** Shared FindBar element (or null), floated top-right inside the editor area. */
  findBar?: ReactNode;
  initialViewState?: SourceEditorViewState | null;
  onViewStateChange?: (state: SourceEditorViewState) => void;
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
    return { value: v.slice(0, s) + before + after + v.slice(e), start: s + before.length, end: s + before.length };
  }
  const cs = s + lead.length + before.length;
  return { value: v.slice(0, s) + lead + before + core + after + trail + v.slice(e), start: cs, end: cs + core.length };
}

/** Build a Markdown link/image token from the dialog's Display text + Address. Exported for tests. */
export function buildMarkdownLink(prefix: "[" | "![", text: string, url: string) {
  return `${prefix}${text || (prefix === "![" ? "image" : "link")}](${url})`;
}

const setSearchHighlights = StateEffect.define<{ matches: TextMatch[]; activeIndex: number }>();
const sourceTone = {
  text: "var(--paper)",
  tag: "color-mix(in srgb, var(--copper) 88%, var(--paper) 12%)",
  attribute: "color-mix(in srgb, var(--accent-2) 76%, var(--paper) 24%)",
  value: "color-mix(in srgb, var(--accent-2) 88%, var(--paper) 12%)",
  punctuation: "color-mix(in srgb, var(--muted) 82%, var(--paper) 18%)",
  comment: "color-mix(in srgb, var(--muted-2) 76%, var(--paper) 24%)",
  literal: "color-mix(in srgb, var(--copper-hi) 88%, var(--paper) 12%)",
};
const sourceHighlightStyle = HighlightStyle.define([
  { tag: [t.content], color: sourceTone.text },
  { tag: [t.tagName, t.heading, t.keyword, t.operatorKeyword], color: sourceTone.tag },
  { tag: [t.attributeName, t.propertyName, t.variableName], color: sourceTone.attribute },
  { tag: [t.string, t.attributeValue, t.url], color: sourceTone.value },
  { tag: [t.number, t.atom], color: sourceTone.literal },
  { tag: [t.comment, t.docComment], color: sourceTone.comment, fontStyle: "italic" },
  { tag: [t.angleBracket, t.operator, t.punctuation, t.separator], color: sourceTone.punctuation },
  { tag: t.link, color: sourceTone.tag, textDecoration: "underline" },
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
]);
const searchHighlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    value = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setSearchHighlights)) value = buildSearchDecorations(effect.value.matches, effect.value.activeIndex);
    }
    return value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

function buildSearchDecorations(matches: TextMatch[], activeIndex: number): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  matches.forEach((match, index) => {
    if (match.end <= match.start) return;
    builder.add(
      match.start,
      match.end,
      Decoration.mark({
        class: index === activeIndex ? "cm-vr-searchMatch cm-vr-searchMatchActive" : "cm-vr-searchMatch",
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

function gutterExtension(language: "markdown" | "html" | "plain"): Extension[] {
  if (language === "plain") return [];
  return [lineNumbers(), foldGutter(), highlightActiveLineGutter()];
}

function editorDensity(language: "markdown" | "html" | "plain") {
  return language === "plain"
    ? { fontSize: "13px", lineHeight: "1.58", contentPadding: "14px 20px 72px" }
    : { fontSize: "12px", lineHeight: "1.46", contentPadding: "10px 14px 72px 14px" };
}

function viewRightTheme(language: "markdown" | "html" | "plain"): Extension {
  const density = editorDensity(language);
  return EditorView.theme({
    "&": {
      height: "100%",
      backgroundColor: "transparent",
      color: "var(--paper)",
      fontSize: density.fontSize,
      letterSpacing: "0",
    },
    ".cm-scroller": {
      fontFamily: "var(--font-mono)",
      fontSize: density.fontSize,
      lineHeight: density.lineHeight,
      overflow: "auto",
      textAlign: "left",
      textRendering: "optimizeLegibility",
    },
    ".cm-content": {
      minHeight: "100%",
      minWidth: "max-content",
      padding: density.contentPadding,
      caretColor: "var(--copper)",
      tabSize: "2",
    },
    ".cm-line": {
      padding: "0",
      color: "var(--paper)",
    },
    ".cm-gutters": {
      backgroundColor: "color-mix(in srgb, var(--panel) 72%, var(--ink) 28%)",
      color: "color-mix(in srgb, var(--muted) 82%, var(--paper) 18%)",
      borderRight: "1px solid color-mix(in srgb, var(--line) 78%, transparent)",
      fontSize: "11.5px",
    },
    ".cm-gutter": {
      minWidth: "1.75rem",
    },
    ".cm-lineNumbers .cm-gutterElement": {
      minWidth: "1.65rem",
      padding: "0 0.35rem 0 0.2rem",
      fontVariantNumeric: "tabular-nums",
    },
    ".cm-foldGutter": {
      minWidth: "0.65rem",
    },
    ".cm-foldGutter .cm-gutterElement": {
      color: "var(--muted-2)",
      padding: "0 0.15rem 0 0",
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
    ".cm-vr-searchMatch": {
      backgroundColor: "color-mix(in srgb, var(--copper) 30%, transparent)",
      borderRadius: "2px",
    },
    ".cm-vr-searchMatchActive": {
      backgroundColor: "color-mix(in srgb, var(--copper-hi) 46%, transparent)",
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
      color: "var(--muted)",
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
  return wordWrap ? EditorView.lineWrapping : [];
}

function sourceWrapExtension(wordWrap: boolean, language: "markdown" | "html" | "plain"): Extension {
  return language === "plain" ? wordWrapExtension(wordWrap) : [];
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
          { key: "Mod-b", run: () => (wrapInline("**", "**"), true) },
          { key: "Mod-i", run: () => (wrapInline("*", "*"), true) },
          { key: "Mod-k", run: () => (openLink("["), true) },
        ]
      : []),
    ...defaultKeymap,
    ...historyKeymap,
    ...closeBracketsKeymap,
    ...completionKeymap,
    ...foldKeymap,
  ]);
}

export function TextEditor({
  text,
  onChange,
  onSave,
  markdownToolbar = false,
  readOnly = false,
  language = markdownToolbar ? "markdown" : "plain",
  registerSearchProvider,
  findBar,
  initialViewState = null,
  onViewStateChange,
}: Props) {
  const { settings } = useSettings();
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const allowNextTabFocusRef = useRef(false);
  const suppressChangeRef = useRef(false);
  const textRef = useRef(text);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onViewStateChangeRef = useRef(onViewStateChange);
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
  const searchRef = useRef<{ query: string; options: { matchCase: boolean; wholeWord: boolean }; matches: TextMatch[]; activeIndex: number }>({
    query: "",
    options: { matchCase: false, wholeWord: false },
    matches: [],
    activeIndex: -1,
  });
  // Link/image insertion via the shared Notepad-style dialog (Display text + Address).
  const [linkState, setLinkState] = useState<{ start: number; end: number; text: string; prefix: "[" | "![" } | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);
  useEffect(() => {
    onViewStateChangeRef.current = onViewStateChange;
  }, [onViewStateChange]);
  useEffect(() => {
    const previousRegister = registerSearchProviderRef.current;
    if (previousRegister === registerSearchProvider) return;
    registerSearchProviderRef.current = registerSearchProvider;
    const provider = registeredProviderRef.current;
    if (!provider) return;
    previousRegister(null);
    registerSearchProvider(provider);
  }, [registerSearchProvider]);

  const edit = useCallback((fn: (value: string, start: number, end: number) => { value: string; start: number; end: number }) => {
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
  }, []);

  const wrapInline = useCallback((before: string, after: string) => edit((value, start, end) => applyInlineWrap(value, start, end, before, after)), [edit]);

  const openLink = useCallback((prefix: "[" | "![") => {
    const view = viewRef.current;
    if (!view || readOnlyRef.current) return;
    const sel = view.state.selection.main;
    setLinkState({ start: sel.from, end: sel.to, text: view.state.sliceDoc(sel.from, sel.to), prefix });
  }, []);

  const saveFromEditor = useCallback(() => {
    onSaveRef.current();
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
    view.dispatch({
      effects: active
        ? [setSearchHighlights.of({ matches, activeIndex }), EditorView.scrollIntoView(active.start, { y: "center" })]
        : setSearchHighlights.of({ matches, activeIndex }),
      selection,
    });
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
      if (!view || readOnlyRef.current) return { count: cur.matches.length, activeIndex: cur.activeIndex };
      const matches = all ? findLiteralMatches(view.state.doc.toString(), cur.query, cur.options) : cur.matches[cur.activeIndex] ? [cur.matches[cur.activeIndex]] : [];
      if (matches.length) {
        view.dispatch({
          changes: matches.map((match) => ({ from: match.start, to: match.end, insert: replacement })),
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
      themeCompartment.of(viewRightTheme(language)),
      readOnlyCompartment.of(readOnlyExtension(readOnly)),
      contentAttributesCompartment.of(contentAttributesExtension(settings.spellcheck, readOnly)),
      wordWrapCompartment.of(sourceWrapExtension(settings.wordWrap, language)),
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return;
        const next = update.state.doc.toString();
        textRef.current = next;
        if (!suppressChangeRef.current) onChangeRef.current(next);
      }),
      keymapCompartment.of(sourceKeymap(markdownToolbar, saveFromEditor, allowNextTabFocusRef, wrapInline, openLink)),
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
        searchRef.current = { query: "", options: searchRef.current.options, matches: [], activeIndex: -1 };
        dispatchSearchHighlights([], -1);
      },
    };
    registeredProviderRef.current = provider;
    registerSearchProviderRef.current(provider);

    return () => {
      const sel = view.state.selection.main;
      onViewStateChangeRef.current?.({
        anchor: sel.anchor,
        head: sel.head,
        scrollTop: view.scrollDOM.scrollTop,
        scrollLeft: view.scrollDOM.scrollLeft,
      });
      registerSearchProviderRef.current(null);
      registeredProviderRef.current = null;
      view.destroy();
      if (viewRef.current === view) viewRef.current = null;
    };
  }, [
    contentAttributesCompartment,
    completionCompartment,
    dispatchSearchHighlights,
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
      ],
    });
  }, [completionCompartment, gutterCompartment, language, languageCompartment]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: themeCompartment.reconfigure(viewRightTheme(language)) });
  }, [language, themeCompartment]);

  useEffect(() => {
    readOnlyRef.current = readOnly;
    registeredProviderRef.current = registeredProviderRef.current ? { ...registeredProviderRef.current, canReplace: !readOnly } : null;
    if (registeredProviderRef.current) registerSearchProviderRef.current(registeredProviderRef.current);

    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        readOnlyCompartment.reconfigure(readOnlyExtension(readOnly)),
        contentAttributesCompartment.reconfigure(contentAttributesExtension(settings.spellcheck, readOnly)),
      ],
    });
  }, [contentAttributesCompartment, readOnly, readOnlyCompartment, settings.spellcheck]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: wordWrapCompartment.reconfigure(sourceWrapExtension(settings.wordWrap, language)) });
  }, [language, settings.wordWrap, wordWrapCompartment]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: keymapCompartment.reconfigure(sourceKeymap(markdownToolbar, saveFromEditor, allowNextTabFocusRef, wrapInline, openLink)) });
  }, [keymapCompartment, markdownToolbar, openLink, saveFromEditor, wrapInline]);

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
      return { value: value.slice(0, lineStart) + prefix + value.slice(lineStart), start: start + prefix.length, end: end + prefix.length };
    });

  const setHeading = (level: number) =>
    edit((value, start, end) => {
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const nextLine = value.indexOf("\n", start);
      const lineEnd = nextLine === -1 ? value.length : nextLine;
      const line = value.slice(lineStart, lineEnd);
      const stripped = line.replace(/^#{1,6}\s+/, "");
      const prefix = level === 0 ? "" : "#".repeat(level) + " ";
      const nextLineText = prefix + stripped;
      const delta = nextLineText.length - line.length;
      return { value: value.slice(0, lineStart) + nextLineText + value.slice(lineEnd), start: start + delta, end: end + delta };
    });

  const insertBlock = (block: string, caretOffset = block.length) =>
    edit((value, start) => {
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const prefix = start === lineStart ? "" : "\n";
      const insert = prefix + block;
      return { value: value.slice(0, start) + insert + value.slice(start), start: start + prefix.length + caretOffset, end: start + prefix.length + caretOffset };
    });

  return (
    <>
      {linkState && <LinkDialog initialText={linkState.text} onInsert={insertLinkFromDialog} onCancel={() => setLinkState(null)} />}
      <div className="flex h-full flex-col">
        {markdownToolbar && <MarkdownSourceToolbar setHeading={setHeading} wrapInline={wrapInline} linePrefix={linePrefix} openLink={openLink} insertBlock={insertBlock} />}
        <div className="relative min-h-0 flex-1">
          {findBar && <div className="absolute right-3 top-3 z-40">{findBar}</div>}
          <div ref={hostRef} className="h-full w-full" />
        </div>
      </div>
    </>
  );
}
