import { useEffect, useRef } from "react";
import { openDevtools } from "../state/tauriBridge";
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
  /** Re-read the active doc from disk (browser-style refresh) — for non-HTML formats. HTML refresh is
   *  routed through a window event so the HtmlDocument reloads its current page + rebuilds the preview. */
  reloadActiveFromDisk: (doc: LoadedDocument) => void;
  /** Open whatever's on the clipboard (Ctrl+V / Ctrl+Shift+V): text → new draft, image → temp .bmp,
   *  files → open like drag-drop. Only fires outside a text field so editors keep their own paste. */
  openFromClipboard: () => void;
  /** Tab navigation: cycle next (+1) / previous (-1) through the open tabs. */
  cycleTab: (dir: 1 | -1) => void;
  /** Jump to the Nth open tab (0-based; the help overlay maps Ctrl+1..9). */
  jumpToTab: (index: number) => void;
  /** Reopen the most-recently-closed file/web tab (Ctrl+Shift+T). */
  reopenClosed: () => void;
  /** Reset the active surface's zoom/font size to its default (Ctrl+0). */
  resetZoom: () => void;
  /** Toggle source/text word wrap (Alt+Z). */
  toggleWordWrap: () => void;
  /** Toggle the sidebar (Ctrl+E). */
  toggleSidebar: () => void;
  /** Show the keyboard-shortcut help overlay (?). */
  showHelp: () => void;
  /** Whether the find bar is currently open (drives F3 step-vs-open). */
  findOpen: boolean;
  /** Toggle distraction-free reading (Ctrl+Shift+F) — hides sidebar + toolbars. */
  toggleDistractionFree: () => void;
}

// A focused editor/input owns its own typing keys — only modifier-driven shortcuts should preempt it,
// not bare keys like "?" or "F3".
function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== "function") return false;
  return !!el.closest("input, textarea, select, [contenteditable='true'], .cm-editor");
}

// Global keyboard map. Modifier shortcuts: Ctrl/Cmd+N new, +O open, +Shift+P palette; +F find,
// +H replace; +W close; +P print; +S save, +Shift+S save as; +Tab / +Shift+Tab cycle tabs;
// +1..9 jump to tab; +Shift+T reopen closed; +0 reset zoom; +E toggle sidebar. Bare keys (guarded
// against focused editors): Alt+Z word wrap, ? help overlay. DOCX routes save/print through its bridge.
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
  reloadActiveFromDisk,
  openFromClipboard,
  cycleTab,
  jumpToTab,
  reopenClosed,
  resetZoom,
  toggleWordWrap,
  toggleSidebar,
  showHelp,
  findOpen,
  toggleDistractionFree,
}: Options) {
  const latestRef = useRef({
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
    openFind,
    onHtmlSaveShortcut,
    reloadActiveFromDisk,
    openFromClipboard,
    cycleTab,
    jumpToTab,
    reopenClosed,
    resetZoom,
    toggleWordWrap,
    toggleSidebar,
    showHelp,
    findOpen,
    togglePalette,
    toggleDistractionFree,
  });
  latestRef.current = {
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
    openFind,
    onHtmlSaveShortcut,
    reloadActiveFromDisk,
    openFromClipboard,
    cycleTab,
    jumpToTab,
    reopenClosed,
    resetZoom,
    toggleWordWrap,
    toggleSidebar,
    showHelp,
    findOpen,
    togglePalette,
    toggleDistractionFree,
  };

  useEffect(() => {
    // Browser-style refresh: HTML re-reads its current page + rebuilds the preview (via the window
    // event HtmlDocument listens for); other disk docs re-read from disk. Always preventDefault on the
    // caller so F5/Ctrl+R never reload the whole WebView2 app (which would blow away all open tabs).
    const reloadActiveDoc = () => {
      const { active, reloadActiveFromDisk } = latestRef.current;
      if (!active) return;
      if (active.format === "html") window.dispatchEvent(new Event("viewright:html-reload"));
      else if (active.format === "web") window.dispatchEvent(new Event("viewright:web-reload"));
      else reloadActiveFromDisk(active);
    };
    const h = (e: KeyboardEvent) => {
      const latest = latestRef.current;
      // F5 / Ctrl+R — browser refresh. preventDefault unconditionally so the app shell never reloads.
      if (
        (e.key === "F5" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) ||
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r" && !e.altKey)
      ) {
        e.preventDefault();
        reloadActiveDoc();
        return;
      }
      // F12: for an HTML doc, TOGGLE ViewRight's integrated source view (same as the "source" button)
      // — not the detached WebView2 devtools window. A disk HTML file has a real source you can edit +
      // save, so the source drawer is the right inspect surface. For everything else — including a
      // localhost web preview, which has NO local source file (it's a remote dev server) — fall back to
      // the raw WebView2 devtools, the only inspect available there.
      if (e.key === "F12" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        if (latest.active?.format === "html")
          window.dispatchEvent(new Event("viewright:html-toggle-source"));
        else void openDevtools();
        return;
      }
      // Devtools chord — the ONLY inspect path that works on macOS. Bare F12 is unreachable there
      // unless the user has flipped "Use F1, F2 as standard function keys" (macOS keeps F12 as
      // volume-up by default), and even when it does arrive an HTML doc spends it on the source
      // drawer above. WebView2 supplies its own F12/Ctrl+Shift+I on Windows; WKWebView supplies
      // nothing, so without this chord the Mac build has no keyboard route to the inspector at all.
      // Accepts Cmd+Opt+I (mac convention) and Ctrl+Shift+I (Windows/Linux convention).
      // Matches e.code, NOT e.key: Option+I on a US layout emits a dead-key circumflex, so a
      // key-based comparison silently never fires.
      if ((e.metaKey || e.ctrlKey) && (e.altKey || e.shiftKey) && e.code === "KeyI") {
        e.preventDefault();
        void openDevtools();
        return;
      }
      // ── Bare-key shortcuts (no Ctrl/Cmd), suppressed while typing in an editor/input ──
      if (!e.ctrlKey && !e.metaKey) {
        // F3 / Shift+F3 step find next/previous (works even inside an editor — it's not a character).
        // If the bar is open, let it own the step; otherwise open it.
        if (e.key === "F3" && !e.altKey) {
          e.preventDefault();
          if (latest.findOpen)
            window.dispatchEvent(
              new CustomEvent("viewright:find-step", { detail: { dir: e.shiftKey ? -1 : 1 } }),
            );
          else if (latest.canOpenFind ?? !!latest.searchProvider) latest.openFind(false);
          return;
        }
        if (e.altKey && e.key.toLowerCase() === "z" && !isTypingTarget(e.target)) {
          e.preventDefault();
          latest.toggleWordWrap();
          return;
        }
        if (e.key === "?" && !e.altKey && !isTypingTarget(e.target)) {
          e.preventDefault();
          latest.showHelp();
          return;
        }
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();

      // Ctrl/Cmd+V (and the explicit Ctrl/Cmd+Shift+V) → open whatever's on the clipboard: text → a new
      // draft, an image → a temp .bmp tab, files → open like drag-drop. Suppressed inside a text field
      // so an editor's own paste keeps working there; on a viewer / the empty state, paste opens it.
      if (k === "v" && !e.altKey && !isTypingTarget(e.target)) {
        e.preventDefault();
        latest.openFromClipboard();
        return;
      }

      // ── Tab navigation (independent of the active doc) ──
      if (e.key === "Tab") {
        e.preventDefault();
        latest.cycleTab(e.shiftKey ? -1 : 1);
        return;
      }
      if (k === "t" && e.shiftKey) {
        e.preventDefault();
        latest.reopenClosed();
        return;
      }
      if (!e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        latest.jumpToTab(Number(e.key) - 1); // 9 is mapped to "last tab" by the handler
        return;
      }
      if (k === "e" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        latest.toggleSidebar();
        return;
      }

      if (k === "n") {
        e.preventDefault();
        latest.newDocument();
        return;
      }
      if (k === "o") {
        e.preventDefault();
        void latest.onOpenDialog();
        return;
      }
      if (k === "p" && e.shiftKey) {
        e.preventDefault();
        latest.togglePalette();
        return;
      }
      if (k === "f" && e.shiftKey) {
        // Distraction-free reading — checked before the find handler so Shift+F doesn't open find.
        e.preventDefault();
        latest.toggleDistractionFree();
        return;
      }
      const active = latest.active;
      if (!active) return;
      if (k === "0") {
        e.preventDefault();
        latest.resetZoom();
        return;
      }
      if (k === "f" || k === "g") {
        // Always swallow Ctrl+F AND Ctrl+G so WebView2's native find-on-page never opens (Ctrl+G is
        // the engine's "find next" and would otherwise leak the native bar inside an iframe preview).
        // Route both to ViewRight's own find; open even if the provider is still racing into place.
        e.preventDefault();
        if (latest.canOpenFind ?? !!latest.searchProvider) latest.openFind(false);
        return;
      }
      if (k === "h") {
        e.preventDefault();
        if (latest.searchProvider?.canReplace) latest.openFind(true);
        return;
      }
      if (k === "w") {
        // Close the active document (with unsaved-guard) — never let WebView2 close the window.
        e.preventDefault();
        latest.requestClose(active.path);
        return;
      }
      if (k === "p") {
        // DOCX prints through the editor bridge; route it like save so Ctrl+P works everywhere.
        if (active.format === "docx") {
          e.preventDefault();
          void latest.docxMenu?.print();
          return;
        }
        e.preventDefault();
        latest.onPrint(active);
      } else if (k === "s" && e.shiftKey) {
        e.preventDefault();
        if (capabilitiesFor(active.format).canSaveAs) latest.onSaveAs(active);
      } else if (k === "s" && active.format === "docx") {
        // Route DOCX save through the editor bridge (it no longer ships its own toolbar/keymap).
        e.preventDefault();
        void latest.docxMenu?.save();
      } else if (k === "s" && active.format === "html") {
        // One dirty page saves directly; several open the page-aware Save current / Save all chooser.
        e.preventDefault();
        latest.onHtmlSaveShortcut(active.path);
      } else if (k === "s") {
        e.preventDefault();
        if (latest.activeEditable) latest.onSave(active);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
}
