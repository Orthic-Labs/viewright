// The MDX preview pane. Mounts a sandboxed iframe (`sandbox="allow-scripts"`, never
// `allow-same-origin`) and ships the parent's compiled MDX into it. The parent compiles via
// mdxCompiler.ts; the iframe evaluates via the in-frame runtime in mdxBridgeScript.ts. Link
// clicks + find + height + runtime errors are brokered through the postMessage protocol in
// mdxProtocol.ts. The in-app error card renders compile-time errors in the parent's tree (not
// the iframe's) so the user can read + find + click into them.

import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import {
  compileMdx,
  type CompiledMdxModule,
  type MdxErrorKind,
} from "./mdxCompiler";
import { mdxBridgeScript } from "./mdxBridgeScript";
import {
  isMdxCompileError,
  isMdxFindOpen,
  isMdxFindResult,
  isMdxHeightMessage,
  isMdxLinkMessage,
  isMdxRuntimeError,
  postMdxCompiled,
} from "./mdxProtocol";
import { useMdxPreviewFind } from "./useMdxPreviewFind";
import { openExternal, grantRelativeFile } from "../../state/bridge";
import { normalizeLivePreviewUrl } from "../web/webUrl";
import { formatFromPath } from "../types";
import { logEvent } from "../../state/diagnostics";
import { errorMessage } from "../../state/errors";

interface Props {
  source: string;
  /** Absolute path of the opened .mdx file — the entry root for contained imports and link grants. */
  documentPath: string;
  onOpenPath?: (path: string, opts?: { background?: boolean }) => void;
  registerSearchProvider: (provider: import("../types").SearchProvider | null) => void;
  onError?: (error: { kind: MdxErrorKind; message: string }) => void;
}

function errorTitle(kind: MdxErrorKind): string {
  switch (kind) {
    case "bare-import":
      return "Bare import not allowed";
    case "remote-import":
      return "Remote import not allowed";
    case "absolute-path":
      return "Absolute path not allowed";
    case "bad-extension":
      return "Unsupported import extension";
    case "escapes-root":
      return "Import escapes the file's folder";
    case "unreadable":
      return "Could not read import";
    case "too-large":
      return "Import too large";
    case "syntax":
      return "MDX syntax error";
    case "internal":
      return "MDX runtime error";
    default:
      return "MDX preview error";
  }
}

function buildIframeSrcDoc(sessionId: string): string {
  // CSP: default-src 'none' so the iframe can ONLY run inline scripts (the bridge) + blob: URLs
  // (the dynamic-imported compiled MDX). No network, no fetch, no forms, no base URI override.
  // Image/font/style is data: only — MDX content shouldn't pull external assets. The MDX threat
  // model is "local code in an opaque sandbox" — different from the interactive HTML preview,
  // which allows http(s) for CDN libs.
  const csp =
    "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";
  const script = mdxBridgeScript(sessionId);
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <title>MDX preview</title>
  <style>html,body{margin:0;padding:0;background:transparent;color:inherit;font:inherit;}#root{padding:1.5rem 2rem;min-height:100vh;box-sizing:border-box;}.vr-mdx-unknown{margin:0.5rem 0;padding:0.5rem 0.75rem;border:1px solid rgba(196,106,61,.5);border-radius:6px;background:rgba(196,106,61,.08);font-family:ui-monospace,monospace;font-size:0.85em;}.vr-mdx-runtime-error{margin:0.5rem 0;padding:0.75rem;border:1px solid #c46a3d;border-radius:6px;background:rgba(196,106,61,.08);color:inherit;white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,monospace;font-size:0.85em;}</style>
</head>
<body>
  <div id="root"></div>
  <script data-vr-mdx-bridge>${script}</script>
</body>
</html>`;
}

export function MdxPreviewFrame({ source, documentPath, onOpenPath, registerSearchProvider, onError }: Props) {
  const sessionId = useMemo(() => safeRandomUUID(), []);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [compileState, setCompileState] = useState<
    | { phase: "idle" }
    | { phase: "compiling" }
    | { phase: "ok" }
    | { phase: "error"; error: { kind: MdxErrorKind; message: string; line?: number; column?: number } }
  >({ phase: "idle" });
  const [runtimeError, setRuntimeError] = useState<{ name?: string; message: string } | null>(null);
  const [compiledBundle, setCompiledBundle] = useState<{
    entryId: string;
    modules: Record<string, CompiledMdxModule>;
  } | null>(null);
  const [frameLoaded, setFrameLoaded] = useState(false);

  const debouncedSource = useDebouncedValue(source, 150);
  const builtSrcDoc = useMemo(() => buildIframeSrcDoc(sessionId), [sessionId]);

  // ── Find: register an `mdx-preview` provider that drives the in-frame find engine over postMessage.
  const { resolveFindResult } = useMdxPreviewFind({
    iframeRef,
    sessionId,
    ready: compileState.phase === "ok" && !runtimeError,
    registerSearchProvider,
  });

  // ── Compile: debounce source → call mdxCompiler → post the function-body to the iframe.
  useEffect(() => {
    let cancelled = false;
    setCompileState({ phase: "compiling" });
    setRuntimeError(null);
    setCompiledBundle(null);
    const rootPath = documentPath.replace(/[\\/][^\\/]*$/, "") || documentPath;
    compileMdx(debouncedSource, { documentPath, rootPath })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setCompileState({ phase: "ok" });
          setCompiledBundle({ entryId: res.entryId, modules: res.modules });
        } else {
          setCompileState({ phase: "error", error: res.error });
          onError?.(res.error);
          logEvent("mdx:compile-error", `${res.error.kind}: ${res.error.message}`);
        }
      })
      .catch((e) => {
        if (cancelled) return;
        const message = errorMessage(e);
        setCompileState({ phase: "error", error: { kind: "internal", message } });
        onError?.({ kind: "internal", message });
        logEvent("mdx:compile-error", `internal: ${message}`);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedSource, documentPath, sessionId, onError]);

  useEffect(() => {
    if (!frameLoaded || compileState.phase !== "ok" || !compiledBundle) return;
    postMdxCompiled(
      iframeRef.current,
      sessionId,
      compiledBundle.entryId,
      compiledBundle.modules,
    );
  }, [compiledBundle, compileState.phase, frameLoaded, sessionId]);

  // ── Inbound messages: links, find results, runtime errors, height, find-open. Guarded on
  // event.source === iframe.contentWindow + sessionId === sessionId.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const iframe = iframeRef.current;
      if (!iframe || event.source !== iframe.contentWindow) return;
      const data = event.data as unknown;
      if (isMdxLinkMessage(data, sessionId)) {
        void handleHref(data.href, !!data.newTab, documentPath, onOpenPath);
        return;
      }
      if (isMdxFindResult(data, sessionId)) {
        resolveFindResult(data.requestId, { count: data.count, activeIndex: data.activeIndex });
        return;
      }
      if (isMdxFindOpen(data, sessionId)) {
        // Reuse the same App-level Ctrl+F handler; the FindBar opens against the active tab.
        window.dispatchEvent(new CustomEvent("viewright:open-find"));
        return;
      }
      if (isMdxRuntimeError(data, sessionId)) {
        setRuntimeError({ name: data.name, message: data.message });
        logEvent("mdx:runtime-error", data.name ? `${data.name}: ${data.message}` : data.message);
        return;
      }
      if (isMdxCompileError(data, sessionId)) {
        setCompileState({ phase: "error", error: { kind: data.kind as MdxErrorKind, message: data.message, line: data.line, column: data.column } });
        return;
      }
      if (isMdxHeightMessage(data, sessionId)) {
        // The frame reports its content height via ResizeObserver; the parent uses it to size
        // the iframe element. We don't currently surface this anywhere (the iframe is full-bleed
        // within the preview scroll container), so the message is consumed but not acted on.
        return;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [sessionId, documentPath, onOpenPath, resolveFindResult]);

  // Reload handler — bumps nonce to remount the iframe (the bridge can't be hot-reloaded safely).
  // Not wired to a UI affordance in v1; the editor's "Reload" shortcut can be added later.

  const onContainerClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    // Catch clicks on the in-app error card so the user can read/copy it. No navigation.
    event.stopPropagation();
  };

  return (
    <div className="relative h-full min-h-0 min-w-0" onClick={onContainerClick}>
      {compileState.phase === "compiling" && (
        <div className="pointer-events-none absolute inset-0 flex items-start justify-center p-4 text-xs text-muted-2">
          Compiling…
        </div>
      )}
      {compileState.phase === "error" && (
        <MdxErrorCard error={compileState.error} documentPath={documentPath} />
      )}
      {runtimeError && compileState.phase !== "error" && (
        <MdxErrorCard
          error={{ kind: "internal", message: runtimeError.message }}
          documentPath={documentPath}
        />
      )}
      <iframe
        ref={iframeRef}
        title="MDX preview"
        sandbox="allow-scripts"
        srcDoc={builtSrcDoc}
        onLoad={() => setFrameLoaded(true)}
        className="h-full w-full border-0"
      />
    </div>
  );
}

function MdxErrorCard({ error, documentPath }: { error: { kind: MdxErrorKind; message: string; line?: number; column?: number }; documentPath: string }) {
  return (
    <div
      className="absolute inset-0 z-10 m-4 max-h-fit rounded-lg border border-copper/60 bg-panel/95 p-4 font-mono text-sm shadow-xl"
      data-vr-mdx-error-card
      data-testid="vr-mdx-error-card"
    >
      <div className="mb-2 flex items-center gap-2">
        <span className="rounded bg-copper/20 px-2 py-0.5 text-xs uppercase tracking-wide text-copper-hi">
          {errorTitle(error.kind)}
        </span>
        <span className="text-xs text-muted-2">{baseName(documentPath)}</span>
      </div>
      <pre className="whitespace-pre-wrap break-words text-paper/90">{error.message}</pre>
      {(error.line || error.column) && (
        <div className="mt-2 text-xs text-muted-2">
          {error.line ? `line ${error.line}` : ""}
          {error.line && error.column ? ":" : ""}
          {error.column ? `col ${error.column}` : ""}
        </div>
      )}
      <div className="mt-3 text-xs text-muted-2">
        {error.kind === "bare-import" && "Hint: import relative files only — like ./Chart.jsx or ../shared/Footer.tsx."}
        {error.kind === "remote-import" && "Hint: MDX cannot import remote URLs in the document viewer. Use HTML for that."}
        {error.kind === "absolute-path" && "Hint: use a relative path like ./component.jsx."}
        {error.kind === "escapes-root" && "Hint: the import must stay inside this file's folder."}
        {error.kind === "unreadable" && "Hint: check the file exists and is readable."}
        {error.kind === "too-large" && "Hint: split the import into smaller files."}
        {error.kind === "syntax" && "Hint: check the MDX syntax — JSX expressions must be balanced."}
        {error.kind === "bad-extension" && "Hint: import only .mdx .md .js .jsx .ts .tsx files."}
        {error.kind === "internal" && "Hint: try reloading the document."}
      </div>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────────

function safeRandomUUID(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `mdx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

async function handleHref(
  href: string,
  newTab: boolean,
  documentPath: string,
  onOpenPath?: (path: string, opts?: { background?: boolean }) => void,
): Promise<void> {
  if (!href || href.startsWith("#")) return;

  // External URL → VR web tab (foreground or background). Falls back to OS browser if the URL
  // isn't a "live preview" URL (matches useHtmlNavigation.ts:72-81).
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(href) || href.startsWith("//")) {
    const normalized = normalizeLivePreviewUrl(href);
    if (normalized) {
      window.dispatchEvent(
        new CustomEvent("viewright:open-url-tab", {
          detail: newTab ? { url: normalized, background: true } : normalized,
        }),
      );
      return;
    }
    await openExternal(href);
    return;
  }

  // Local relative path → grant via the broker, then open as a tab. If formatFromPath returns
  // "mdx" we navigate-in-place; for everything else we open as a new tab.
  const rootPath = documentPath.replace(/[\\/][^\\/]*$/, "") || documentPath;
  const granted = await grantRelativeFile(documentPath, href, rootPath);
  if (!granted) {
    logEvent("mdx:link-blocked", href);
    return;
  }
  if (!newTab && formatFromPath(granted) === "mdx") {
    // The MDX preview doesn't have an in-tab navigation system (the iframe is per-document). Open
    // sibling .mdx files as new tabs so the user can read them side-by-side.
    onOpenPath?.(granted, { background: true });
    return;
  }
  onOpenPath?.(granted, newTab ? { background: true } : undefined);
}
