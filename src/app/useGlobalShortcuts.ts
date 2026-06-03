import { useEffect } from "react";
import { capabilitiesFor } from "../documents/capabilities";
import type { LoadedDocument, SearchProvider } from "../documents/types";
import type { DocxMenuApi } from "../documents/docx/menuApi";

interface Options {
  active: LoadedDocument | null;
  activeEditable: boolean;
  searchProvider: SearchProvider | null;
  canOpenFind?: boolean;
  docxMenu: DocxMenuApi | null;
  newDocument: () => void;
  onOpenDialog: () => void;
  onPrint: (doc: LoadedDocument | null) => void;
  onSave: (doc: LoadedDocument) => void;
  onSaveAs: (doc: LoadedDocument) => void;
  requestClose: (path: string) => void;
  togglePalette: () => void;
  openFind: (replace: boolean) => void;
  /** HTML Ctrl+S: one dirty page saves directly; several open the page-aware chooser. */
  onHtmlSaveShortcut: (entryPath: string) => void;
}

// Global keyboard map: Ctrl/Cmd+N new, +O open (always); +Shift+P palette; +F find, +H replace;
// +W close; +P print; +S save, +Shift+S save as (active doc). DOCX routes save/print/find through
// its editor bridge. Extracted from App so the shell composition isn't carrying the keymap inline.
export function useGlobalShortcuts({
  active,
  activeEditable,
  searchProvider,
  canOpenFind,
  docxMenu,
  newDocument,
  onOpenDialog,
  onPrint,
  onSave,
  onSaveAs,
  requestClose,
  togglePalette,
  openFind,
  onHtmlSaveShortcut,
}: Options) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === "n") {
        e.preventDefault();
        newDocument();
        return;
      }
      if (k === "o") {
        e.preventDefault();
        void onOpenDialog();
        return;
      }
      if (k === "p" && e.shiftKey) {
        e.preventDefault();
        togglePalette();
        return;
      }
      if (!active) return;
      if (k === "f" || k === "g") {
        // Always swallow Ctrl+F AND Ctrl+G so WebView2's native find-on-page never opens (Ctrl+G is
        // the engine's "find next" and would otherwise leak the native bar inside an iframe preview).
        // Route both to ViewRight's own find; open even if the provider is still racing into place.
        e.preventDefault();
        if (canOpenFind ?? !!searchProvider) openFind(false);
        return;
      }
      if (k === "h") {
        e.preventDefault();
        if (searchProvider?.canReplace) openFind(true);
        return;
      }
      if (k === "w") {
        // Close the active document (with unsaved-guard) — never let WebView2 close the window.
        e.preventDefault();
        requestClose(active.path);
        return;
      }
      if (k === "p") {
        // DOCX prints through the editor bridge; route it like save so Ctrl+P works everywhere.
        if (active.format === "docx") {
          e.preventDefault();
          void docxMenu?.print();
          return;
        }
        e.preventDefault();
        onPrint(active);
      } else if (k === "s" && e.shiftKey) {
        e.preventDefault();
        if (capabilitiesFor(active.format).canSaveAs) onSaveAs(active);
      } else if (k === "s" && active.format === "docx") {
        // Route DOCX save through the editor bridge (it no longer ships its own toolbar/keymap).
        e.preventDefault();
        void docxMenu?.save();
      } else if (k === "s" && active.format === "html") {
        // One dirty page saves directly; several open the page-aware Save current / Save all chooser.
        e.preventDefault();
        onHtmlSaveShortcut(active.path);
      } else if (k === "s") {
        e.preventDefault();
        if (activeEditable) onSave(active);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [active, activeEditable, canOpenFind, docxMenu, newDocument, onOpenDialog, onPrint, onSave, onSaveAs, requestClose, searchProvider, togglePalette, openFind, onHtmlSaveShortcut]);
}
