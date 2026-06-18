// SearchProvider that drives the in-frame MDX find engine over postMessage. Mirrors
// useHtmlPreviewFind.ts (the interactive HTML preview) and reuses the same find-result promise
// pattern: each find/step posts a requestId; the in-frame engine replies with MDX_FIND_RESULT
// carrying the same id, and a per-id resolver settles the FindBar's promise. Stragglers are
// 1500 ms-timed-out, matching the HTML preview.

import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { SearchProvider, SearchResult } from "../types";
import {
  postMdxFindClear,
  postMdxFindQuery,
  postMdxFindStep,
} from "./mdxProtocol";

interface MdxPreviewFindDeps {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  sessionId: string;
  /** Register the search provider only when the iframe has content to find and no compile error. */
  ready: boolean;
  registerSearchProvider: (provider: SearchProvider | null) => void;
}

export function useMdxPreviewFind({ iframeRef, sessionId, ready, registerSearchProvider }: MdxPreviewFindDeps) {
  const findReqRef = useRef(0);
  const findPendingRef = useRef<Map<number, (r: SearchResult) => void>>(new Map());

  const resolveFindResult = useCallback((requestId: number, result: SearchResult) => {
    const resolve = findPendingRef.current.get(requestId);
    if (resolve) {
      findPendingRef.current.delete(requestId);
      resolve(result);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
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
      kind: "markdown-preview", // reuses the FindBar's existing branch; mdx is structurally a markdown preview
      canReplace: false,
      supportsMatchCase: true,
      supportsWholeWord: true,
      find: (q, options) => {
        if (!q) {
          postMdxFindClear(iframeRef.current, sessionId);
          return { count: 0, activeIndex: -1 };
        }
        return post((id) => postMdxFindQuery(iframeRef.current, sessionId, id, q, options));
      },
      next: () => post((id) => postMdxFindStep(iframeRef.current, sessionId, id, 1)),
      prev: () => post((id) => postMdxFindStep(iframeRef.current, sessionId, id, -1)),
      close: () => postMdxFindClear(iframeRef.current, sessionId),
    };
    registerSearchProvider(provider);
    return () => {
      postMdxFindClear(iframeRef.current, sessionId);
      registerSearchProvider(null);
    };
  }, [ready, sessionId, registerSearchProvider]);

  return { resolveFindResult };
}
