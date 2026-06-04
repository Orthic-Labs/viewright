import { useEffect, useState, type ReactNode } from "react";
import { FindBar } from "./FindBar";
import type { LoadedDocument, SearchProvider, ViewMode } from "../documents/types";

/**
 * Shared find/replace controller: the registered provider, find-bar open/replace state (reset when
 * the active doc changes), and the single FindBar element. Also decides whether the active viewer
 * places the bar itself (scroll-owning: PDF / DOCX / source editors) vs App rendering it at
 * the content-region top (Markdown preview). Returns `canOpenFind` for the keyboard shortcut.
 */
export function useSearchController(activePath: string | null, active: LoadedDocument | null, view: ViewMode) {
  const [searchProvider, setSearchProvider] = useState<SearchProvider | null>(null);
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [replaceMode, setReplaceMode] = useState(false);

  useEffect(() => {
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
      view === "split" ||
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

  return { searchProvider, setSearchProvider, openFind, findBarEl, viewerPlacesFind, canOpenFind, findOpen: findBarOpen };
}
