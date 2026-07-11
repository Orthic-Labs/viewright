import {
  defaultKeymap,
  historyKeymap,
  indentLess,
  indentMore,
  toggleComment,
} from "@codemirror/commands";
import {
  autocompletion,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import {
  foldGutter,
  foldKeymap,
  LanguageDescription,
} from "@codemirror/language";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { markdown } from "@codemirror/lang-markdown";
import { linter, lintKeymap } from "@codemirror/lint";
import {
  Decoration,
  EditorView,
  gutter,
  GutterMarker,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  WidgetType,
  type BlockInfo,
  type DecorationSet,
} from "@codemirror/view";
import {
  EditorSelection,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Extension,
} from "@codemirror/state";
import type { MutableRefObject } from "react";
import type { TextMatch } from "../searchUtils";
import {
  buildImageEmbed,
  sourceDiagnostics,
  type SourceLanguage,
} from "./sourceFormatting";

export const setSearchHighlights =
  StateEffect.define<{ matches: TextMatch[]; activeIndex: number }>();

export const searchHighlightField = StateField.define<DecorationSet>({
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

export function invisibleCharactersExtension(enabled: boolean): Extension[] {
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
      builder.add(i, i + 1, Decoration.replace({ widget: new InvisibleCharWidget("\u00b7") }));
    else if (char === "\t")
      builder.add(i, i + 1, Decoration.replace({ widget: new InvisibleCharWidget("\u2192") }));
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

export function languageExtension(language: SourceLanguage): Extension[] {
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

export function visualSourceLineSelection(view: EditorView, pos: number) {
  const cursor = EditorSelection.cursor(pos);
  return {
    anchor: view.moveToLineBoundary(cursor, false, true).head,
    head: view.moveToLineBoundary(cursor, true, true).head,
  };
}

function selectSourceLine(view: EditorView, line: BlockInfo, event: MouseEvent) {
  const contentRect = view.contentDOM.getBoundingClientRect();
  const hit = view.posAtCoords({ x: contentRect.left + 1, y: event.clientY }, false);
  const pos = Math.max(line.from, Math.min(line.to, hit ?? line.from));
  view.dispatch({
    selection: visualSourceLineSelection(view, pos),
    scrollIntoView: true,
    userEvent: "select.pointer",
  });
  view.focus();
}

function selectLineFromGutter(view: EditorView, line: BlockInfo, event: Event): boolean {
  if (!(event instanceof MouseEvent) || event.button !== 0) return false;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest(".cm-foldGutter")) return false;
  selectSourceLine(view, line, event);
  event.preventDefault();
  return true;
}

class LineSelectMarker extends GutterMarker {
  toDOM(): Node {
    const span = document.createElement("span");
    span.setAttribute("aria-hidden", "true");
    return span;
  }
}

const lineSelectMarker = new LineSelectMarker();
const plainLineSelectGutter = gutter({
  class: "cm-lineSelectGutter",
  lineMarker: () => lineSelectMarker,
  domEventHandlers: {
    mousedown: selectLineFromGutter,
  },
});

export function gutterExtension(language: SourceLanguage): Extension[] {
  if (language === "plain") return [plainLineSelectGutter];
  return [
    lineNumbers({ domEventHandlers: { mousedown: selectLineFromGutter } }),
    foldGutter(),
    highlightActiveLineGutter(),
  ];
}

export function readOnlyExtension(readOnly: boolean): Extension[] {
  return [EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)];
}

export function contentAttributesExtension(spellcheck: boolean, readOnly: boolean): Extension {
  return EditorView.contentAttributes.of({
    spellcheck: String(spellcheck && !readOnly),
    "aria-label": "Source editor",
  });
}

function wordWrapExtension(wordWrap: boolean): Extension[] {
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

export function sourceWrapExtension(
  wordWrap: boolean,
  language: SourceLanguage,
  sourceWrap: boolean,
): Extension[] {
  return language === "plain" ? wordWrapExtension(wordWrap) : wordWrapExtension(sourceWrap);
}

export function imagePasteExtension(language: SourceLanguage): Extension[] {
  if (language === "plain") return [];
  return [
    EditorView.domEventHandlers({
      paste(event, view) {
        const items = event.clipboardData?.items;
        if (!items) return false;
        const image = Array.from(items).find(
          (it) => it.kind === "file" && it.type.startsWith("image/"),
        );
        const file = image?.getAsFile();
        if (!file) return false;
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
    }),
  ];
}

export function diagnosticsExtension(language: SourceLanguage): Extension[] {
  if (language === "plain") return [];
  return [linter((view) => sourceDiagnostics(language, view.state.doc.toString()), { delay: 350 })];
}

export function completionExtension(language: SourceLanguage): Extension {
  return autocompletion({
    activateOnTyping: language !== "plain",
    defaultKeymap: false,
    icons: false,
  });
}

export function sourceKeymap(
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
