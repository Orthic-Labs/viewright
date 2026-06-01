import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { SearchProvider, SearchResult } from "../types";
import { postInteractiveFindClear, postInteractiveFindQuery, postInteractiveFindStep } from "./htmlInteractiveProtocol";

interface HtmlPreviewFindDeps {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  sessionId: string;
  mode: "interactive" | "preview";
  drawerOpen: boolean;
  stopped: boolean;
  error: string | null;
  registerSearchProvider: (provider: SearchProvider | null) => void;
}

/**
 * Find in the RENDERED interactive preview. The sandboxed (opaque-origin) frame can't be read by the
 * app, so this registers an `html-preview` SearchProvider that drives the in-frame find engine over
 * postMessage; each find/step posts a requestId and the matching FIND_RESULT (routed in by the caller
 * via resolveFindResult) settles the stored promise. Only active in interactive mode with the drawer
 * CLOSED — when the drawer is open it owns find (searches the source); Safe mode registers its own.
 *
 * Extracted from HtmlDocument verbatim. The component keeps the single window `message` listener and
 * delegates FIND_RESULT messages to resolveFindResult, so the find concern owns its own pending map.
 */
export function useHtmlPreviewFind({ iframeRef, sessionId, mode, drawerOpen, stopped, error, registerSearchProvider }: HtmlPreviewFindDeps) {
  // Find in the sandboxed preview is async (postMessage round-trip): each find/step posts a requestId,
  // and the matching FIND_RESULT resolves the stored promise. A timeout clears stragglers.
  const findReqRef = useRef(0);
  const findPendingRef = useRef<Map<number, (r: SearchResult) => void>>(new Map());

  // Settle the pending promise for an in-flight find round-trip. Called by HtmlDocument's message
  // listener when a FIND_RESULT for this session arrives from the frame.
  const resolveFindResult = useCallback((requestId: number, result: SearchResult) => {
    const resolve = findPendingRef.current.get(requestId);
    if (resolve) {
      findPendingRef.current.delete(requestId);
      resolve(result);
    }
  }, []);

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

  return { resolveFindResult };
}
