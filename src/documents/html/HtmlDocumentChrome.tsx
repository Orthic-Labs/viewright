import type { ReactNode } from "react";

export function HtmlNavChrome({
  activePath,
  interactive,
  stopped,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onStop,
  onReload,
}: {
  activePath: string;
  interactive: boolean;
  stopped: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onStop: () => void;
  onReload: () => void;
}) {
  return (
    <div className="no-print flex shrink-0 items-center gap-2 border-b border-line bg-panel px-3 py-2 font-mono text-xs">
      <ChromeButton ariaLabel="Back" disabled={!canGoBack} onClick={onBack}>
        back
      </ChromeButton>
      <ChromeButton ariaLabel="Forward" disabled={!canGoForward} onClick={onForward}>
        forward
      </ChromeButton>
      <span className="min-w-0 flex-1 truncate rounded border border-line bg-ink/50 px-3 py-1 text-muted" title={activePath}>
        {activePath}
      </span>
      {interactive && (
        <span
          className="shrink-0 rounded border border-copper/40 px-2 py-1 text-copper-hi"
          title="Interactive mode runs this local file's scripts in a confined, no-network sandbox (opaque origin — it cannot read ViewRight or reach the network). Switch to Safe in the View menu for a scriptless render."
        >
          scripts run
        </span>
      )}
      {interactive && !stopped && (
        <ChromeButton ariaLabel="Stop scripts" onClick={onStop}>
          stop
        </ChromeButton>
      )}
      <ChromeButton ariaLabel="Reload" onClick={onReload}>
        reload
      </ChromeButton>
    </div>
  );
}

export function InteractiveStopped({ onReload }: { onReload: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
      <p className="font-serif text-xl font-semibold text-paper">Interactive preview stopped</p>
      <p className="mt-2 max-w-md text-sm text-muted">
        The sandbox was unmounted, halting this page's scripts and timers. Reload to run it again, or switch to Safe in the View menu for a scriptless render.
      </p>
      <button onClick={onReload} className="mt-4 rounded border border-line px-4 py-2 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi">
        reload preview
      </button>
    </div>
  );
}

export function BlockedLinkPrompt({
  href,
  reason,
  onLocate,
  onCopy,
  onDismiss,
}: {
  href: string;
  reason: string;
  onLocate: () => void;
  onCopy: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="absolute bottom-4 left-1/2 z-30 w-[min(560px,calc(100%-2rem))] -translate-x-1/2 rounded-lg border border-line bg-panel-2 p-4 shadow-2xl">
      <p className="font-serif text-base font-semibold text-paper">Linked file not found</p>
      <p className="mt-1 text-sm text-muted">{reason} Locate it manually, copy the link, or dismiss this prompt.</p>
      <p className="mt-2 truncate font-mono text-xs text-muted-2">{href}</p>
      <div className="mt-3 flex justify-end gap-2 font-mono text-xs">
        <button onClick={onLocate} className="rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
          Locate file…
        </button>
        <button onClick={onCopy} className="rounded border border-line px-3 py-1.5 text-muted hover:text-paper">
          Copy link
        </button>
        <button onClick={onDismiss} className="rounded bg-copper/20 px-3 py-1.5 text-copper-hi hover:bg-copper/30">
          Dismiss
        </button>
      </div>
    </div>
  );
}

export function PreviewMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <p className="font-serif text-xl font-semibold text-paper">{title}</p>
      <p className="mt-2 max-w-xl text-sm text-muted">{body}</p>
    </div>
  );
}

function ChromeButton({ ariaLabel, disabled, onClick, children }: { ariaLabel: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className="rounded border border-line px-2 py-1 text-muted hover:border-copper hover:text-copper-hi disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-muted"
    >
      {children}
    </button>
  );
}
