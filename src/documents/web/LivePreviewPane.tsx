import { useEffect, useState } from "react";
import type { LoadedDocument, WebDocument } from "../types";
import { openDevtools } from "../../state/bridge";
import { isViewRightAppOrigin } from "./webUrl";
import { PreviewMessage } from "../PreviewMessage";
import { ViewportSwitch, viewportWidthPx, type Viewport } from "../previewViewport";
import { ChromeButton } from "../ChromeButton";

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
  const [viewport, setViewport] = useState<Viewport>("desktop");

  // Ctrl+R / F5 (dispatched from the global shortcut handler as "viewright:web-reload") remounts the
  // iframe — same as the chrome reload button — so the loopback URL re-fetches from the dev server.
  useEffect(() => {
    const onReload = () => setReloadKey((n) => n + 1);
    window.addEventListener("viewright:web-reload", onReload);
    return () => window.removeEventListener("viewright:web-reload", onReload);
  }, []);
  const blockedOwnOrigin = isViewRightAppOrigin(web.url);
  const width = viewportWidthPx(viewport); // null = full-width desktop; otherwise a device frame

  // Security note (audited 2026-06-02): `allow-scripts allow-same-origin` is the documented
  // sandbox-escape combo ONLY when the framed content is same-origin with this app — then it could
  // reach window.frameElement and strip its own sandbox. Here `src` is a CROSS-ORIGIN loopback URL (a
  // separate dev-server origin), so the framed page cannot access frameElement and cannot escape.
  // `allow-same-origin` is required so the previewed dev server keeps its own cookies/storage/fetch +
  // HMR. Containment is the loopback clamp in normalizeLivePreviewUrl (http/https + localhost/127/::1
  // only) plus the self-origin block — do NOT remove allow-same-origin; no real security gain.
  const frame = (
    <iframe
      key={reloadKey}
      title="Live URL preview"
      src={web.url}
      sandbox="allow-scripts allow-same-origin allow-forms"
      className="h-full w-full border-0 bg-white"
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink">
      <PreviewChrome
        label={web.url}
        viewport={viewport}
        onViewport={setViewport}
        onReload={() => setReloadKey((n) => n + 1)}
        onDevtools={() => void openDevtools()}
      />
      {blockedOwnOrigin ? (
        <PreviewMessage title="ViewRight cannot frame itself" body="Open a different localhost app or port." />
      ) : width ? (
        // Browser-style device frame: constrain the preview width, centered on a backdrop.
        <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-ink/50 p-4">
          <div className="h-full overflow-hidden rounded-md border border-line bg-white shadow-2xl" style={{ width, maxWidth: "100%" }}>
            {frame}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1">{frame}</div>
      )}
    </div>
  );
}

function PreviewChrome({
  label,
  viewport,
  onViewport,
  onReload,
  onDevtools,
}: {
  label: string;
  viewport: Viewport;
  onViewport: (v: Viewport) => void;
  onReload: () => void;
  onDevtools?: () => void;
}) {
  return (
    <div className="no-print vr-chrome flex shrink-0 items-center gap-2 border-b border-line bg-panel-2 px-3 py-2 font-mono text-xs">
      <span className="min-w-0 flex-1 truncate rounded border border-line bg-ink/50 px-3 py-1 text-muted" title={label}>
        {label}
      </span>
      <ViewportSwitch value={viewport} onChange={onViewport} />
      <ChromeButton ariaLabel="Reload live preview" onClick={onReload}>
        reload
      </ChromeButton>
      {onDevtools && (
        <ChromeButton ariaLabel="Open DevTools" onClick={onDevtools}>
          devtools
        </ChromeButton>
      )}
    </div>
  );
}

