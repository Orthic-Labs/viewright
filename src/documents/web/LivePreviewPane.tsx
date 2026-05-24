import { useState, type ReactNode } from "react";
import type { LoadedDocument, WebDocument } from "../types";
import { openExternal } from "../../state/bridge";
import { isReadRightAppOrigin } from "./webUrl";

interface Props {
  doc: LoadedDocument;
}

/**
 * Live preview of a loopback URL (Open URL → http(s)://localhost). Local `.html` files are NOT
 * handled here anymore — they're owned by the normal html document tab (HtmlDocument), which renders
 * the interactive/code/safe modes. `web` tabs are exclusively Open-URL / localhost live previews.
 */
export function LivePreviewPane({ doc }: Props) {
  if (!doc.web) {
    return <PreviewMessage title="Preview unavailable" body="This tab is missing its web session metadata." />;
  }
  return <LiveUrlPreview web={doc.web} />;
}

function LiveUrlPreview({ web }: { web: WebDocument }) {
  const [reloadKey, setReloadKey] = useState(0);
  const blockedOwnOrigin = isReadRightAppOrigin(web.url);

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink">
      <PreviewChrome label={web.url} onReload={() => setReloadKey((n) => n + 1)} onOpenExternal={() => void openExternal(web.url)} />
      {blockedOwnOrigin ? (
        <PreviewMessage title="ReadRight cannot frame itself" body="Open a different localhost app or port." />
      ) : (
        <iframe
          key={reloadKey}
          title="Live URL preview"
          src={web.url}
          sandbox="allow-scripts allow-same-origin allow-forms"
          className="min-h-0 flex-1 border-0 bg-white"
        />
      )}
    </div>
  );
}

function PreviewChrome({
  label,
  onReload,
  onOpenExternal,
}: {
  label: string;
  onReload: () => void;
  onOpenExternal?: () => void;
}) {
  return (
    <div className="no-print flex shrink-0 items-center gap-2 border-b border-line bg-panel px-3 py-2 font-mono text-xs">
      <span className="min-w-0 flex-1 truncate rounded border border-line bg-ink/50 px-3 py-1 text-muted" title={label}>
        {label}
      </span>
      <ChromeButton ariaLabel="Reload live preview" onClick={onReload}>
        reload
      </ChromeButton>
      {onOpenExternal && (
        <ChromeButton ariaLabel="Open live preview in browser" onClick={onOpenExternal}>
          browser
        </ChromeButton>
      )}
    </div>
  );
}

function ChromeButton({ ariaLabel, onClick, children }: { ariaLabel: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-label={ariaLabel}
      onClick={onClick}
      className="rounded border border-line px-2 py-1 text-muted hover:border-copper hover:text-copper-hi"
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
