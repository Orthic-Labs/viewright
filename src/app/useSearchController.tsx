import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FindBar } from "./FindBar";
import type { LoadedDocument, SearchProvider, ViewMode } from "../documents/types";

/**
 * Shared find/replace controller. With keep-alive, several viewers can be mounted at once, so search
 * providers are registered PATH-SCOPED (each viewer registers its own path's provider on mount /
 * null on unmount); the LIVE provider that Find uses is the active tab's, re-selected on tab switch
 * (NOT on remount). Also owns find-bar open/replace state and the single FindBar element, and decides
 * whether the active viewer places the bar itself (scroll-owning) vs App rendering it at the top.
 */
export function useSearchController(activePath: string | null, active: LoadedDocument | null, view: ViewMode) {
  const [searchProvider, setSearchProvider] = useState<SearchProvider | null>(null);
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [replaceMode, setReplaceMode] = useState(false);
  const providers = useRef<Map<string, SearchProvider>>(new Map());
  const activePathRef = useRef(activePath);
  activePathRef.current = activePath;

  // A viewer registers (provider) / unregisters (null) its OWN path. If it's the active tab, it also
  // becomes the live provider immediately.
  const registerSearchProvider = useCallback((path: string, provider: SearchProvider | null) => {
    if (provider) providers.current.set(path, provider);
    else providers.current.delete(path);
    if (path === activePathRef.current) setSearchProvider(provider);
  }, []);

  // On tab switch, swap to that tab's already-registered provider (warm panes don't remount).
  useEffect(() => {
    setSearchProvider(providers.current.get(activePath ?? "") ?? null);
    setFindBarOpen(false);
    setReplaceMode(false);
  }, [activePath]);

  const openFind = (replace: boolean) => {
    setReplaceMode(replace);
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
  const canOpenFind = !!searchProvider || (active?.format === "html" && (view === "preview" || view === "interactive")) || active?.format === "docx";

  const findBarEl: ReactNode =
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

  return { searchProvider, registerSearchProvider, openFind, findBarEl, viewerPlacesFind, canOpenFind, findOpen: findBarOpen };
}
