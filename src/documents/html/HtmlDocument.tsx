import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { formatFromPath, type SearchProvider, type ViewMode } from "../types";
import { grantRelativeFile, openExternal, openFileDialog, readDocument } from "../../state/bridge";
import { buildInteractivePreviewHtml, isInteractiveHtmlLinkMessage } from "./htmlInteractive";
import { HtmlViewer } from "./HtmlViewer";
import { isLocalRelative, joinRel } from "./htmlInline";
import { TextEditor } from "../txt/TxtEditor";
import { useSettings } from "../../settings/settings";

/** HTML view modes. interactive = scripts + in-page nav (default); source = code; preview = scriptless render. */
export type HtmlMode = "interactive" | "source" | "preview";

interface Props {
  /** The originally-opened file. Its folder is the trusted site root; never changes as you navigate. */
  entryPath: string;
  /** Shared ViewMode; for HTML only interactive/source/preview apply (others fall to the safe render). */
  view: ViewMode;
  /** Live, editable source of the ENTRY doc (owned by App). */
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
  registerSearchProvider: (provider: SearchProvider | null) => void;
  findBar?: ReactNode;
  onRequestFind?: () => void;
  /** Open a non-HTML linked doc (pdf/md/…) as its own ViewRight tab. */
  onOpenPath?: (path: string) => void;
}

/**
 * One tab = one local-site session. The tab is identified by `entryPath`; `activePath` is the page
 * currently shown and may roam to sub-pages as the user navigates in Interactive mode (always under
 * the entry folder — Rust enforces containment). Switching modes keeps this component mounted, so
 * the nav stack survives Interactive → Code → Interactive. Code/Safe show `activePath`, not the entry.
 */
export function HtmlDocument({ entryPath, view, text, onChange, onSave, registerSearchProvider, findBar, onRequestFind, onOpenPath }: Props) {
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
  const [navContent, setNavContent] = useState<string | null>(null);
  const [pendingFragment, setPendingFragment] = useState<string | null>(null); // #anchor to scroll to after a cross-page nav
  const [srcDoc, setSrcDoc] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [nonce, setNonce] = useState(0); // bumped by Reload to force a rebuild/refetch
  const [stopped, setStopped] = useState(false); // Stop unmounts the iframe → halts its scripts/timers
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<{ href: string; reason: string } | null>(null);

  const onEntry = activePath === entryPath;
  // Active page source: the live editable text for the entry doc, else the loaded read-only copy.
  const activeContent = onEntry ? text : navContent ?? "";

  // Load source for a navigated (non-entry) page. It was broker-granted during Interactive nav.
  useEffect(() => {
    if (onEntry) {
      setNavContent(null);
      return;
    }
    let cancelled = false;
    setError(null);
    readDocument(activePath)
      .then((d) => {
        if (!cancelled) setNavContent(d.content);
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [activePath, onEntry, nonce]);

  // Build the sandboxed interactive srcDoc when its inputs change (only while Interactive is shown).
  useEffect(() => {
    if (view !== "interactive") return;
    let cancelled = false;
    setError(null);
    void buildInteractivePreviewHtml(activeContent, activePath, sessionId, entryPath, pendingFragment ?? undefined)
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
  }, [view, activeContent, activePath, sessionId, entryPath, nonce, themeKey, pendingFragment]);

  const navigate = useCallback(
    (path: string, fragment: string | null = null) => {
      setBlocked(null);
      setStopped(false);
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

  // Link bridge: trust only messages from THIS iframe (event.source) carrying THIS session id.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = iframeRef.current?.contentWindow;
      if (!frame || event.source !== frame) return;
      if (!isInteractiveHtmlLinkMessage(event.data, sessionId)) return;
      void handleHref(event.data.href);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handleHref, sessionId]);

  const goHistory = useCallback(
    (delta: number) => {
      const next = historyIndex + delta;
      if (next < 0 || next >= history.length) return;
      setHistoryIndex(next);
      setActivePath(history[next]);
      setPendingFragment(null);
      setBlocked(null);
      setStopped(false);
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

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-ink">
      <div className="no-print flex shrink-0 items-center gap-2 border-b border-line bg-panel px-3 py-2 font-mono text-xs">
        <ChromeButton ariaLabel="Back" disabled={!canGoBack} onClick={() => goHistory(-1)}>
          back
        </ChromeButton>
        <ChromeButton ariaLabel="Forward" disabled={!canGoForward} onClick={() => goHistory(1)}>
          forward
        </ChromeButton>
        <span className="min-w-0 flex-1 truncate rounded border border-line bg-ink/50 px-3 py-1 text-muted" title={activePath}>
          {activePath}
        </span>
        {view === "interactive" && (
          <span
            className="shrink-0 rounded border border-copper/40 px-2 py-1 text-copper-hi"
            title="Interactive mode runs this local file's scripts in a confined, no-network sandbox (opaque origin — it cannot read ViewRight or reach the network). Switch to Safe in the View menu for a scriptless render."
          >
            scripts run
          </span>
        )}
        {view === "interactive" && !stopped && (
          <ChromeButton ariaLabel="Stop scripts" onClick={() => setStopped(true)}>
            stop
          </ChromeButton>
        )}
        <ChromeButton
          ariaLabel="Reload"
          onClick={() => {
            setStopped(false);
            setNonce((n) => n + 1);
          }}
        >
          reload
        </ChromeButton>
      </div>

      {error ? (
        <PreviewMessage title="Preview failed" body={error} />
      ) : view === "interactive" && stopped ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
          <p className="font-serif text-xl font-semibold text-paper">Interactive preview stopped</p>
          <p className="mt-2 max-w-md text-sm text-muted">
            The sandbox was unmounted, halting this page's scripts and timers. Reload to run it again, or switch to Safe in the View menu for a scriptless render.
          </p>
          <button
            onClick={() => {
              setStopped(false);
              setNonce((n) => n + 1);
            }}
            className="mt-4 rounded border border-line px-4 py-2 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
          >
            reload preview
          </button>
        </div>
      ) : view === "interactive" ? (
        <iframe
          key={reloadKey}
          ref={iframeRef}
          title="Interactive HTML preview"
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          className="min-h-0 flex-1 border-0 bg-white"
        />
      ) : view === "source" ? (
        <div className="min-h-0 flex-1">
          <TextEditor
            key={activePath}
            mono
            readOnly={!onEntry}
            text={activeContent}
            onChange={onEntry ? onChange : () => {}}
            onSave={onEntry ? onSave : () => {}}
            registerSearchProvider={registerSearchProvider}
            findBar={findBar}
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          <HtmlViewer
            key={activePath}
            content={activeContent}
            docPath={activePath}
            rootPath={entryPath}
            themeKey={themeKey}
            registerSearchProvider={registerSearchProvider}
            onRequestFind={onRequestFind}
            onOpenPath={(p) => (formatFromPath(p) === "html" ? navigate(p) : onOpenPath?.(p))}
          />
        </div>
      )}

      {blocked && (
        <div className="absolute bottom-4 left-1/2 z-30 w-[min(560px,calc(100%-2rem))] -translate-x-1/2 rounded-lg border border-line bg-panel-2 p-4 shadow-2xl">
          <p className="font-serif text-base font-semibold text-paper">Linked file not found</p>
          <p className="mt-1 text-sm text-muted">{blocked.reason} Locate it manually, copy the link, or dismiss this prompt.</p>
          <p className="mt-2 truncate font-mono text-xs text-muted-2">{blocked.href}</p>
          <div className="mt-3 flex justify-end gap-2 font-mono text-xs">
            <button onClick={() => void locateBlocked()} className="rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
              Locate file…
            </button>
            <button onClick={() => void copyBlocked()} className="rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
              Copy link
            </button>
            <button onClick={() => setBlocked(null)} className="rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30">
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ChromeButton({ ariaLabel, disabled, onClick, children }: { ariaLabel: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className="rounded border border-line px-2 py-1 text-muted hover:border-copper hover:text-copper-hi disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-muted"
    >
      {children}
    </button>
  );
}

function PreviewMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <p className="font-serif text-xl font-semibold text-paper">{title}</p>
      <p className="mt-2 max-w-xl text-sm text-muted">{body}</p>
    </div>
  );
}
