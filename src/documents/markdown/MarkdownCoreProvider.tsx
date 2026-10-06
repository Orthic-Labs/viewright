/**
 * Markdown core provider.
 *
 * Creates a {@link MarkdownDocumentCore} for the current document,
 * keeps it in sync with the editor's source text, and exposes the
 * core via a React context. Children consume the core via
 * {@link useMarkdownCoreContext}.
 *
 * The provider publishes core commits through the existing
 * `onChange` persistence path. Editor surfaces read & write through
 * this core; analysis surfaces consume the same context.
 */

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { MarkdownDocumentCore } from "./core/MarkdownDocumentCore";

interface MarkdownCoreContextValue {
  readonly core: MarkdownDocumentCore;
}

const MarkdownCoreContext = createContext<MarkdownCoreContextValue | null>(null);

export interface MarkdownCoreProviderProps {
  readonly documentId: string;
  readonly initialText: string;
  readonly onChange: (rawSource: string) => void;
  readonly children: ReactNode;
}

/**
 * Wrap children in one Markdown core for this mounted tab. Path changes
 * do not replace its history; unmount disposes it.
 */
export function MarkdownCoreProvider({
  documentId,
  initialText,
  onChange,
  children,
}: MarkdownCoreProviderProps): ReactNode {
  const publisherRef = useRef(onChange);
  const [core] = useState(() =>
    MarkdownDocumentCore.create({
      documentId,
      initialLogicalSource: initialText,
      publishRawSource: (rawSource) => publisherRef.current(rawSource),
    }),
  );
  useLayoutEffect(() => {
    publisherRef.current = onChange;
    core.setPublisher((rawSource) => publisherRef.current(rawSource));
  }, [core, onChange]);

  // Reset the core's logical source whenever the upstream text
  // diverges (e.g. external save reload). We only call
  // {@link MarkdownDocumentCore.replaceFromExternal} when the
  // revision delta exceeds 0 — internal edits stay internal.
  useEffect(() => {
    core.replaceFromExternal(initialText);
  }, [core, initialText]);

  useEffect(() => {
    if (
      import.meta.env.VITE_VIEWRIGHT_BROWSER_QA !== "1" ||
      new URLSearchParams(window.location.search).get("qa") !== "1"
    )
      return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    void import("./qaCoreObservation").then(({ observeQaMarkdownCore }) => {
      if (!cancelled) stop = observeQaMarkdownCore(documentId, core);
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [core, documentId]);

  // Mount-generation ownership: React 19 StrictMode mounts, unmounts,
  // and immediately remounts this provider synchronously (in the same
  // tick, with no render in between) to flush out lifecycle bugs. A
  // naive `dispose()` in the cleanup would dispose `core` before the
  // synthetic remount's effects re-run against the very same instance,
  // so every other effect that touches `core` (this one included, plus
  // {@link useMarkdownCoreSubscription} elsewhere in the tree) would
  // throw "cannot ... in lifecycle 'disposed'".
  //
  // Each effect run claims the current generation and defers the
  // actual dispose to a microtask. If the effect re-runs synchronously
  // before that microtask fires (the StrictMode case), the generation
  // has already moved on and the deferred dispose is a no-op — the
  // live generation keeps its still-`ready` core. On a genuine unmount
  // nothing re-runs to bump the generation, so the microtask observes
  // a match and disposes for real.
  const generationRef = useRef(0);
  useEffect(() => {
    const myGeneration = ++generationRef.current;
    return () => {
      queueMicrotask(() => {
        if (generationRef.current === myGeneration) {
          core.dispose();
        }
      });
    };
  }, [core]);

  return <MarkdownCoreContext.Provider value={{ core }}>{children}</MarkdownCoreContext.Provider>;
}

/**
 * Read the core from the nearest provider. Throws when no provider
 * is mounted.
 */
export function useMarkdownCoreContext(): MarkdownDocumentCore {
  const value = useContext(MarkdownCoreContext);
  if (!value) {
    throw new Error("useMarkdownCoreContext must be used inside <MarkdownCoreProvider>");
  }
  return value.core;
}

/**
 * Read the core from the nearest provider, or `null` if no provider
 * is mounted. Useful for components that can render both inside and
 * outside a core context.
 */
export function useMarkdownCoreOptional(): MarkdownDocumentCore | null {
  const value = useContext(MarkdownCoreContext);
  return value?.core ?? null;
}
