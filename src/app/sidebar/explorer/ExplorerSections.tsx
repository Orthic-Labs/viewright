// The explorer sidebar body: three collapsible sections — Pinned (dirs first, then files;
// pinned dirs expand like tree nodes), Recent (first 5 + "Show more…"), and Locations (the lazy
// directory tree) — inside the sidebar's outer-left-scrollbar nav. Owns section open/closed state,
// the persisted explorer record, active-file reveal, and the row context menu.
import type { ReactNode } from "react";
import "../../../styles/explorer.css";
import { CaretDown } from "@phosphor-icons/react/dist/icons/CaretDown";
import type { DocFormat } from "@rightkit/document-core/documents/types";
import {
  FileTypeIcon,
  useExplorerSectionsModel,
  type ExplorerSectionsProps,
  type ExplorerSectionState,
} from "@rightkit/document-workspace";
import { ExplorerTree } from "./ExplorerTree";
import { ExplorerRowMenu } from "./ExplorerRowMenu";

export type { ExplorerSectionsProps };

function Section({
  id,
  label,
  count,
  open,
  onToggle,
  children,
}: {
  id: keyof ExplorerSectionState;
  label: string;
  count?: number;
  open: boolean;
  onToggle: (id: keyof ExplorerSectionState) => void;
  children: ReactNode;
}) {
  const bodyId = `vr-x-sec-${id}`;
  return (
    <div className={`vr-x-sec${open ? "" : " closed"}`}>
      <button
        type="button"
        className="vr-x-sec-h vr-press"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => onToggle(id)}
      >
        <CaretDown size={10} weight="regular" className="vr-x-sec-caret" aria-hidden />
        <span className="vr-x-sec-label">{label}</span>
        {count != null && count > 0 && <span className="vr-x-sec-count">{count}</span>}
      </button>
      <div id={bodyId} className="vr-x-sec-b">
        {children}
      </div>
    </div>
  );
}

export function ExplorerSections({
  searchQuery = "",
  onSearchDir,
  activePath,
  openPaths,
  recents,
  pinnedPaths,
  pinnedEntries,
  onActivate,
  onOpenRecent,
  onOpenPath,
  onTogglePin,
  onTogglePinDir,
  onClearRecents,
}: ExplorerSectionsProps) {
  const {
    tree,
    sections,
    toggleSection,
    showAllRecent,
    setShowAllRecent,
    menu,
    setMenu,
    revealPath,
    scrollRef,
    onScroll,
    activateNode,
    openMenu,
    openRecentMenu,
    locationRoots,
    pinnedRoots,
    recentFiles,
    visibleRecents,
    hiddenRecentCount,
    searchResults,
    pinnedActivePath,
    recentActivePath,
    locationsActivePath,
    onRecentKey,
  } = useExplorerSectionsModel({
    searchQuery,
    onSearchDir,
    activePath,
    openPaths,
    recents,
    pinnedPaths,
    pinnedEntries,
    onActivate,
    onOpenRecent,
    onOpenPath,
  });

  return (
    <nav
      ref={scrollRef}
      aria-label="Files"
      data-vr-sidebar-explorer
      onScroll={onScroll}
      className="vr-explorer min-h-0 flex-1 overflow-x-hidden overflow-y-auto font-sans text-paper [direction:rtl] [&>*]:[direction:ltr]"
    >
      {searchQuery.trim() ? (
        <div data-vr-document-search-results>
          <p className="vr-x-empty" role="status">
            {searchResults.length
              ? `${searchResults.length} ${searchResults.length === 1 ? "document" : "documents"}`
              : "No matching documents"}
          </p>
          {searchResults.map(([key, file]) => (
            <button
              type="button"
              key={key}
              title={file.path ?? file.name}
              data-vr-document-search-path={file.path}
              aria-current={file.path === activePath || undefined}
              className={`vr-x-row vr-x-lrow w-full text-left${file.path === activePath ? " vr-x-sel" : ""}`}
              onClick={file.open}
            >
              <span className="vr-x-caret" aria-hidden />
              <span className="vr-x-icn" aria-hidden>
                <FileTypeIcon format={file.format} path={file.path ?? file.name} size={22} />
              </span>
              <span className="vr-x-name">{file.name}</span>
            </button>
          ))}
        </div>
      ) : (
        <>
          {pinnedRoots.length > 0 && (
            <Section
              id="pinned"
              label="Pinned"
              count={pinnedEntries.length}
              open={sections.pinned}
              onToggle={toggleSection}
            >
              <ExplorerTree
                ariaLabel="Pinned"
                roots={pinnedRoots}
                tree={tree}
                activePath={pinnedActivePath}
                openPaths={openPaths}
                onActivateRow={activateNode}
                onOpenMenu={openMenu}
              />
            </Section>
          )}

          <Section
            id="recent"
            label="Recent"
            count={recentFiles.length}
            open={sections.recent}
            onToggle={toggleSection}
          >
            {recentFiles.length === 0 ? (
              <div className="vr-x-empty">No recent files</div>
            ) : (
              <>
                {visibleRecents.map((r) => {
                  const selected = !!recentActivePath && r.displayPath === recentActivePath;
                  const open = !selected && !!r.displayPath && openPaths.has(r.displayPath);
                  const description = r.displayPath ?? r.displayName;
                  return (
                    <div
                      key={r.displayPath ?? r.token}
                      role="button"
                      tabIndex={0}
                      title={description}
                      aria-label={r.displayName}
                      aria-description={open ? `${description} (open in a tab)` : description}
                      data-vr-recent-path={r.displayPath}
                      aria-current={selected || undefined}
                      className={`vr-x-row vr-x-lrow${selected ? " vr-x-sel" : ""}`}
                      onClick={() => void onOpenRecent(r)}
                      onKeyDown={onRecentKey(r)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openRecentMenu(r, e.clientX, e.clientY);
                      }}
                    >
                      <span className="vr-x-caret" aria-hidden />
                      <span className="vr-x-icn" aria-hidden>
                        <FileTypeIcon format={r.format as DocFormat} path={description} size={22} />
                      </span>
                      <span className="vr-x-name">{r.displayName}</span>
                      {open && <span className="vr-x-open" title="Open in a tab" aria-hidden />}
                    </div>
                  );
                })}
                {hiddenRecentCount > 0 && (
                  <button
                    type="button"
                    className="vr-x-more vr-press vr-focus"
                    onClick={() => setShowAllRecent((v) => !v)}
                  >
                    {showAllRecent
                      ? "Show less"
                      : `Show ${hiddenRecentCount} more…`}
                  </button>
                )}
                <button
                  type="button"
                  className="vr-x-more vr-press vr-focus"
                  onClick={onClearRecents}
                >
                  Clear recent files
                </button>
              </>
            )}
          </Section>

          <Section
            id="locations"
            label="Locations"
            open={sections.locations}
            onToggle={toggleSection}
          >
            {locationRoots.length === 0 ? (
              <div className="vr-x-empty">No locations</div>
            ) : (
              <ExplorerTree
                ariaLabel="Locations"
                roots={locationRoots}
                tree={tree}
                activePath={locationsActivePath}
                revealPath={revealPath}
                openPaths={openPaths}
                onActivateRow={activateNode}
                onOpenMenu={openMenu}
              />
            )}
          </Section>
        </>
      )}

      {menu && (
        <ExplorerRowMenu
          menu={menu}
          onClose={() => setMenu(null)}
          onTogglePin={onTogglePin}
          onTogglePinDir={onTogglePinDir}
        />
      )}
    </nav>
  );
}
