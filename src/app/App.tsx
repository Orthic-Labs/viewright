import {
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import { DocumentBottomBar, DocumentMenus, DocumentModeControls } from "./DocActionBar";
import { CommandPalette } from "./CommandPalette";
import { DocumentContextMenu, useDocumentContextMenu } from "./DocumentContextMenu";
import { ShortcutHelp } from "./ShortcutHelp";
import { ToastViewport } from "./ToastViewport";
import { toast } from "../state/toastBus";
import {
  QuitConfirm,
  CloseConfirm,
  HtmlCloseConfirm,
  ConflictReload,
  EmptyState,
  OpenUrlDialog,
  AppErrorNotice,
} from "./chrome";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useSettings } from "../settings/settings";
import { DocumentRouter } from "../documents/DocumentRouter";
import type { DocxMenuApi } from "../documents/docx/menuApi";
import { SettingsPanel } from "../settings/SettingsPanel";
import { baseName, formatFromPath, isUntitled } from "../documents/types";
import type { LoadedDocument, SearchProvider } from "../documents/types";
import { normalizeLivePreviewUrl } from "../documents/web/webUrl";
import { addRecentUrl } from "../state/recentUrls";
import { capabilitiesFor, isTextLike } from "../documents/capabilities";
import { useLibrary } from "./useLibrary";
import { useViewState } from "./useViewState";
import { useDocumentTabs } from "./useDocumentTabs";
import { useDocuments } from "./useDocuments";
import { useSearchController } from "./useSearchController";
import { useCommandPalette } from "./useCommandPalette";
import { useReadyShow } from "./useReadyShow";
import {
  watchFiles,
  saveFileDialog,
  writeDocument,
  readClipboardContent,
  openLinkedDocument,
  onAppEvent,
} from "../state/tauriBridge";
import { errorMessage } from "../state/errors";
import { markdownToHtml, markdownToHtmlFragment, markdownToPlainText } from "../documents/markdown/exportMarkdown";
import { checkForBackgroundUpdate, loadUpdateLicense } from "../state/updateLicense";

function localPathFromClipboardText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\r|\n/.test(trimmed)) return null;
  const unquoted = trimmed.replace(/^(['"`])(.+)\1$/, "$2").trim();
  const path = fileUrlToLocalPath(unquoted) ?? unquoted;
  const isWindowsDrive = /^[a-z]:[\\/].+/i.test(path);
  const isUnc = /^\\\\[^\\\/]+[\\\/][^\\\/]+[\\\/].+/.test(path);
  const isPosixAbsolute = /^\/[^/].+/.test(path);
  if (!isWindowsDrive && !isUnc && !isPosixAbsolute) return null;
  return formatFromPath(path) === "unknown" ? null : path;
}

function fileUrlToLocalPath(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== "file:") return null;
  const decoded = decodeURIComponent(url.pathname);
  if (/^\/[a-z]:\//i.test(decoded)) return decoded.slice(1).replace(/\//g, "\\");
  if (url.hostname) return `\\\\${url.hostname}${decoded.replace(/\//g, "\\")}`;
  return decoded;
}

function initialSidebarCollapsed() {
  if (typeof window === "undefined") return false;
  const pinned = localStorage.getItem("vr.sidebar.pinned");
  const compact = typeof window.matchMedia === "function" && window.matchMedia("(max-width: 640px)").matches;
  return pinned === "0" || compact;
}

type LiveDocumentRouterProps = Omit<ComponentProps<typeof DocumentRouter>, "text"> & {
  getEditSnapshot: (path: string) => string | undefined;
};

function LiveDocumentRouter({
  doc,
  getEditSnapshot,
  ...props
}: LiveDocumentRouterProps) {
  // Keystrokes live inside CodeMirror + editsRef and should not re-render the whole viewer tree. External
  // writes still bump App once, so this snapshot re-syncs reload/save/restore paths without subscribing
  // the active editor shell to every keypress.
  return <DocumentRouter {...props} doc={doc} text={getEditSnapshot(doc.path) ?? doc.content} />;
}

export function App() {
  // Document state + lifecycle, composed from focused hooks. useDocumentTabs owns the shared tab /
  // edit state; useViewState + useLibrary take it; useDocuments owns open/save/dirty/close + the
  // watcher/session/launch wiring. App is just the shell: compose, derive, render.
  useReadyShow(); // show the launch-hidden window after first paint (not a fixed timer)
  const tabs = useDocumentTabs();
  const { openDocs, activePath, editsRef, subscribeEdits, getEditSnapshot } = tabs;
  const viewState = useViewState(activePath, openDocs);
  const { views, contentScrollRef, onChangeView, onContentScroll, onPdfViewState } = viewState;
  const library = useLibrary(openDocs);
  const { recents, pinnedPaths, onTogglePin } = library;
  const docs = useDocuments({ tabs, viewState, library });
  const {
    activate,
    open,
    openLiveUrl,
    openRecent,
    onOpenDialog,
    newDocument,
    requestClose,
    closeAll,
    openImageSibling,
    onTxtChange,
    onSave,
    onSaveAs,
    onDocxSaveAs,
    onPrint,
    onDocxSave,
    onDocxChange,
    docxSaver,
    onImageChange,
    imageSaver,
    onEditImageExternal,
    isDirty,
    titleFor,
    error,
    setError,
    confirmClose,
    setConfirmClose,
    confirmQuit,
    setConfirmQuit,
    conflict,
    setConflict,
    confirmSave,
    confirmDontSave,
    applyReload,
    quitNow,
  } = docs;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [distractionFree, setDistractionFree] = useState(false);
  const [openUrlDialog, setOpenUrlDialog] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(initialSidebarCollapsed);
  const dragCounter = useRef(0);
  const { settings, update } = useSettings();
  const [docxMenu, setDocxMenu] = useState<DocxMenuApi | null>(null);
  const { menu: docContextMenu, close: closeDocContextMenu } = useDocumentContextMenu();
  const [zoomHud, setZoomHud] = useState<string | null>(null);
  const zoomHudTimer = useRef<number | null>(null);
  const autoUpdateCheckRan = useRef(false);
  // Durable interactive-HTML preview scroll, keyed by the html tab's entry path. Lives here (not in
  // HtmlDocument) so it survives the unmount on tab switch and is restored when you return. (Phase 1.)
  const previewScrollStore = useRef<Map<string, number>>(new Map());

  const active = openDocs.find((d) => d.path === activePath) ?? null;
  const view = active ? (views[active.path] ?? "preview") : "preview";
  const {
    searchProvider,
    registerSearchProvider,
    openFind,
    findBarEl,
    viewerPlacesFind,
    canOpenFind,
    findOpen,
  } = useSearchController(activePath, active, view, openDocs, activate);
  // Per-path, STABLE binding of the controller's `registerSearchProvider`. Each doc pane is rendered
  // inside a `.map` below, so an inline `(p) => registerSearchProvider(doc.path, p)` would be a fresh
  // function every render — and viewers (MarkdownView/MarkdownSplitPane, HTML, PDF) list their register
  // callback in effect deps, so an unstable identity re-fires those effects every render, each minting a
  // new provider object → setSearchProvider → re-render → infinite "Maximum update depth" loop. Caching
  // one bound fn per path keeps the identity stable (the controller's registerSearchProvider already is).
  const boundRegisterRef = useRef<Map<string, (provider: SearchProvider | null) => void>>(
    new Map(),
  );
  const registerSearchProviderFor = useCallback(
    (path: string) => {
      const cache = boundRegisterRef.current;
      let fn = cache.get(path);
      if (!fn) {
        fn = (provider) => registerSearchProvider(path, provider);
        cache.set(path, fn);
      }
      return fn;
    },
    [registerSearchProvider],
  );
  // Auto-evict when tabs close: compare previous openDocs to current and evict removed paths.
  const prevOpenDocsRef = useRef(openDocs);
  useEffect(() => {
    const prev = prevOpenDocsRef.current;
    if (prev !== openDocs) {
      const current = new Set(openDocs.map((d) => d.path));
      for (const doc of prev) {
        if (!current.has(doc.path)) boundRegisterRef.current.delete(doc.path);
      }
      prevOpenDocsRef.current = openDocs;
    }
  }, [openDocs]);
  // Title bar carries the extension (e.g. "notes.md"); sidebar tabs stay stripped (the badge shows extension).
  // As a function so the Toolbar's LiveTitle can recompute it live while typing an untitled doc.
  const titleBarTitleFor = useCallback(
    (d: LoadedDocument) => (d.format === "web" || isUntitled(d.path) ? titleFor(d) : baseName(d.path)),
    [titleFor],
  );
  const titleBarTitle = active ? titleBarTitleFor(active) : "ViewRight";
  // Read the live editsRef (not the debounced `edits` state) so the controlled editor + command-palette
  // text actions see the latest keystroke without App re-rendering on every keystroke.
  const activeText = active ? (editsRef.current[active.path] ?? active.content) : "";
  const activeEditable = active ? capabilitiesFor(active.format).canEdit : false;
  const activeTextLike = active ? isTextLike(active.format) : false;
  // Whole-document copy — shared by the command palette, the bottom-bar button, and the document
  // context menu's "Copy contents". Null for non-text formats (pdf/image/docx binary surfaces).
  const copyContents =
    activeTextLike && active
      ? () =>
          void navigator.clipboard
            ?.writeText(activeText)
            .then(() => toast("Document contents copied", "success"))
            .catch(() => toast("Couldn't copy to clipboard", "error"))
      : null;
  // Keep-alive: EVERY open tab stays MOUNTED (hidden when inactive) so switching never reloads
  // it — scroll, scroll-state, and a live HTML iframe are all preserved.
  const mountedDocs = openDocs;
  // Lazy first render: a restored/background tab renders its heavy viewer only once it's first
  // ACTIVATED, then stays mounted (keep-alive) so every later switch is instant. This keeps launch
  // fast — session-restore mounts placeholders for all tabs but only the active one parses up front,
  // not all N — and a never-viewed tab whose file changes on disk doesn't re-parse either.
  const renderedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (activePath) renderedRef.current.add(activePath);
  }, [activePath]);
  const hasFileDrag = (types: DataTransfer["types"] | null | undefined) => {
    if (!types) return false;
    if (typeof types.includes === "function") return types.includes("Files");
    const domStringList = types as { contains?: (type: string) => boolean };
    return typeof domStringList.contains === "function" && domStringList.contains("Files");
  };
  const reorderTabs = useCallback(
    (fromPath: string, toPath: string, position: "before" | "after" = "before") => {
      tabs.setOpenDocs((prev) => {
        const from = prev.findIndex((doc) => doc.path === fromPath);
        const to = prev.findIndex((doc) => doc.path === toPath);
        if (from < 0 || to < 0 || from === to) return prev;
        const next = [...prev];
        const [moved] = next.splice(from, 1);
        const targetAfterRemoval = from < to ? to - 1 : to;
        const insertAt = position === "after" ? targetAfterRemoval + 1 : targetAfterRemoval;
        next.splice(insertAt, 0, moved);
        return next;
      });
    },
    [tabs],
  );

  useEffect(
    () => () => {
      if (zoomHudTimer.current != null) window.clearTimeout(zoomHudTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!settings.autoCheckUpdates || autoUpdateCheckRan.current) return;
    autoUpdateCheckRan.current = true;
    let cancelled = false;
    void loadUpdateLicense()
      .then((license) => checkForBackgroundUpdate(license))
      .then((update) => {
        if (!update || cancelled) return;
        toast(`ViewRight ${update.version} is ready. Open Settings > Updates to install.`, "info");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [settings.autoCheckUpdates]);

  const onDocumentWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!(e.ctrlKey || e.metaKey) || !active) return;
    const target = e.target as HTMLElement | null;
    const sourceZoomable =
      (active.format === "md" || active.format === "mdx") && view === "source"
        ? true
        : active.format === "html" && !!target?.closest?.(".cm-editor");
    const readingZoomable =
      active.format === "txt" ||
      ((active.format === "md" || active.format === "mdx") && view !== "source");
    if (!sourceZoomable && !readingZoomable) return;
    e.preventDefault();
    e.stopPropagation();
    const key = sourceZoomable ? "sourceFontSizePx" : "fontSizePx";
    const base = sourceZoomable ? 12 : 16;
    const current = sourceZoomable ? settings.sourceFontSizePx : settings.fontSizePx;
    const min = sourceZoomable ? 10 : 12;
    const max = sourceZoomable ? 24 : 28;
    const next = Math.max(min, Math.min(max, current + (e.deltaY < 0 ? 1 : -1)));
    if (next === current) return;
    update({ [key]: next });
    setZoomHud(`${Math.round((next / base) * 100)}%`);
    if (zoomHudTimer.current != null) window.clearTimeout(zoomHudTimer.current);
    zoomHudTimer.current = window.setTimeout(() => setZoomHud(null), 900);
  };

  // HTML site-session props for the router. Sub-page buffers + apply counter come from tabs; the
  // dirty-page list is derived (reads the synchronous mirror); the handlers are stable from useDocuments.
  // Per-html-tab session props (keyed by the tab's entry path), so each warm html pane is wired to its
  // OWN session — not the active one. (Was a single active-only object before keep-alive.)
  const htmlPropsFor = (entryPath: string) => ({
    pageBuffers: tabs.htmlPages[entryPath] ?? {},
    applyNonce: tabs.htmlApplyNonce[entryPath] ?? 0,
    dirtyPagePaths: docs.htmlDirtyPages(entryPath).map((d) => d.path),
    onEnsurePage: docs.ensureHtmlPage,
    onPageChange: docs.setHtmlPageEdited,
    onSetActivePage: docs.setHtmlActive,
    onSavePage: docs.saveHtmlPage,
    onDiscardPage: docs.discardHtmlPage,
    onReloadFromDisk: docs.reload,
    // Durable preview scroll, per tab (still useful for the rare offload / app restart).
    initialPreviewScrollY: previewScrollStore.current.get(entryPath) ?? 0,
    onPreviewScroll: (y: number) => previewScrollStore.current.set(entryPath, y),
  });
  // Watch EVERY open file-backed tab plus each HTML session's visited sub-pages, in the one watcher.
  // An external edit to ANY of them (active or background) arrives via the `file-changed` event and
  // reloads that tab when it happens — so tab activation is a pure state change (no re-stat /
  // reload-on-switch) and a background tab is already fresh by the time you click it. Keyed on the
  // sorted path set so it re-arms only when a tab opens/closes/navigates, not on every keystroke.
  const watchKey = useMemo(() => {
    const files = openDocs.filter((d) => d.format !== "web" && !isUntitled(d.path)).map((d) => d.path);
    const subPages = Object.values(tabs.htmlPages).flatMap((session) => Object.keys(session));
    return [...new Set([...files, ...subPages])].sort().join("|");
  }, [openDocs, tabs.htmlPages]);
  useEffect(() => {
    void watchFiles(watchKey ? watchKey.split("|") : []);
  }, [watchKey]);

  // Open an explicit URL preview as a VR web tab. Sources: the Open URL dialog/clipboard, a
  // new-window link in a URL preview (Rust → "viewright:open-url" Tauri event), and web links
  // followed from document previews (bridge → "viewright:open-url-tab").
  useEffect(() => {
    const openUrlInTab = (url: string, background = false) => {
      addRecentUrl(url);
      void openLiveUrl(url, { background });
    };
    const onWindowOpen = (e: Event) => {
      const detail = (e as CustomEvent<string | { url: string; background?: boolean }>).detail;
      // Detail is a bare url (normal click → foreground) or { url, background } (new-tab gesture).
      if (typeof detail === "string" && detail) openUrlInTab(detail);
      else if (detail && typeof detail === "object" && detail.url)
        openUrlInTab(detail.url, !!detail.background);
    };
    window.addEventListener("viewright:open-url-tab", onWindowOpen);

    let un: (() => void) | undefined;
    let cancelled = false;
    void onAppEvent("viewright:open-url", openUrlInTab).then((u) => {
      if (cancelled) u();
      else un = u;
    });
    return () => {
      cancelled = true;
      un?.();
      window.removeEventListener("viewright:open-url-tab", onWindowOpen);
    };
  }, [openLiveUrl]);

  // Open from clipboard: files copied in Explorer (CF_HDROP) open like a drag-drop; nothing → a toast.
  const openFromClipboard = useCallback(async () => {
    const clip = await readClipboardContent();
    switch (clip.kind) {
      case "files":
        for (const p of clip.paths) void open(p);
        return;
      case "image":
        void open(clip.path);
        return;
      case "text":
        if (normalizeLivePreviewUrl(clip.text)) {
          addRecentUrl(clip.text.trim());
          void openLiveUrl(clip.text);
          return;
        }
        {
          const localPath = localPathFromClipboardText(clip.text);
          if (localPath) {
            const granted = await openLinkedDocument(localPath).catch((e) => {
              setError(errorMessage(e));
              return null;
            });
            if (granted) void open(granted);
            return;
          }
        }
        docs.duplicateAsDraft(clip.text, "Pasted from clipboard");
        return;
      default:
        toast("Nothing on the clipboard to open", "info");
    }
  }, [open, openLiveUrl, docs]);

  const paletteItems = useCommandPalette({
    openDocs,
    recents,
    active,
    activeEditable,
    titleFor,
    activate,
    openRecent,
    newDocument,
    onOpenDialog,
    onOpenUrl: () => setOpenUrlDialog(true),
    onSave,
    onSaveAs,
    onPrint,
    docxMenu,
    onChangeView,
    settings,
    update,
    openSettings: () => setSettingsOpen(true),
    reopenClosed: docs.reopenLastClosed,
    showHelp: () => setHelpOpen(true),
    copyContents,
    duplicate: activeTextLike && active ? () => docs.duplicateAsDraft(activeText) : null,
    exportMarkdown:
      active && (active.format === "md" || active.format === "mdx")
        ? (target: "html" | "txt") => {
            const stem = baseName(active.path).replace(/\.(md|mdx|markdown)$/i, "");
            const output =
              target === "html"
                ? markdownToHtml(activeText, stem)
                : markdownToPlainText(activeText);
            void saveFileDialog(
              `${stem}.${target === "html" ? "html" : "txt"}`,
              target === "html" ? "html" : "txt",
            ).then((path) => {
              if (!path) return;
              writeDocument(path, output)
                .then(() => toast(`Exported ${baseName(path)}`, "success"))
                .catch((e) => toast(`Export failed: ${errorMessage(e)}`, "error"));
            });
          }
        : null,
    copyRendered:
      active && (active.format === "md" || active.format === "mdx")
        ? () => {
            // Copy the RENDERED markdown for pasting elsewhere: rich HTML (same remark pipeline as the
            // preview) so formatting survives in email/docs/chat, plus a plain-text fallback. Degrade to
            // text-only if the clipboard can't take an HTML item.
            const html = markdownToHtmlFragment(activeText);
            const text = markdownToPlainText(activeText);
            const clip = navigator.clipboard;
            const ok = () => toast("Rendered Markdown copied", "success");
            const fail = () => toast("Couldn't copy to clipboard", "error");
            if (clip?.write && typeof ClipboardItem !== "undefined") {
              void clip
                .write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })])
                .then(ok)
                .catch(() => void clip.writeText(text).then(ok).catch(fail));
            } else {
              void clip?.writeText(text).then(ok).catch(fail);
            }
          }
        : null,
  });

  // Tab navigation operates on the visible open-tab order; Ctrl+9 maps to the last tab (browser-style).
  const cycleTab = (dir: 1 | -1) => {
    if (openDocs.length < 2) return;
    const i = openDocs.findIndex((d) => d.path === activePath);
    const n = openDocs.length;
    activate(openDocs[((((i < 0 ? 0 : i) + dir) % n) + n) % n].path);
  };
  const jumpToTab = (index: number) => {
    if (!openDocs.length) return;
    const target = index === 8 ? openDocs.length - 1 : index;
    const doc = openDocs[target];
    if (doc) activate(doc.path);
  };

  useGlobalShortcuts({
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
    togglePalette: () => setPaletteOpen((o) => !o),
    openFind,
    onHtmlSaveShortcut: docs.onHtmlSaveShortcut,
    reloadActiveFromDisk: (doc: LoadedDocument) => docs.reload(doc.path),
    openFromClipboard,
    cycleTab,
    jumpToTab,
    reopenClosed: docs.reopenLastClosed,
    resetZoom: () => update({ fontSizePx: 16, sourceFontSizePx: 12 }),
    toggleWordWrap: () => update({ wordWrap: !settings.wordWrap }),
    toggleSidebar: () => window.dispatchEvent(new CustomEvent("viewright:toggle-sidebar")),
    showHelp: () => setHelpOpen(true),
    findOpen,
    toggleDistractionFree: () =>
      setDistractionFree((on) => {
        if (!on) toast("Distraction-free — press Esc or Ctrl+Shift+F to exit", "info");
        return !on;
      }),
  });

  // Esc leaves distraction-free reading (when nothing else owns Esc).
  useEffect(() => {
    if (!distractionFree) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !settingsOpen && !paletteOpen && !helpOpen && !openUrlDialog) {
        e.preventDefault();
        setDistractionFree(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [distractionFree, settingsOpen, paletteOpen, helpOpen, openUrlDialog]);

  // Stabilized chrome props so the memoized Sidebar/Toolbar/DocumentBottomBar skip the per-keystroke
  // App re-render — a keystroke goes through writeEditsLive (editsRef + a per-path notify), so App does
  // NOT re-render at all; the bottom bar self-updates via its own subscribeEdits subscription. Slots are
  // memoized on the data they actually read.
  const handleOpenUrl = useCallback(() => setOpenUrlDialog(true), []);
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const bottomBarSave = useCallback(() => {
    if (!active) return;
    if (active.format === "html") void docs.onHtmlSaveShortcut(active.path);
    else void onSave(active);
  }, [active, docs, onSave]);
  const bottomBarClose = useCallback(() => {
    if (active) requestClose(active.path);
  }, [active, requestClose]);
  const bottomBarEditExternal = useCallback(() => {
    if (active) onEditImageExternal(active);
  }, [active, onEditImageExternal]);
  const menuSlot = useMemo(
    () =>
      active ? (
        <DocumentMenus
          doc={active}
          view={view}
          onSave={() => (active.format === "html" ? docs.onHtmlSaveShortcut(active.path) : onSave(active))}
          onSaveAs={() => onSaveAs(active)}
          onPrint={() => onPrint(active)}
          onChangeView={onChangeView}
          docxMenu={active.format === "docx" ? docxMenu : null}
        />
      ) : null,
    [active, view, docxMenu, onChangeView, onSave, onSaveAs, onPrint, docs],
  );
  const modeSlot = useMemo(
    () => (active ? <DocumentModeControls doc={active} view={view} onChangeView={onChangeView} /> : null),
    [active, view, onChangeView],
  );

  return (
    <div
      className="flex h-full w-full bg-[var(--chrome)] text-paper"
      onDragEnter={(e) => {
        if (hasFileDrag(e.dataTransfer?.types)) {
          e.preventDefault();
          dragCounter.current++;
          setDragOver(true);
        }
      }}
      onDragOver={(e) => {
        if (hasFileDrag(e.dataTransfer?.types)) {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDragLeave={(e) => {
        if (dragOver || hasFileDrag(e.dataTransfer?.types)) {
          e.preventDefault();
          dragCounter.current--;
          if (dragCounter.current <= 0) {
            dragCounter.current = 0;
            setDragOver(false);
          }
        }
      }}
      onDrop={() => {
        dragCounter.current = 0;
        setDragOver(false);
      }}
    >
      {dragOver && (
        <div className="fixed inset-0 z-[100] pointer-events-none flex items-center justify-center bg-copper/10 border-2 border-dashed border-copper/50">
          <div className="rounded-lg bg-panel-2 px-6 py-4 shadow-2xl border border-copper/30 font-mono text-sm text-copper-hi">
            Drop to open
          </div>
        </div>
      )}
      {/* Keyboard/screen-reader users can jump straight past the sidebar + toolbars to the document. */}
      <a href="#vr-main-content" className="vr-skip-link">
        Skip to content
      </a>
      {!distractionFree && (
        <Sidebar
          openDocs={openDocs}
          activePath={activePath}
          pinnedPaths={pinnedPaths}
          recents={recents}
          onActivate={activate}
          onOpenRecent={openRecent}
          onClose={requestClose}
          onCloseAll={closeAll}
          onTogglePin={onTogglePin}
          onReorderTabs={reorderTabs}
          onOpenDialog={onOpenDialog}
          onOpenUrl={handleOpenUrl}
          onOpenClipboard={openFromClipboard}
          onNew={newDocument}
          onOpenSettings={handleOpenSettings}
          onCollapsedChange={setSidebarCollapsed}
          titleFor={titleFor}
          subscribeEdits={subscribeEdits}
          getEditSnapshot={getEditSnapshot}
        />
      )}
      <main className="flex min-w-0 flex-1 flex-col">
        {!distractionFree && (
          <Toolbar
            doc={active}
            title={titleBarTitle}
            compute={titleBarTitleFor}
            subscribeEdits={subscribeEdits}
            getEditSnapshot={getEditSnapshot}
            sidebarCollapsed={sidebarCollapsed}
            menuSlot={menuSlot}
            modeSlot={modeSlot}
          />
        )}
        {/* Content region. Scroll-owning viewers (PDF, DOCX, source editors) place the FindBar
            inside their own page area via the `findBar` prop. Markdown preview has no internal
            scroll, so its find renders here at the content-region top-right (stays put on scroll). */}
        <div
          data-vr-content-plane
          className="relative min-h-0 flex-1 overflow-hidden bg-[var(--reader-surface)]"
        >
          {/* Active-tab overlays live at the region level (above the per-tab scroll panes). HTML renders
              its own nav chrome, so the find bar clears it; Markdown preview has none, so top-3. */}
          {!viewerPlacesFind && findBarEl && (
            <div
              className={`absolute right-3 z-40 ${active?.format === "html" ? "top-[3.25rem]" : "top-3"}`}
            >
              {findBarEl}
            </div>
          )}
          {zoomHud && (
            <div className="pointer-events-none absolute right-4 top-4 z-50 rounded border border-line bg-panel-2 px-2 py-1 font-mono text-xs text-muted shadow-xl">
              {zoomHud}
            </div>
          )}
          {!active && (
            <div className="absolute inset-0 overflow-auto bg-[var(--reader-surface)] outline-none">
              <EmptyState
                onNew={newDocument}
                onOpenDialog={onOpenDialog}
                onOpenUrl={() => setOpenUrlDialog(true)}
                onOpenClipboard={openFromClipboard}
                recents={recents}
                onOpenRecent={openRecent}
              />
            </div>
          )}
          {/* One scroll pane per MOUNTED tab. Inactive panes stay in layout with visibility:hidden —
              React keeps their state (DOM, iframe, scroll), and WebView2 doesn't discard srcdoc
              iframes the way it can on display:none transitions. Only the active pane owns the
              shared scroll ref + wheel/scroll handlers. */}
          {mountedDocs.map((doc) => {
            const isActive = doc.path === activePath;
            const dView = views[doc.path] ?? "preview";
            const dTextLike = isTextLike(doc.format);
            // Render the viewer once the tab has been activated at least once; until then the pane is an
            // empty (hidden) keep-alive slot. Avoids parsing every restored tab on launch.
            const hasRendered = isActive || renderedRef.current.has(doc.path);
            return (
              <div
                key={doc.tabKey ?? doc.path}
                // Hide inactive panes with VISIBILITY, never `display:none`: WebView2/Chromium reloads a
                // srcdoc iframe when its subtree goes display:none→visible (the React component stays
                // mounted, but the iframe content is discarded and re-run — the "reload on switch" bug).
                // visibility:hidden keeps the iframe alive; the active pane sits on top (z-index) and is
                // the only one that takes pointer/scroll/focus.
                aria-hidden={!isActive}
                id={isActive ? "vr-main-content" : undefined}
                tabIndex={isActive ? -1 : undefined}
                ref={isActive ? contentScrollRef : undefined}
                onScroll={isActive ? onContentScroll : undefined}
                onWheelCapture={isActive ? onDocumentWheel : undefined}
                {...(isActive ? { "data-document-scroll": "" } : {})}
                style={
                  isActive
                    ? { zIndex: 1 }
                    : { visibility: "hidden", zIndex: 0, pointerEvents: "none" }
                }
                className="absolute inset-0 overflow-auto outline-none"
              >
                {!hasRendered ? null : (
                <>
                {dTextLike && doc.lossy ? (
                  <div className="mx-4 mt-4 rounded border border-copper/40 bg-copper/5 p-3 font-mono text-xs text-muted">
                    This file couldn’t be decoded cleanly even after detecting its encoding (
                    {doc.encoding}); some bytes were shown as replacement characters. Keep a backup
                    if the exact bytes matter.
                  </div>
                ) : (
                  dTextLike &&
                  doc.encoding &&
                  doc.encoding !== "UTF-8" && (
                    <div className="mx-4 mt-4 rounded border border-line bg-panel/40 p-3 font-mono text-xs text-muted">
                      Detected <span className="text-copper-hi">{doc.encoding}</span> encoding.
                      ViewRight preserves it when you save (it switches to UTF-8 only if you add
                      characters that encoding can’t represent).
                    </div>
                  )
                )}
                <LiveDocumentRouter
                  doc={doc}
                  active={isActive}
                  view={dView}
                  getEditSnapshot={getEditSnapshot}
                  onChange={(text) => onTxtChange(doc.path, doc.content, text)}
                  onSave={() => onSave(doc)}
                  onDocxSave={(buf) => {
                    if (isUntitled(doc.path)) {
                      void onDocxSaveAs(doc, buf);
                    } else {
                      void onDocxSave(doc.path, buf);
                    }
                  }}
                  onDocxChange={() => onDocxChange(doc.path)}
                  registerDocxSave={isActive ? (fn) => { docxSaver.current = fn; } : () => {}}
                  registerImageSave={isActive ? (fn) => { imageSaver.current = fn; } : () => {}}
                  onDocxToolbar={isActive ? setDocxMenu : () => {}}
                  onImageChange={() => onImageChange(doc.path)}
                  onOpenImageSibling={openImageSibling}
                  registerSearchProvider={registerSearchProviderFor(doc.path)}
                  pdfInitialView={doc.viewMeta}
                  onPdfViewState={isActive ? onPdfViewState : () => {}}
                  findBar={isActive ? findBarEl : undefined}
                  onChangeView={onChangeView}
                  onRequestFind={() => openFind(false)}
                  onOpenPath={(p, opts) => void open(p, opts)}
                  onMdxImportGranted={docs.trackMdxGrant}
                  html={htmlPropsFor(doc.path)}
                />
                </>
                )}
              </div>
            );
          })}
        </div>
        {active && !distractionFree && (
          <DocumentBottomBar
            doc={active}
            isDirty={isDirty}
            subscribeEdits={subscribeEdits}
            getEditSnapshot={getEditSnapshot}
            // docx/image dirty isn't in editsRef; pass it as a primitive (App re-renders on those state
            // changes). Text dirty is derived live inside the bar from its subscription.
            nonTextDirty={active.format === "docx" || active.format === "image" ? isDirty(active) : false}
            onSave={bottomBarSave}
            onClose={bottomBarClose}
            onEditImageExternal={bottomBarEditExternal}
            docxMenu={active.format === "docx" ? docxMenu : null}
          />
        )}
      </main>
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
      {paletteOpen && <CommandPalette items={paletteItems} onClose={() => setPaletteOpen(false)} />}
      {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}
      {docContextMenu && (
        <DocumentContextMenu
          menu={docContextMenu}
          onClose={closeDocContextMenu}
          onCopyContents={copyContents}
        />
      )}
      <ToastViewport />
      {openUrlDialog && (
        <OpenUrlDialog
          onOpen={(input) => {
            setOpenUrlDialog(false);
            const localPath = localPathFromClipboardText(input);
            if (localPath) {
              void openLinkedDocument(localPath).then((readablePath) => open(readablePath ?? localPath));
              return;
            }
            addRecentUrl(input);
            void openLiveUrl(input);
          }}
          onCancel={() => setOpenUrlDialog(false)}
        />
      )}
      {error && <AppErrorNotice message={error} onClose={() => setError(null)} />}
      {confirmClose && (
        <CloseConfirm
          title={titleFor(
            openDocs.find((d) => d.path === confirmClose) ?? {
              path: confirmClose,
              displayName: "",
              format: "txt",
              content: "",
            },
          )}
          onSave={confirmSave}
          onDontSave={confirmDontSave}
          onCancel={() => setConfirmClose(null)}
        />
      )}
      {confirmQuit && <QuitConfirm onQuit={quitNow} onCancel={() => setConfirmQuit(false)} />}
      {conflict && (
        <ConflictReload
          name={baseName(conflict)}
          onReload={() => {
            applyReload(conflict);
            setConflict(null);
          }}
          onKeep={() => setConflict(null)}
        />
      )}
      {docs.htmlConfirm && (
        <HtmlCloseConfirm
          title={baseName(docs.htmlConfirm.entryPath)}
          mode={docs.htmlConfirm.mode}
          activeName={baseName(
            tabs.htmlActivePage[docs.htmlConfirm.entryPath] ?? docs.htmlConfirm.entryPath,
          )}
          dirtyNames={docs.htmlDirtyPages(docs.htmlConfirm.entryPath).map((d) => d.name)}
          onSaveCurrent={docs.htmlSaveCurrent}
          onSaveAll={docs.htmlSaveAll}
          onDiscardAll={docs.htmlDiscardAll}
          onCancel={docs.htmlConfirmCancel}
        />
      )}
      {docs.htmlConflict && (
        <ConflictReload
          name={baseName(docs.htmlConflict.pagePath)}
          onReload={docs.htmlConflictReload}
          onKeep={docs.htmlConflictKeep}
        />
      )}
    </div>
  );
}

