import { useEffect, useMemo, type MutableRefObject } from "react";
import { closeBrackets } from "@codemirror/autocomplete";
import { history, redo, undo } from "@codemirror/commands";
import {
  bracketMatching,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import { highlightSelectionMatches } from "@codemirror/search";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import {
  dropCursor,
  EditorView,
  highlightActiveLine,
  rectangularSelection,
} from "@codemirror/view";
import type { SearchProvider } from "../types";
import type { TextMatch } from "../searchUtils";
import type { SourceLanguage } from "./sourceFormatting";
import type { SourceEditorViewState, SourceLinkPrefix } from "./sourceEditorTypes";
import {
  completionExtension,
  contentAttributesExtension,
  diagnosticsExtension,
  gutterExtension,
  imagePasteExtension,
  invisibleCharactersExtension,
  languageExtension,
  readOnlyExtension,
  searchHighlightField,
  sourceKeymap,
  sourceWrapExtension,
} from "./sourceExtensions";
import { sourceHighlightStyle } from "./sourceTheme";

interface UseCodeMirrorSourceEditorArgs {
  allowNextTabFocusRef: MutableRefObject<boolean>;
  autoFocus: boolean;
  dispatchSearchHighlights: (matches: TextMatch[], activeIndex: number) => void;
  formatFromEditor: () => void;
  hostRef: MutableRefObject<HTMLDivElement | null>;
  initialViewState: SourceEditorViewState | null;
  language: SourceLanguage;
  markdownToolbar: boolean;
  onChangeRef: MutableRefObject<(text: string) => void>;
  onEditorReadyRef: MutableRefObject<((view: EditorView | null) => void) | undefined>;
  onSourceScrollLineRef: MutableRefObject<((line: number) => void) | undefined>;
  onViewStateChangeRef: MutableRefObject<((state: SourceEditorViewState) => void) | undefined>;
  openLink: (prefix: SourceLinkPrefix) => void;
  readOnly: boolean;
  readOnlyRef: MutableRefObject<boolean>;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  registerSearchProviderRef: MutableRefObject<(provider: SearchProvider | null) => void>;
  registeredProviderRef: MutableRefObject<SearchProvider | null>;
  replaceAndFind: (replacement: string, all: boolean) => { count: number; activeIndex: number };
  runFind: SearchProvider["find"];
  saveFromEditor: () => void;
  searchRef: MutableRefObject<{
    query: string;
    options: { matchCase: boolean; wholeWord: boolean };
    matches: TextMatch[];
    activeIndex: number;
  }>;
  settingsSpellcheck: boolean;
  settingsWordWrap: boolean;
  showInvisibles: boolean;
  sourceTypewriterMode: boolean;
  sourceWrap: boolean;
  stepSearch: (delta: number) => { count: number; activeIndex: number };
  suppressChangeRef: MutableRefObject<boolean>;
  text: string;
  textRef: MutableRefObject<string>;
  themeExtension: Extension;
  viewRef: MutableRefObject<EditorView | null>;
  wrapInline: (before: string, after: string) => void;
}

export function useCodeMirrorSourceEditor(args: UseCodeMirrorSourceEditorArgs) {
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

  useEffect(() => {
    const previousRegister = args.registerSearchProviderRef.current;
    if (previousRegister === args.registerSearchProvider) return;
    args.registerSearchProviderRef.current = args.registerSearchProvider;
    const provider = args.registeredProviderRef.current;
    if (!provider) return;
    previousRegister(null);
    args.registerSearchProvider(provider);
  }, [args.registerSearchProvider, args.registerSearchProviderRef, args.registeredProviderRef]);

  useEffect(() => {
    const host = args.hostRef.current;
    if (!host) return;
    const extensions: Extension[] = [
      history(),
      dropCursor(),
      rectangularSelection(),
      highlightActiveLine(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      completionCompartment.of(completionExtension(args.language)),
      syntaxHighlighting(sourceHighlightStyle, { fallback: true }),
      highlightSelectionMatches(),
      searchHighlightField,
      gutterCompartment.of(gutterExtension(args.language)),
      diagnosticsCompartment.of(diagnosticsExtension(args.language)),
      themeCompartment.of(args.themeExtension),
      readOnlyCompartment.of(readOnlyExtension(args.readOnly)),
      contentAttributesCompartment.of(
        contentAttributesExtension(args.settingsSpellcheck, args.readOnly),
      ),
      wordWrapCompartment.of(
        sourceWrapExtension(args.settingsWordWrap, args.language, args.sourceWrap),
      ),
      invisiblesCompartment.of(invisibleCharactersExtension(args.showInvisibles)),
      imagePasteExtension(args.language),
      EditorView.updateListener.of((update) => {
        if (update.selectionSet && args.sourceTypewriterMode) {
          const head = update.state.selection.main.head;
          update.view.dispatch({ effects: EditorView.scrollIntoView(head, { y: "center" }) });
        }
        if (!update.docChanged) return;
        const next = update.state.doc.toString();
        args.textRef.current = next;
        if (!args.suppressChangeRef.current) args.onChangeRef.current(next);
      }),
      keymapCompartment.of(
        sourceKeymap(
          args.markdownToolbar,
          args.saveFromEditor,
          args.formatFromEditor,
          args.allowNextTabFocusRef,
          args.wrapInline,
          args.openLink,
        ),
      ),
      languageCompartment.of(languageExtension(args.language)),
    ];

    const view = new EditorView({
      state: EditorState.create({
        doc: args.textRef.current,
        selection: args.initialViewState
          ? {
              anchor: Math.min(args.initialViewState.anchor, args.textRef.current.length),
              head: Math.min(args.initialViewState.head, args.textRef.current.length),
            }
          : undefined,
        extensions,
      }),
      parent: host,
    });
    args.viewRef.current = view;
    args.onEditorReadyRef.current?.(view);
    if (args.autoFocus && !args.readOnlyRef.current) {
      requestAnimationFrame(() => {
        if (args.viewRef.current === view) view.focus();
      });
    }
    const onSourceScroll = () => {
      const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop + 12);
      args.onSourceScrollLineRef.current?.(view.state.doc.lineAt(block.from).number);
    };
    view.scrollDOM.addEventListener("scroll", onSourceScroll, { passive: true });

    const onUndo = () => undo(view);
    const onRedo = () => redo(view);
    window.addEventListener("viewright:undo", onUndo);
    window.addEventListener("viewright:redo", onRedo);
    requestAnimationFrame(() => {
      if (args.viewRef.current !== view) return;
      view.requestMeasure();
      requestAnimationFrame(() => {
        if (args.viewRef.current === view) view.requestMeasure();
      });
    });
    if (args.initialViewState) {
      requestAnimationFrame(() => {
        if (args.viewRef.current === view && args.initialViewState) {
          view.scrollDOM.scrollTop = args.initialViewState.scrollTop;
          view.scrollDOM.scrollLeft = args.initialViewState.scrollLeft;
        }
      });
    }

    const provider: SearchProvider = {
      kind: "source",
      canReplace: !args.readOnlyRef.current,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: (query, options) => args.runFind(query, options),
      next: () => args.stepSearch(1),
      prev: () => args.stepSearch(-1),
      replace: (replacement) => args.replaceAndFind(replacement, false),
      replaceAll: (replacement) => args.replaceAndFind(replacement, true),
      close: () => {
        args.searchRef.current = {
          query: "",
          options: args.searchRef.current.options,
          matches: [],
          activeIndex: -1,
        };
        args.dispatchSearchHighlights([], -1);
      },
    };
    args.registeredProviderRef.current = provider;
    args.registerSearchProviderRef.current(provider);

    return () => {
      window.removeEventListener("viewright:undo", onUndo);
      window.removeEventListener("viewright:redo", onRedo);
      view.scrollDOM.removeEventListener("scroll", onSourceScroll);
      const sel = view.state.selection.main;
      args.onViewStateChangeRef.current?.({
        anchor: sel.anchor,
        head: sel.head,
        scrollTop: view.scrollDOM.scrollTop,
        scrollLeft: view.scrollDOM.scrollLeft,
      });
      args.registerSearchProviderRef.current(null);
      args.registeredProviderRef.current = null;
      args.onEditorReadyRef.current?.(null);
      view.destroy();
      if (args.viewRef.current === view) args.viewRef.current = null;
    };
  }, [
    args.allowNextTabFocusRef,
    args.autoFocus,
    args.dispatchSearchHighlights,
    args.formatFromEditor,
    args.hostRef,
    args.initialViewState,
    args.markdownToolbar,
    args.onChangeRef,
    args.onEditorReadyRef,
    args.onSourceScrollLineRef,
    args.onViewStateChangeRef,
    args.openLink,
    args.readOnlyRef,
    args.registerSearchProviderRef,
    args.registeredProviderRef,
    args.replaceAndFind,
    args.runFind,
    args.saveFromEditor,
    args.searchRef,
    args.sourceTypewriterMode,
    args.stepSearch,
    args.suppressChangeRef,
    args.textRef,
    args.viewRef,
    args.wrapInline,
    completionCompartment,
    contentAttributesCompartment,
    diagnosticsCompartment,
    gutterCompartment,
    invisiblesCompartment,
    keymapCompartment,
    languageCompartment,
    readOnlyCompartment,
    themeCompartment,
    wordWrapCompartment,
  ]);

  useEffect(() => {
    const view = args.viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        languageCompartment.reconfigure(languageExtension(args.language)),
        gutterCompartment.reconfigure(gutterExtension(args.language)),
        completionCompartment.reconfigure(completionExtension(args.language)),
        diagnosticsCompartment.reconfigure(diagnosticsExtension(args.language)),
      ],
    });
  }, [args.language, args.viewRef, completionCompartment, diagnosticsCompartment, gutterCompartment, languageCompartment]);

  useEffect(() => {
    args.viewRef.current?.dispatch({ effects: themeCompartment.reconfigure(args.themeExtension) });
  }, [args.themeExtension, args.viewRef, themeCompartment]);

  useEffect(() => {
    args.readOnlyRef.current = args.readOnly;
    args.registeredProviderRef.current = args.registeredProviderRef.current
      ? { ...args.registeredProviderRef.current, canReplace: !args.readOnly }
      : null;
    if (args.registeredProviderRef.current)
      args.registerSearchProviderRef.current(args.registeredProviderRef.current);

    const view = args.viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        readOnlyCompartment.reconfigure(readOnlyExtension(args.readOnly)),
        contentAttributesCompartment.reconfigure(
          contentAttributesExtension(args.settingsSpellcheck, args.readOnly),
        ),
      ],
    });
  }, [args.readOnly, args.readOnlyRef, args.registerSearchProviderRef, args.registeredProviderRef, args.settingsSpellcheck, args.viewRef, contentAttributesCompartment, readOnlyCompartment]);

  useEffect(() => {
    args.viewRef.current?.dispatch({
      effects: wordWrapCompartment.reconfigure(
        sourceWrapExtension(args.settingsWordWrap, args.language, args.sourceWrap),
      ),
    });
  }, [args.language, args.settingsWordWrap, args.sourceWrap, args.viewRef, wordWrapCompartment]);

  useEffect(() => {
    args.viewRef.current?.dispatch({
      effects: invisiblesCompartment.reconfigure(invisibleCharactersExtension(args.showInvisibles)),
    });
  }, [args.showInvisibles, args.viewRef, invisiblesCompartment]);

  useEffect(() => {
    args.viewRef.current?.dispatch({
      effects: keymapCompartment.reconfigure(
        sourceKeymap(
          args.markdownToolbar,
          args.saveFromEditor,
          args.formatFromEditor,
          args.allowNextTabFocusRef,
          args.wrapInline,
          args.openLink,
        ),
      ),
    });
  }, [args.allowNextTabFocusRef, args.formatFromEditor, args.markdownToolbar, args.openLink, args.saveFromEditor, args.viewRef, args.wrapInline, keymapCompartment]);

  useEffect(() => {
    const view = args.viewRef.current;
    if (!view) return;
    if (args.textRef.current === args.text && view.state.doc.toString() === args.text) return;
    args.suppressChangeRef.current = true;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: args.text } });
    args.suppressChangeRef.current = false;
    args.textRef.current = args.text;
    if (args.searchRef.current.query)
      args.runFind(args.searchRef.current.query, args.searchRef.current.options);
  }, [args.runFind, args.searchRef, args.suppressChangeRef, args.text, args.textRef, args.viewRef]);
}
