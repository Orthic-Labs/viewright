import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { formatFromPath, type SearchProvider, type SearchResult, type ViewMode } from "../types";
import { grantRelativeFile, openExternal, openFileDialog } from "../../state/bridge";
import {
  buildInteractivePreviewHtml,
  extractInlineStyleCss,
  INTERACTIVE_HTML_SCROLL,
  isInteractiveFindOpen,
  isInteractiveFindResult,
  isInteractiveHtmlLinkMessage,
  postInteractiveFindClear,
  postInteractiveFindQuery,
  postInteractiveFindStep,
  postLiveCss,
} from "./htmlInteractive";
import { HtmlViewer } from "./HtmlViewer";
import { isLocalRelative, joinRel } from "./htmlInline";
import { TextEditor } from "../txt/TxtEditor";
import { useSettings } from "../../settings/settings";
import type { HtmlPageBuffer } from "../../app/useDocumentTabs";
import { BlockedLinkPrompt, HtmlNavChrome, InteractiveStopped, PreviewMessage, type Viewport } from "./HtmlDocumentChrome";

// Compare two HTML strings ignoring inline <style> contents: a CSS-only edit yields equal results,
// so the live preview can hot-apply that CSS instead of doing a (script-restarting) full rebuild.
function structuralPart(html: string): string {
  return html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "<style></style>");
}

interface Props {
  /** The originally-opened file. Its folder is the trusted site root; never changes as you navigate. */
  entryPath: string;
  /** Shared ViewMode; for HTML only interactive (default) / preview (Safe) apply now — Code is gone,
   *  replaced by the in-place source drawer below. A stale persisted "source" falls back to interactive. */
  view: ViewMode;
  /** Live, editable source of the ENTRY doc (owned by App via the shared edits buffer). */
  text: string;
  onChange: (text: string) => void;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  onRequestFind?: () => void;
  /** Open a non-HTML linked doc (pdf/md/…) as its own ViewRight tab. */
  onOpenPath?: (path: string) => void;

  // ── HTML site session (sub-page buffers live at App level; see useDocumentTabs) ──
  /** Editable buffers for navigated (non-entry) pages in this session, keyed by absolute path. */
  pageBuffers: Record<string, HtmlPageBuffer>;
  /** Bumped by App on save/apply/discard — the signal to rebuild the preview from the current buffer. */
  applyNonce: number;
  /** Absolute paths of every dirty page in this session (entry + subs) — drives the page dirty marker. */
  dirtyPagePaths: string[];
  /** Seed a sub-page buffer from disk on first visit (no-op for the entry / already-loaded page). */
  onEnsurePage: (entryPath: string, pagePath: string) => void;
  /** Edit a page's buffer (entry routes to onChange; subs to App's per-page buffer). */
  onPageChange: (entryPath: string, pagePath: string, text: string) => void;
  /** Report the in-site page currently shown (App needs it for Ctrl+S targeting). */
  onSetActivePage: (entryPath: string, pagePath: string) => void;
  /** Save one page to disk (entry or sub). */
  onSavePage: (entryPath: string, pagePath: string) => void;
  /** Revert one page's buffer to its on-disk content. */
  onDiscardPage: (entryPath: string, pagePath: string) => void;
}

/**
 * One tab = one local-site session. The tab is identified by `entryPath`; `activePath` is the page
 * currently shown and may roam to sub-pages as the user navigates (always under the entry folder —
 * Rust enforces containment). Switching modes/opening the source drawer keeps this component mounted,
 * so the nav stack and every page's edit buffer survive.
 *
 * Editing model (browser "Overrides"-style): the source drawer edits each page's buffer; the preview
 * reloads only on Save/Apply/navigation (not per keystroke), so a running scripted page keeps its
 * state. CSS edits hot-apply live via a postMessage bridge (Interactive only) — matching DevTools.
 */
export function HtmlDocument({
  entryPath,
  view,
  text,
  onChange,
  registerSearchProvider,
  onRequestFind,
  onOpenPath,
  pageBuffers,
  applyNonce,
  dirtyPagePaths,
  onEnsurePage,
  onPageChange,
  onSetActivePage,
  onSavePage,
  onDiscardPage,
}: Props) {
  const { settings } = useSettings();
  // Changes when the palette changes; rebuilds the iframe so its baked scrollbar colors follow the
  // active theme (a separate document can't read the app's live CSS vars).
  const themeKey = `${settings.themeId}:${settings.customPrimary ?? ""}`;
  const sessionId = useMemo(
    () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`),
    [],
  );
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const mappedLinks = useRef<Map<string, string>>(new Map());
  const [activePath, setActivePath] = useState(entryPath);
  const [history, setHistory] = useState<string[]>([entryPath]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [pendingFragment, setPendingFragment] = useState<string | null>(null); // #anchor to scroll to after a cross-page nav
  const [srcDoc, setSrcDoc] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [nonce, setNonce] = useState(0); // bumped by Reload to force a rebuild
  const [stopped, setStopped] = useState(false); // Stop unmounts the iframe → halts its scripts/timers
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<{ href: string; reason: string } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // The content the preview currently renders. Updated only on navigation, save/apply (applyNonce),
  // a sub-page's disk load completing, and Reload — NOT on every keystroke, so the running page keeps
  // its state while you edit. Live CSS still hot-applies between these via the bridge (Interactive).
  const [applied, setApplied] = useState("");
  const [drawerWidth, setDrawerWidth] = useState(460); // px; user-draggable via the splitter
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const splitRef = useRef<HTMLDivElement>(null);
  const scrollYRef = useRef(0); // last scroll position reported by the iframe, restored across live rebuilds
  // Find in the sandboxed preview is async (postMessage round-trip): each find/step posts a requestId,
  // and the matching FIND_RESULT resolves the stored promise. A timeout clears stragglers.
  const findReqRef = useRef(0);
  const findPendingRef = useRef<Map<number, (r: SearchResult) => void>>(new Map());

  // Drag the splitter to resize the source drawer (its width is measured from the row's right edge).
  const startResize = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = splitRef.current;
    if (!container) return;
    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      setDrawerWidth(Math.max(280, Math.min(rect.width - 360, rect.right - ev.clientX)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  const mode: "interactive" | "preview" = view === "preview" ? "preview" : "interactive";
  const onEntry = activePath === entryPath;
  // Live, editable source for the active page: the entry's shared text, else its sub-page buffer.
  const activeBuffer = onEntry ? text : pageBuffers[activePath]?.edited ?? "";
  const activeDirty = dirtyPagePaths.includes(activePath);
  const subLoaded = onEntry || !!pageBuffers[activePath];
  // Key that flips when the preview SHOULD reload: navigation, a sub-page finishing its disk load,
  // and any save/apply/discard (applyNonce). Edits to the buffer do not change it.
  const appliedKey = `${activePath}|${onEntry ? "entry" : subLoaded ? "loaded" : "loading"}|${applyNonce}`;

  // Seed the sub-page buffer on navigation, and report the active page up to App.
  useEffect(() => {
    if (!onEntry) onEnsurePage(entryPath, activePath);
    onSetActivePage(entryPath, activePath);
  }, [activePath, onEntry, entryPath, onEnsurePage, onSetActivePage]);

  // Snapshot the active page's current buffer into `applied` when (and only when) the preview should
  // reload. Reading the latest buffer here is intentional — between key changes the buffer can move
  // freely without disturbing the rendered preview.
  useEffect(() => {
    setApplied(onEntry ? text : pageBuffers[activePath]?.edited ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedKey]);

  // Build the sandboxed interactive srcDoc from the APPLIED snapshot (not the live buffer).
  useEffect(() => {
    if (mode !== "interactive") return;
    let cancelled = false;
    setError(null);
    void buildInteractivePreviewHtml(applied, activePath, sessionId, entryPath, pendingFragment ?? undefined, scrollYRef.current)
      .then((built) => {
        if (cancelled) return;
        setSrcDoc(built);
        setReloadKey((n) => n + 1);
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [mode, applied, activePath, sessionId, entryPath, nonce, themeKey, pendingFragment]);

  // Live CSS hot-apply (Interactive only): debounce the live buffer, extract its inline <style> CSS,
  // and push it into the running iframe via postMessage — no reload, so scripts/state survive. HTML
  // structure and JS changes still wait for Save (the rebuild above). Mirrors DevTools' live CSS.
  useEffect(() => {
    if (mode !== "interactive" || !drawerOpen) return;
    const id = window.setTimeout(() => {
      const css = extractInlineStyleCss(activeBuffer);
      postLiveCss(iframeRef.current, sessionId, css);
    }, 200);
    return () => window.clearTimeout(id);
  }, [activeBuffer, drawerOpen, mode, sessionId]);

  // Live preview: rebuild from the live buffer shortly after typing stops, so HTML/structure edits
  // appear WITHOUT pressing Save (Save still persists to disk). In Interactive a CSS-only edit is
  // skipped here — the bridge hot-applies it with no reload. Scroll is preserved via scrollYRef.
  useEffect(() => {
    if (!drawerOpen || activeBuffer === applied) return;
    if (mode === "interactive" && structuralPart(activeBuffer) === structuralPart(applied)) return;
    const id = window.setTimeout(() => setApplied(activeBuffer), 250);
    return () => window.clearTimeout(id);
  }, [activeBuffer, applied, drawerOpen, mode]);

  const navigate = useCallback(
    (path: string, fragment: string | null = null) => {
      setBlocked(null);
      setStopped(false);
      scrollYRef.current = 0; // a freshly-navigated page starts at the top (unless a fragment scrolls it)
      setPendingFragment(fragment);
      setActivePath(path);
      setHistory((prev) => {
        const next = [...prev.slice(0, historyIndex + 1), path];
        setHistoryIndex(next.length - 1);
        return next;
      });
    },
    [historyIndex],
  );

  const handleResolvedPath = useCallback(
    (href: string, path: string) => {
      mappedLinks.current.set(href, path);
      // Preserve a cross-page `#fragment` (e.g. `formats/#txt`) so the new page scrolls to it.
      const fragment = href.includes("#") ? href.slice(href.indexOf("#") + 1) || null : null;
      if (formatFromPath(path) === "html") navigate(path, fragment);
      else onOpenPath?.(path); // pdf/md/… open as their own tab
    },
    [navigate, onOpenPath],
  );

  const handleHref = useCallback(
    async (href: string) => {
      if (!href || href.startsWith("#")) return;
      if (!isLocalRelative(href)) {
        await openExternal(href);
        return;
      }
      const mapped = mappedLinks.current.get(href);
      if (mapped) {
        handleResolvedPath(href, mapped);
        return;
      }
      const resolved = await grantRelativeFile(activePath, joinRel("", href), entryPath);
      if (resolved) {
        handleResolvedPath(href, resolved);
        return;
      }
      setBlocked({ href, reason: "ViewRight could not resolve that linked local file inside this site folder." });
    },
    [activePath, entryPath, handleResolvedPath],
  );

  // Bridge: trust only messages from THIS iframe (event.source) carrying THIS session id. Handles
  // link clicks (open/navigate) and scroll reports (to restore scroll across a live rebuild).
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = iframeRef.current?.contentWindow;
      if (!frame || event.source !== frame) return;
      const data = event.data as { type?: unknown; sessionId?: unknown; y?: unknown };
      if (data && data.type === INTERACTIVE_HTML_SCROLL && data.sessionId === sessionId && typeof data.y === "number") {
        scrollYRef.current = data.y;
        return;
      }
      // The sandboxed frame's Ctrl+F asks the app to open its FindBar (the frame can't reach it directly).
      if (isInteractiveFindOpen(event.data, sessionId)) {
        onRequestFind?.();
        return;
      }
      // A find result from the frame — resolve the matching pending promise.
      if (isInteractiveFindResult(event.data, sessionId)) {
        const resolve = findPendingRef.current.get(event.data.requestId);
        if (resolve) {
          findPendingRef.current.delete(event.data.requestId);
          resolve({ count: event.data.count, activeIndex: event.data.activeIndex });
        }
        return;
      }
      if (!isInteractiveHtmlLinkMessage(event.data, sessionId)) return;
      void handleHref(event.data.href);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handleHref, sessionId, onRequestFind]);

  // Find in Interactive mode searches the RENDERED page: register a provider that drives the in-frame
  // find engine over postMessage. Only runs with the drawer CLOSED — when the source drawer is open it
  // owns find (searches the source via its TextEditor). Safe mode registers its own provider instead.
  useEffect(() => {
    if (mode !== "interactive" || drawerOpen || stopped || error) return;
    const post = (send: (id: number) => void): Promise<SearchResult> =>
      new Promise((resolve) => {
        const id = ++findReqRef.current;
        const timeout = window.setTimeout(() => {
          findPendingRef.current.delete(id);
          resolve({ count: 0, activeIndex: -1 });
        }, 1500);
        findPendingRef.current.set(id, (r) => {
          window.clearTimeout(timeout);
          resolve(r);
        });
        send(id);
      });
    const provider: SearchProvider = {
      kind: "html-preview",
      canReplace: false, // the rendered page is generated from source — replace belongs to the drawer
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: (q, options) => {
        if (!q) {
          postInteractiveFindClear(iframeRef.current, sessionId);
          return { count: 0, activeIndex: -1 };
        }
        return post((id) => postInteractiveFindQuery(iframeRef.current, sessionId, id, q, options));
      },
      next: () => post((id) => postInteractiveFindStep(iframeRef.current, sessionId, id, 1)),
      prev: () => post((id) => postInteractiveFindStep(iframeRef.current, sessionId, id, -1)),
      close: () => postInteractiveFindClear(iframeRef.current, sessionId),
    };
    registerSearchProvider(provider);
    return () => {
      postInteractiveFindClear(iframeRef.current, sessionId);
      registerSearchProvider(null);
    };
  }, [mode, drawerOpen, stopped, error, sessionId, registerSearchProvider]);

  const goHistory = useCallback(
    (delta: number) => {
      const next = historyIndex + delta;
      if (next < 0 || next >= history.length) return;
      setHistoryIndex(next);
      setActivePath(history[next]);
      setPendingFragment(null);
      setBlocked(null);
      setStopped(false);
      scrollYRef.current = 0;
    },
    [history, historyIndex],
  );

  const locateBlocked = useCallback(async () => {
    if (!blocked) return;
    const path = await openFileDialog();
    if (!path) return;
    handleResolvedPath(blocked.href, path);
    setBlocked(null);
  }, [blocked, handleResolvedPath]);

  const copyBlocked = useCallback(async () => {
    if (!blocked) return;
    await navigator.clipboard?.writeText(blocked.href).catch(() => {});
  }, [blocked]);

  // Source-drawer edit/save/discard for the active page (entry vs sub routed by App).
  const onActiveSourceChange = useCallback(
    (next: string) => {
      if (onEntry) onChange(next);
      else onPageChange(entryPath, activePath, next);
    },
    [onEntry, onChange, onPageChange, entryPath, activePath],
  );
  // Save the active page through App's session save (handles entry vs sub) so the preview reloads
  // via applyNonce — consistent for the entry, sub-pages, and Ctrl+S.
  const onActiveSave = useCallback(() => {
    onSavePage(entryPath, activePath);
  }, [onSavePage, entryPath, activePath]);

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;
  const activeName = activePath.split(/[\\/]/).pop() ?? activePath;

  const viewportWidth = viewport === "mobile" ? 390 : viewport === "tablet" ? 768 : null;

  const previewBody =
    mode === "interactive" ? (
      <iframe
        key={reloadKey}
        ref={iframeRef}
        title="Interactive HTML preview"
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        className="h-full w-full border-0 bg-white"
      />
    ) : (
      <HtmlViewer
        key={activePath}
        content={applied}
        docPath={activePath}
        rootPath={entryPath}
        themeKey={themeKey}
        registerSearchProvider={drawerOpen ? undefined : registerSearchProvider}
        onRequestFind={onRequestFind}
        onOpenPath={(p) => (formatFromPath(p) === "html" ? navigate(p) : onOpenPath?.(p))}
      />
    );

  const preview =
    error ? (
      <PreviewMessage title="Preview failed" body={error} />
    ) : mode === "interactive" && stopped ? (
      <InteractiveStopped
        onReload={() => {
          setStopped(false);
          setNonce((n) => n + 1);
        }}
      />
    ) : viewportWidth ? (
      // Browser-style device frame: constrain the preview width, centered on a backdrop.
      <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-ink/50 p-4">
        <div className="h-full overflow-hidden rounded-md border border-line bg-white shadow-2xl" style={{ width: viewportWidth, maxWidth: "100%" }}>
          {previewBody}
        </div>
      </div>
    ) : (
      previewBody
    );

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-ink">
      <HtmlNavChrome
        activePath={activePath}
        interactive={mode === "interactive"}
        stopped={stopped}
        dirty={activeDirty}
        sourceOpen={drawerOpen}
        viewport={viewport}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onBack={() => goHistory(-1)}
        onForward={() => goHistory(1)}
        onStop={() => setStopped(true)}
        onToggleSource={() => setDrawerOpen((o) => !o)}
        onViewport={setViewport}
        onReload={() => {
          setStopped(false);
          setNonce((n) => n + 1);
        }}
      />

      <div ref={splitRef} className="flex min-h-0 flex-1">
        <div className="flex min-h-0 flex-1 flex-col">{preview}</div>

        {drawerOpen && (
          <div
            onPointerDown={startResize}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize source drawer"
            className="w-1.5 shrink-0 cursor-col-resize bg-line transition-colors hover:bg-copper/60"
          />
        )}
        {drawerOpen && (
          <div className="flex shrink-0 flex-col bg-panel" style={{ width: drawerWidth }}>
            <div className="no-print flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-1.5 font-mono text-[11px] text-muted">
              <span className="min-w-0 flex-1 truncate" title={activePath}>
                source · {activeName}
                {activeDirty && <span className="text-copper-hi"> *</span>}
              </span>
              <div className="flex items-center gap-2">
                <button onClick={onActiveSave} className={`rounded px-2 py-0.5 ${activeDirty ? "text-copper-hi" : "text-muted hover:text-paper"}`}>
                  save
                </button>
                <button
                  onClick={() => onDiscardPage(entryPath, activePath)}
                  disabled={!activeDirty}
                  className="rounded px-2 py-0.5 text-muted hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
                >
                  discard
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1">
              {subLoaded ? (
                <TextEditor
                  key={activePath}
                  mono
                  text={activeBuffer}
                  onChange={onActiveSourceChange}
                  onSave={onActiveSave}
                  registerSearchProvider={registerSearchProvider}
                />
              ) : (
                <div className="flex h-full items-center justify-center font-mono text-xs text-muted-2">Loading source…</div>
              )}
            </div>
          </div>
        )}
      </div>

      {blocked && (
        <BlockedLinkPrompt href={blocked.href} reason={blocked.reason} onLocate={() => void locateBlocked()} onCopy={() => void copyBlocked()} onDismiss={() => setBlocked(null)} />
      )}
    </div>
  );
}
