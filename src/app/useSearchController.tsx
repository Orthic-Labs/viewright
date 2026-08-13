import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FindBar } from "./FindBar";
import type { LoadedDocument, SearchProvider, ViewMode } from "../documents/types";
import { buildCrossDocProvider } from "./useCrossDocSearch";

export type SearchScope = "current" | "all";

/**
 * Shared find/replace controller. With keep-alive, several viewers can be mounted at once, so search
 * providers are registered PATH-SCOPED (each viewer registers its own path's provider on mount /
 * null on unmount); the LIVE provider that Find uses is the active tab's, re-selected on tab switch
 * (NOT on remount). Also owns find-bar open/replace state and the single FindBar element, and decides
 * whether the active viewer places the bar itself (scroll-owning) vs App rendering it at the top.
 */
export function useSearchController(
  activePath: string | null,
  active: LoadedDocument | null,
  view: ViewMode,
  openDocs?: LoadedDocument[],
  activate?: (path: string) => Promise<void>,
) {
  const [searchProvider, setSearchProvider] = useState<SearchProvider | null>(null);
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [replaceMode, setReplaceMode] = useState(false);
  const [scope, setScope] = useState<SearchScope>("current");
  const providers = useRef<Map<string, SearchProvider>>(new Map());
  const activePathRef = useRef(activePath);
  activePathRef.current = activePath;
  const crossDocRef = useRef<SearchProvider | null>(null);

  // A viewer registers (provider) / unregisters (null) its OWN path. If it's the active tab, it also
  // becomes the live provider immediately.
  const registerSearchProvider = useCallback((path: string, provider: SearchProvider | null) => {
    if (provider) providers.current.set(path, provider);
    else providers.current.delete(path);
    if (path === activePathRef.current) setSearchProvider(provider);
  }, []);

  // On tab switch, swap to that tab's already-registered provider (warm panes don't remount).
  // In "all" scope, build a cross-doc provider aggregating all warm tabs.
  useEffect(() => {
    if (scope === "all" && openDocs && activate && providers.current.size >= 2) {
      // Tear down previous cross-doc provider.
      crossDocRef.current?.close();
      const crossDoc = buildCrossDocProvider(providers.current, openDocs, activate);
      crossDocRef.current = crossDoc;
      setSearchProvider(crossDoc);
    } else {
      crossDocRef.current?.close();
      crossDocRef.current = null;
      setSearchProvider(providers.current.get(activePath ?? "") ?? null);
    }
  }, [activePath, scope, openDocs, activate]);

  const openFind = (replace: boolean) => {
    setReplaceMode(replace);
    setFindBarOpen(true);
  };
  const openFindAll = () => {
    setScope("all");
    setReplaceMode(false);
    setFindBarOpen(true);
  };

  const viewerPlacesFind =
    !!active &&
    (active.format === "pdf" ||
      active.format === "txt" ||
      active.format === "docx" ||
      view === "source" ||
      (active.format === "html" && searchProvider?.kind === "source"));
  // Open even if the provider is still racing into place (HTML Safe render registers on iframe load;
  // Interactive registers a postMessage-driven preview provider; DOCX registers when its editor view
  // is ready). When the HTML source drawer is open it registers a "source" provider instead.
  const canOpenFind =
    !!searchProvider ||
    (active?.format === "html" && (view === "preview" || view === "interactive")) ||
    active?.format === "docx";
  const canCrossDoc = !!openDocs && openDocs.length >= 2;

  const findBarEl: ReactNode =
    active && findBarOpen && searchProvider ? (
      <FindBar
        provider={searchProvider}
        initialReplaceMode={replaceMode}
        scope={scope}
        onScopeChange={setScope}
        canCrossDoc={canCrossDoc}
        onClose={() => {
          setFindBarOpen(false);
          crossDocRef.current?.close();
          crossDocRef.current = null;
          searchProvider?.close();
        }}
      />
    ) : null;

  return {
    searchProvider,
    registerSearchProvider,
    openFind,
    openFindAll,
    findBarEl,
    viewerPlacesFind,
    canOpenFind,
    findOpen: findBarOpen,
    scope,
    setScope,
  };
}
