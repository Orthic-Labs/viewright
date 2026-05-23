import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Sidebar } from "./Sidebar";
import { Toolbar } from "./Toolbar";
import { DocActionBar } from "./DocActionBar";
import { CommandPalette, type PaletteItem } from "./CommandPalette";
import { QuitConfirm, CloseConfirm, ConflictReload, StatusBar, EmptyState } from "./chrome";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useSettings } from "../settings/settings";
import { THEMES } from "../settings/themes";
import { DocumentRouter } from "../documents/DocumentRouter";
import type { DocxMenuApi } from "../documents/docx/menuApi";
import { SettingsPanel } from "../settings/SettingsPanel";
import { FindBar } from "./FindBar";
import {
  baseName,
  displayTitle,
  docTitle,
  formatFromPath,
  isUnsupportedBinary,
  isUntitled,
  untitledTitle,
  type LoadedDocument,
  type ViewMode,
  type ViewMeta,
  type SearchProvider,
} from "../documents/types";
import {
  openFileDialog,
  readDocument,
  watchFile,
  writeDocument,
  writeDocumentBytes,
  saveFileDialog,
  openKnownFile,
  onAppEvent,
  getInitialOpenPath,
  inTauri,
} from "../state/bridge";
import { listRecent, togglePin as dbTogglePin, recordRecent, saveViewState, isPinnedPath, type FileEntry } from "../state/library";
import { capabilitiesFor } from "../documents/capabilities";

const draftKey = (path: string) => `rr.draft.${path}`;

// Print streams the PDF bytes from the asset URL into a same-origin blob iframe — a cross-origin
// asset.localhost frame would block contentWindow.print(). One transient load on explicit print only.
async function printPdf(assetUrl: string) {
  let objUrl: string;
  try {
    objUrl = URL.createObjectURL(await fetch(assetUrl).then((r) => r.blob()));
  } catch {
    return;
  }
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  iframe.src = objUrl;
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      /* ignore */
    }
    setTimeout(() => {
      URL.revokeObjectURL(objUrl);
      iframe.remove();
    }, 60000);
  };
  document.body.appendChild(iframe);
}

export function App() {
  const [openDocs, setOpenDocs] = useState<LoadedDocument[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [views, setViews] = useState<Record<string, ViewMode>>({});
  const [edits, setEdits] = useState<Record<string, string>>({}); // unsaved txt content per path
  // Synchronous mirror of `edits`. The rich TXT editor serializes on a 200ms debounce and onChange
  // sets state asynchronously, so a save/close firing in the same tick as the last keystroke would
  // read stale React state. Save and dirty checks read this ref instead, and writeEdits keeps both
  // in lockstep so the ref is always current the instant onChange runs.
  const editsRef = useRef<Record<string, string>>({});
  const writeEdits = useCallback((updater: (prev: Record<string, string>) => Record<string, string>) => {
    editsRef.current = updater(editsRef.current);
    setEdits(editsRef.current);
  }, []);

  // Per-format view state (text/markdown/html scroll, PDF page/zoom/fit), persisted per file so a
  // reopen restores the visible location. contentScrollRef is the outer scroll container for the
  // non-PDF viewers (PDF scrolls internally and reports page/zoom/fit through its own callback).
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const viewMetaRef = useRef<Record<string, ViewMeta>>({});
  const viewsRef = useRef<Record<string, ViewMode>>({});
  const viewSaveTimer = useRef<number | null>(null);

  const persistViewMeta = useCallback((path: string) => {
    if (isUntitled(path)) return;
    if (viewSaveTimer.current) window.clearTimeout(viewSaveTimer.current);
    viewSaveTimer.current = window.setTimeout(() => {
      void saveViewState(path, viewsRef.current[path] ?? "preview", viewMetaRef.current[path]);
    }, 400);
  }, []);
  const [pinnedPaths, setPinnedPaths] = useState<Set<string>>(() => new Set());
  const [recents, setRecents] = useState<FileEntry[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { settings, update } = useSettings();
  const [error, setError] = useState<string | null>(null);

  const selfSaved = useRef<Set<string>>(new Set());
  const untitledSeq = useRef(1);
  const hydrated = useRef(false); // becomes true once the launch restore has read the saved session
  const docxSaver = useRef<(() => Promise<ArrayBuffer | null>) | null>(null);
  const [docxDirty, setDocxDirty] = useState<Set<string>>(new Set());
  const [docxMenu, setDocxMenu] = useState<DocxMenuApi | null>(null);
  const [confirmClose, setConfirmClose] = useState<string | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null); // file changed on disk while dirty

  const [searchProvider, setSearchProvider] = useState<SearchProvider | null>(null);
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [replaceMode, setReplaceMode] = useState(false);

  useEffect(() => {
    setFindBarOpen(false);
    setReplaceMode(false);
  }, [activePath]);

  // Restore the saved scroll position for the active non-PDF doc once its content is in the DOM.
  // Best-effort for tall async-rendered content (e.g. Markdown); PDF restores page/zoom internally.
  useEffect(() => {
    const el = contentScrollRef.current;
    if (!el || !activePath) return;
    const doc = openDocs.find((d) => d.path === activePath);
    if (!doc || doc.format === "pdf") return;
    const target = viewMetaRef.current[activePath]?.scroll ?? 0;
    const raf = requestAnimationFrame(() => {
      el.scrollTop = target;
    });
    return () => cancelAnimationFrame(raf);
  }, [activePath, openDocs]);

  const markSelfSaved = useCallback((path: string) => {
    selfSaved.current.add(path);
    setTimeout(() => selfSaved.current.delete(path), 1500);
  }, []);

  // DOCX: the embedded editor's File→Save hands us bytes; write them to the file in place.
  const onDocxSave = useCallback(
    async (path: string, buffer: ArrayBuffer) => {
      try {
        await writeDocumentBytes(path, buffer);
        markSelfSaved(path);
        setDocxDirty((s) => {
          if (!s.has(path)) return s;
          const n = new Set(s);
          n.delete(path);
          return n;
        });
      } catch (e) {
        setError(String(e));
      }
    },
    [markSelfSaved],
  );

  const onDocxChange = useCallback((path: string) => {
    setDocxDirty((s) => (s.has(path) ? s : new Set(s).add(path)));
  }, []);

  const refreshLibrary = useCallback(async () => {
    setRecents(await listRecent());
  }, []);

  const activate = useCallback(async (path: string) => {
    setActivePath(path);
    if (!isUntitled(path)) await watchFile(path);
  }, []);

  const open = useCallback(
    async (path: string) => {
      setError(null);
      if (isUnsupportedBinary(path)) {
        setError(`ReadRight can't open ${path.split(".").pop()?.toUpperCase()} files yet. Supported: Markdown, text, PDF, HTML, Word (.docx).`);
        return;
      }
      try {
        const loaded = await readDocument(path);
        setOpenDocs((prev) => (prev.some((d) => d.path === path) ? prev.map((d) => (d.path === path ? loaded : d)) : [...prev, loaded]));
        setViews((v) => ({ ...v, [path]: v[path] ?? loaded.lastView ?? "preview" }));
        viewsRef.current[path] = viewsRef.current[path] ?? loaded.lastView ?? "preview";
        viewMetaRef.current[path] = loaded.viewMeta ?? {};
        await activate(path);
        await recordRecent(loaded);
        const pinnedNow = await isPinnedPath(loaded.path);
        setPinnedPaths((prev) => {
          const next = new Set(prev);
          if (pinnedNow) next.add(loaded.path);
          else next.delete(loaded.path);
          return next;
        });
        await refreshLibrary();
      } catch (e) {
        setError(String(e));
      }
    },
    [activate, refreshLibrary],
  );

  const openRecent = useCallback(
    async (entry: FileEntry) => {
      const path = await openKnownFile(entry.path);
      if (!path) return;
      if (openDocs.some((d) => d.path === path)) return activate(path);
      return open(path);
    },
    [openDocs, activate, open],
  );

  const onOpenDialog = useCallback(async () => {
    const path = await openFileDialog();
    if (path) await open(path);
  }, [open]);

  const newDocument = useCallback(() => {
    const path = `untitled:${untitledSeq.current++}`;
    const doc: LoadedDocument = { path, displayName: docTitle(path), format: "txt", content: "" };
    setOpenDocs((prev) => [...prev, doc]);
    writeEdits((e) => ({ ...e, [path]: "" }));
    setViews((v) => ({ ...v, [path]: "preview" }));
    setActivePath(path);
  }, [writeEdits]);

  const doClose = useCallback(
    (path: string) => {
      const remaining = openDocs.filter((d) => d.path !== path);
      setOpenDocs(remaining);
      if (activePath === path) setActivePath(remaining.length ? remaining[remaining.length - 1].path : null);
      // Closing an untitled buffer discards it (no backing file) — drop its cached draft.
      if (isUntitled(path)) localStorage.removeItem(draftKey(path));
      setDocxDirty((s) => {
        if (!s.has(path)) return s;
        const n = new Set(s);
        n.delete(path);
        return n;
      });
    },
    [openDocs, activePath],
  );

  const isDirty = useCallback(
    (doc: LoadedDocument) => {
      if (doc.format === "docx") return docxDirty.has(doc.path);
      // Read the synchronous mirror so a save/close in the same tick as a keystroke sees the latest
      // text. Reactivity is preserved because every edit also calls setEdits, which re-renders.
      return (editsRef.current[doc.path] ?? doc.content) !== doc.content;
    },
    [docxDirty],
  );

  // Closing a tab with unsaved changes prompts Save / Don't Save / Cancel (Notepad/Word-style).
  const requestClose = useCallback(
    (path: string) => {
      const doc = openDocs.find((d) => d.path === path);
      if (doc && isDirty(doc)) {
        // A DOCX's live bytes exist only in its mounted editor — activate it so the dialog's Save works.
        if (doc.format === "docx" && path !== activePath) setActivePath(path);
        setConfirmClose(path);
      } else doClose(path);
    },
    [openDocs, isDirty, doClose, activePath],
  );

  const onTogglePin = useCallback(
    async (path: string) => {
      if (isUntitled(path)) return; // can't pin an unsaved doc
      const doc = openDocs.find((d) => d.path === path);
      const entry: FileEntry = { path, displayName: baseName(path), format: doc?.format ?? formatFromPath(path) };
      const pinnedNow = await dbTogglePin(entry);
      setPinnedPaths((prev) => {
        const next = new Set(prev);
        if (pinnedNow) next.add(path);
        else next.delete(path);
        return next;
      });
      await refreshLibrary();
    },
    [openDocs, refreshLibrary],
  );

  const onChangeView = useCallback(
    async (next: ViewMode) => {
      if (!activePath) return;
      setViews((v) => ({ ...v, [activePath]: next }));
      viewsRef.current[activePath] = next;
      if (!isUntitled(activePath)) await saveViewState(activePath, next, viewMetaRef.current[activePath]);
    },
    [activePath],
  );

  // Capture the non-PDF scroll position for the active doc (PDF reports its own page/zoom/fit).
  const onContentScroll = useCallback(() => {
    const el = contentScrollRef.current;
    if (!el || !activePath || isUntitled(activePath)) return;
    const doc = openDocs.find((d) => d.path === activePath);
    if (!doc || doc.format === "pdf") return;
    viewMetaRef.current[activePath] = { ...(viewMetaRef.current[activePath] ?? {}), scroll: el.scrollTop };
    persistViewMeta(activePath);
  }, [activePath, openDocs, persistViewMeta]);

  // Merge PDF view state (page/zoom/fit) reported by the viewer, and persist it.
  const onPdfViewState = useCallback(
    (m: ViewMeta) => {
      if (!activePath) return;
      viewMetaRef.current[activePath] = { ...(viewMetaRef.current[activePath] ?? {}), ...m };
      persistViewMeta(activePath);
    },
    [activePath, persistViewMeta],
  );

  // --- TXT editing -------------------------------------------------------

  const onTxtChange = useCallback((path: string, content: string, text: string) => {
    writeEdits((e) => ({ ...e, [path]: text }));
    // Persist only never-saved buffers. Existing file drafts contain document content and
    // should not sit in renderer storage after the file has been closed.
    if (!isUntitled(path)) return;
    if (text === content) localStorage.removeItem(draftKey(path));
    else localStorage.setItem(draftKey(path), text);
  }, [writeEdits]);

  const onSave = useCallback(
    async (doc: LoadedDocument): Promise<string | null> => {
      const text = editsRef.current[doc.path] ?? doc.content;
      if (isUntitled(doc.path)) return onSaveAs(doc);
      try {
        await writeDocument(doc.path, text);
        selfSaved.current.add(doc.path);
        setTimeout(() => selfSaved.current.delete(doc.path), 1500);
        localStorage.removeItem(draftKey(doc.path));
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? { ...d, content: text } : d)));
        writeEdits((e) => ({ ...e, [doc.path]: text }));
        return doc.path;
      } catch (e) {
        setError(String(e));
        return null;
      }
    },
    [writeEdits], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // DOCX Save As: grab the live bytes from the editor, write them to a chosen path, then REPLACE the
  // active tab with the saved copy (mirrors text Save As — Word-style "you're now editing the new
  // file", not two tabs). The save dialog grants the target so the asset protocol can stream it.
  const onDocxSaveAs = useCallback(
    async (doc: LoadedDocument): Promise<string | null> => {
      const ab = await docxSaver.current?.();
      if (!ab) return null;
      const target = await saveFileDialog(baseName(doc.path), "docx");
      if (!target) return null;
      try {
        await writeDocumentBytes(target, ab);
        markSelfSaved(target);
        const loaded = await readDocument(target);
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? loaded : d)));
        setViews((v) => ({ ...v, [target]: v[doc.path] ?? "preview" }));
        setDocxDirty((s) => {
          if (!s.has(doc.path)) return s;
          const n = new Set(s);
          n.delete(doc.path);
          return n;
        });
        setActivePath(target);
        await recordRecent(loaded);
        await watchFile(target);
        await refreshLibrary();
        return target;
      } catch (e) {
        setError(String(e));
        return null;
      }
    },
    [markSelfSaved, refreshLibrary],
  );

  const onSaveAs = useCallback(
    async (doc: LoadedDocument): Promise<string | null> => {
      if (doc.format === "docx") return onDocxSaveAs(doc);
      const text = editsRef.current[doc.path] ?? doc.content;
      const target = await saveFileDialog(isUntitled(doc.path) ? "untitled.txt" : baseName(doc.path), doc.format);
      if (!target) return null;
      try {
        await writeDocument(target, text);
        markSelfSaved(target); // suppress the watcher echo from our own write on the newly-watched target
        const newDoc: LoadedDocument = { path: target, displayName: baseName(target), format: formatFromPath(target), content: text };
        setOpenDocs((prev) => prev.map((d) => (d.path === doc.path ? newDoc : d)));
        setViews((v) => ({ ...v, [target]: v[doc.path] ?? "preview" }));
        writeEdits((e) => {
          const n = { ...e };
          delete n[doc.path];
          n[target] = text;
          return n;
        });
        localStorage.removeItem(draftKey(doc.path));
        setActivePath(target);
        await recordRecent(newDoc);
        await watchFile(target);
        await refreshLibrary();
        return target;
      } catch (e) {
        setError(String(e));
        return null;
      }
    },
    [refreshLibrary, markSelfSaved, writeEdits, onDocxSaveAs],
  );

  const onPrint = useCallback((doc: LoadedDocument | null) => {
    if (doc?.format === "pdf" && doc.assetUrl) void printPdf(doc.assetUrl);
    else window.print();
  }, []);

  // Close dialog: Save → persist then close; Don't Save → discard + close; Cancel → keep open.
  const confirmSave = useCallback(async () => {
    const path = confirmClose;
    if (!path) return;
    const doc = openDocs.find((d) => d.path === path);
    if (!doc) {
      setConfirmClose(null);
      return;
    }
    if (doc.format === "docx") {
      const ab = await docxSaver.current?.();
      if (ab) {
        await onDocxSave(path, ab);
        doClose(path);
      }
      setConfirmClose(null);
      return;
    }
    const saved = await onSave(doc); // resulting path, or null if the save dialog was cancelled
    if (saved) doClose(saved);
    setConfirmClose(null);
  }, [confirmClose, openDocs, onSave, onDocxSave, doClose]);

  const confirmDontSave = useCallback(() => {
    if (confirmClose) doClose(confirmClose);
    setConfirmClose(null);
  }, [confirmClose, doClose]);

  const applyReload = useCallback((path: string) => {
    void readDocument(path)
      .then((loaded) => {
        setOpenDocs((prev) => prev.map((d) => (d.path === path ? loaded : d)));
        // Drop any cached edits for this path so the editor shows the on-disk content (clean).
        writeEdits((e) => {
          if (!(path in e)) return e;
          const n = { ...e };
          delete n[path];
          return n;
        });
      })
      .catch(() => {});
  }, [writeEdits]);

  const reload = useCallback(
    (path: string) => {
      if (selfSaved.current.has(path)) return; // ignore our own write
      // If the user has unsaved edits, never silently overwrite them — prompt for a conflict choice.
      const doc = openDocs.find((d) => d.path === path);
      if (doc && isDirty(doc)) {
        setConflict(path);
        return;
      }
      applyReload(path);
    },
    [openDocs, isDirty, applyReload],
  );

  // Persist the open-tab session (all tabs incl. untitled, + active) so it restores on next launch.
  // Guarded until after restore — otherwise the empty initial state would wipe the saved session.
  useEffect(() => {
    if (!hydrated.current) return;
    const untitledPaths = openDocs.map((d) => d.path).filter(isUntitled);
    localStorage.setItem("rr.session.open", JSON.stringify(untitledPaths));
    if (activePath && isUntitled(activePath)) localStorage.setItem("rr.session.active", activePath);
    else localStorage.removeItem("rr.session.active");
  }, [openDocs, activePath]);

  // Launch: restore only never-saved buffers. Real files must re-enter through an OS-level
  // grant (dialog, drag/drop, file association, or confirmed recent).
  useEffect(() => {
    (async () => {
      const initialOpenPath = await getInitialOpenPath();
      setRecents(await listRecent());

      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key?.startsWith("rr.draft.") && !key.startsWith("rr.draft.untitled:")) {
          localStorage.removeItem(key);
        }
      }

      let sessionPaths: string[] = [];
      try {
        const parsed = JSON.parse(localStorage.getItem("rr.session.open") ?? "[]");
        sessionPaths = Array.isArray(parsed) ? parsed.filter(isUntitled) : [];
      } catch {
        /* ignore */
      }
      const savedActive = localStorage.getItem("rr.session.active");
      const paths = [...new Set(sessionPaths)];

      for (const path of paths) {
        const draft = localStorage.getItem(draftKey(path)) ?? "";
        setOpenDocs((prev) => (prev.some((x) => x.path === path) ? prev : [...prev, { path, displayName: docTitle(path), format: "txt", content: "" }]));
        writeEdits((e) => ({ ...e, [path]: draft }));
        setViews((v) => ({ ...v, [path]: "preview" }));
        const n = parseInt(path.split(":")[1] ?? "0", 10);
        if (Number.isFinite(n) && n >= untitledSeq.current) untitledSeq.current = n + 1;
      }
      const toActivate = savedActive && isUntitled(savedActive) && paths.includes(savedActive) ? savedActive : paths[0];
      if (toActivate) await activate(toActivate);
      // Restore complete — now allow the persist effect to write future changes.
      hydrated.current = true;
      if (initialOpenPath) await open(initialOpenPath);
    })();
  }, [activate, open]);

  // OS / drag-drop / watcher events.
  useEffect(() => {
    const uns: Array<() => void> = [];
    void onAppEvent("open-file", (path) => void open(path)).then((u) => uns.push(u));
    void onAppEvent("file-changed", (path) => reload(path)).then((u) => uns.push(u));
    return () => uns.forEach((u) => u());
  }, [open, reload]);

  // Guard the window close: if any doc has unsaved changes, prompt instead of quitting.
  useEffect(() => {
    if (!inTauri()) return;
    let unlisten: (() => void) | undefined;
    let disposed = false;
    import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
      getCurrentWindow()
        .onCloseRequested((event) => {
          if (openDocs.some((d) => isDirty(d))) {
            event.preventDefault();
            setConfirmQuit(true);
          }
        })
        .then((u) => {
          if (disposed) u();
          else unlisten = u;
        });
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [openDocs, isDirty]);

  const quitNow = useCallback(async () => {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().destroy();
  }, []);

  const titleFor = useCallback(
    (doc: LoadedDocument) => (isUntitled(doc.path) ? untitledTitle(edits[doc.path] ?? "") : displayTitle(doc.path)),
    [edits],
  );

  const active = openDocs.find((d) => d.path === activePath) ?? null;
  const view = active ? views[active.path] ?? "preview" : "preview";
  // Title bar carries the extension (e.g. "notes.md"); sidebar tabs stay stripped (the badge shows type).
  const titleBarTitle = active ? (isUntitled(active.path) ? titleFor(active) : baseName(active.path)) : "ReadRight";
  const activeText = active ? edits[active.path] ?? active.content : "";
  const caps = active ? capabilitiesFor(active.format) : null;
  const activeEditable = !!caps?.canEdit;
  const activeDirty = active ? isDirty(active) : false;

  // Command palette entries: open tabs + recents + context-aware commands. Routes through
  // existing handlers — the palette is just a uniform, cross-format way to reach them.
  const paletteItems = useMemo<PaletteItem[]>(() => {
    const tabs: PaletteItem[] = openDocs.map((d) => ({ id: `tab:${d.path}`, label: titleFor(d), hint: "open tab", run: () => void activate(d.path) }));
    const recentItems: PaletteItem[] = recents.map((r) => ({ id: `recent:${r.path}`, label: displayTitle(r.displayName), hint: "recent", run: () => void openRecent(r) }));
    const cmds: PaletteItem[] = [
      { id: "cmd:new", label: "New text document", hint: "Ctrl+N", run: newDocument },
      { id: "cmd:open", label: "Open file…", hint: "Ctrl+O", run: () => void onOpenDialog() },
      { id: "cmd:settings", label: "Settings", run: () => setSettingsOpen(true) },
      { id: "cmd:contrast", label: `Contrast: ${settings.contrast === "high" ? "Normal" : "High"}`, hint: "appearance", run: () => update({ contrast: settings.contrast === "high" ? "normal" : "high" }) },
      { id: "cmd:wrap", label: `Word wrap: ${settings.wordWrap ? "Off" : "On"}`, hint: "appearance", run: () => update({ wordWrap: !settings.wordWrap }) },
      ...THEMES.map((t) => ({ id: `cmd:theme-${t.id}`, label: `Theme: ${t.name}`, hint: "theme", run: () => update({ themeId: t.id }) })),
    ];
    if (active) {
      if (activeEditable) {
        cmds.push({ id: "cmd:save", label: "Save", hint: "Ctrl+S", run: () => void onSave(active) });
        cmds.push({ id: "cmd:saveas", label: "Save As…", hint: "Ctrl+Shift+S", run: () => void onSaveAs(active) });
      }
      const c = capabilitiesFor(active.format);
      if (c.canPrintInApp) cmds.push({ id: "cmd:print", label: "Print", hint: "Ctrl+P", run: () => onPrint(active) });
      if (c.canSwitchView) {
        cmds.push({ id: "cmd:view-rendered", label: "View: Rendered", run: () => void onChangeView("preview") });
        cmds.push({ id: "cmd:view-source", label: "View: Source", run: () => void onChangeView("source") });
      }
    }
    return [...tabs, ...recentItems, ...cmds];
  }, [openDocs, recents, active, activeEditable, titleFor, activate, openRecent, newDocument, onOpenDialog, onSave, onSaveAs, onPrint, onChangeView, settings, update]);

  useGlobalShortcuts({
    active,
    activeEditable,
    searchProvider,
    canOpenFind: !!searchProvider || (active?.format === "html" && view !== "source"),
    docxMenu,
    newDocument,
    onOpenDialog,
    onPrint,
    onSave,
    onSaveAs,
    requestClose,
    togglePalette: () => setPaletteOpen((o) => !o),
    openFind: (replace: boolean) => {
      setReplaceMode(replace);
      setFindBarOpen(true);
    },
  });

  // Scroll-owning viewers place the FindBar themselves (PDF, rich-TXT, any source editor); for
  // those, App must NOT also render it. Markdown/HTML preview don't, so App renders it (HTML
  // preview registers no provider, so findBarEl is null there anyway).
  const viewerPlacesFind = !!active && (active.format === "pdf" || active.format === "txt" || view === "source");

  // The shared FindBar element (or null). Placed inside the scroll-owning viewer via the
  // DocumentRouter `findBar` prop, or at the content-region top here for Markdown preview.
  const findBarEl =
    active && findBarOpen && searchProvider ? (
      <FindBar
        provider={searchProvider}
        initialReplaceMode={replaceMode}
        onClose={() => {
          setFindBarOpen(false);
          searchProvider?.close();
        }}
      />
    ) : null;

  return (
    <div className="flex h-full w-full bg-ink text-paper">
      <Sidebar
        openDocs={openDocs}
        activePath={activePath}
        pinnedPaths={pinnedPaths}
        recents={recents}
        onActivate={activate}
        onOpenRecent={openRecent}
        onClose={requestClose}
        onTogglePin={onTogglePin}
        onOpenDialog={onOpenDialog}
        onNew={newDocument}
        onOpenSettings={() => setSettingsOpen(true)}
        titleFor={titleFor}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <Toolbar doc={active} title={titleBarTitle} view={view} onChangeView={onChangeView} />
        {active && (
          <DocActionBar
            doc={active}
            dirty={activeDirty}
            view={view}
            onSave={() => onSave(active)}
            onSaveAs={() => onSaveAs(active)}
            onPrint={() => onPrint(active)}
            onClose={() => requestClose(active.path)}
            onChangeView={onChangeView}
            docxMenu={active.format === "docx" ? docxMenu : null}
          />
        )}
        {/* Content region. Scroll-owning viewers (PDF, rich-TXT, source editor) place the FindBar
            inside their own page area via the `findBar` prop. Markdown preview has no internal
            scroll, so its find renders here at the content-region top-right (stays put on scroll). */}
        <div className="relative min-h-0 flex-1">
          {!viewerPlacesFind && findBarEl && <div className="absolute right-3 top-3 z-40">{findBarEl}</div>}
          <div ref={contentScrollRef} onScroll={onContentScroll} className="absolute inset-0 overflow-auto">
            {error && <div className="m-4 rounded border border-copper/40 p-3 font-mono text-sm text-copper-hi">{error}</div>}
            {active?.lossy && (
              <div className="mx-4 mt-4 rounded border border-copper/40 bg-copper/5 p-3 font-mono text-xs text-muted">
                This file isn’t valid UTF-8 and was decoded with replacement characters. Saving will rewrite it as UTF-8 and drop the original encoding — keep a backup if the exact bytes matter.
              </div>
            )}
            {!active && !error && <EmptyState onNew={newDocument} onOpenDialog={onOpenDialog} />}
            {active && (
              <DocumentRouter
                doc={active}
                view={view}
                text={activeText}
                onChange={(text) => onTxtChange(active.path, active.content, text)}
                onSave={() => onSave(active)}
                onDocxSave={(buf) => onDocxSave(active.path, buf)}
                onDocxChange={() => onDocxChange(active.path)}
                registerDocxSave={(fn) => (docxSaver.current = fn)}
                onDocxToolbar={setDocxMenu}
                registerSearchProvider={setSearchProvider}
                pdfInitialView={active.viewMeta}
                onPdfViewState={onPdfViewState}
                findBar={findBarEl}
                onRequestFind={() => {
                  setReplaceMode(false);
                  setFindBarOpen(true);
                }}
                onOpenPath={(p) => void open(p)}
              />
            )}
          </div>
        </div>
        {active && <StatusBar doc={active} text={activeText} />}
      </main>
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
      {paletteOpen && <CommandPalette items={paletteItems} onClose={() => setPaletteOpen(false)} />}
      {confirmClose && (
        <CloseConfirm
          title={titleFor(openDocs.find((d) => d.path === confirmClose) ?? { path: confirmClose, displayName: "", format: "txt", content: "" })}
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
    </div>
  );
}
