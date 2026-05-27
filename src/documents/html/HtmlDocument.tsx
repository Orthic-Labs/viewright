import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { formatFromPath, type SearchProvider, type ViewMode } from "../types";
import { grantRelativeFile, openExternal, openFileDialog, readDocument } from "../../state/bridge";
import { buildInteractivePreviewHtml, isInteractiveHtmlLinkMessage } from "./htmlInteractive";
import { HtmlViewer } from "./HtmlViewer";
import { isLocalRelative, joinRel } from "./htmlInline";
import { TextEditor } from "../txt/TxtEditor";
import { useSettings } from "../../settings/settings";
import { BlockedLinkPrompt, HtmlNavChrome, InteractiveStopped, PreviewMessage } from "./HtmlDocumentChrome";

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
      <HtmlNavChrome
        activePath={activePath}
        interactive={view === "interactive"}
        stopped={stopped}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onBack={() => goHistory(-1)}
        onForward={() => goHistory(1)}
        onStop={() => setStopped(true)}
        onReload={() => {
          setStopped(false);
          setNonce((n) => n + 1);
        }}
      />

      {error ? (
        <PreviewMessage title="Preview failed" body={error} />
      ) : view === "interactive" && stopped ? (
        <InteractiveStopped
          onReload={() => {
            setStopped(false);
            setNonce((n) => n + 1);
          }}
        />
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
        <BlockedLinkPrompt href={blocked.href} reason={blocked.reason} onLocate={() => void locateBlocked()} onCopy={() => void copyBlocked()} onDismiss={() => setBlocked(null)} />
      )}
    </div>
  );
}
