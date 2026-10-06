import { EditorView } from "@codemirror/view";
import type { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";
import { createInitialMarkdownSourceMap } from "./core/buildMarkdownSourceMap";
import { MarkdownNodeIdFactory } from "./core/MarkdownNodeIdFactory";

// Read-only oracle for compiled-app QA. User edits still travel through native editor input.
const cores = new Map<string, MarkdownDocumentCore>();

declare global {
  interface Window {
    __viewrightQaMarkdown?: {
      snapshot: (path: string) => ReturnType<MarkdownDocumentCore["snapshot"]> | null;
      freshMap: (path: string) => ReturnType<typeof createInitialMarkdownSourceMap> | null;
      documents: () => string[];
      sourceSelection: () => { anchor: number; head: number; length: number } | null;
    };
  }
}

export function observeQaMarkdownCore(path: string, core: MarkdownDocumentCore): () => void {
  cores.set(path, core);
  window.__viewrightQaMarkdown ??= Object.freeze({
    snapshot: (documentPath: string) => cores.get(documentPath)?.snapshot() ?? null,
    freshMap: (documentPath: string) => {
      const snapshot = cores.get(documentPath)?.snapshot();
      return snapshot
        ? createInitialMarkdownSourceMap(
            snapshot.logicalSource,
            snapshot.revision,
            new MarkdownNodeIdFactory("qa-fresh-map"),
          )
        : null;
    },
    documents: () => [...cores.keys()],
    sourceSelection: () => {
      const node = document.querySelector('[data-vr-pane-state="active"] .cm-content');
      const view = node ? EditorView.findFromDOM(node as HTMLElement) : null;
      return view
        ? {
            anchor: view.state.selection.main.anchor,
            head: view.state.selection.main.head,
            length: view.state.doc.length,
          }
        : null;
    },
  });
  return () => {
    if (cores.get(path) === core) cores.delete(path);
  };
}
