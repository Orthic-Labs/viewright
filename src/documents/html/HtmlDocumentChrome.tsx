import type { ReactNode } from "react";
import { toast } from "../../state/toastBus";

/** Preview viewport, browser-style: full width vs. constrained device widths. */
export type Viewport = "desktop" | "tablet" | "mobile";

const ICON = "h-3.5 w-3.5";

function ChevronLeft() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={ICON}>
      <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function ChevronRight() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={ICON}>
      <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function ReloadIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={ICON}>
      <path d="M13 8a5 5 0 1 1-1.46-3.54M13 2.5V5h-2.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function StopIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={ICON}>
      <rect x="4" y="4" width="8" height="8" rx="1.2" fill="currentColor" />
    </svg>
  );
}
function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={ICON}>
      <path d="M5 3.5v9l8-4.5-8-4.5Z" fill="currentColor" />
    </svg>
  );
}

export function HtmlNavChrome({
  activePath,
  interactive,
  stopped,
  dirty,
  sourceOpen,
  viewport,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onStop,
  onToggleSource,
  onViewport,
  onReload,
}: {
  activePath: string;
  interactive: boolean;
  stopped: boolean;
  /** Active in-site page has unsaved edits (shows a `*` after the path). */
  dirty: boolean;
  /** Source drawer is open (toggles the `source` button's active state). */
  sourceOpen: boolean;
  /** Current preview viewport (desktop/tablet/mobile). */
  viewport: Viewport;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onStop: () => void;
  onToggleSource: () => void;
  onViewport: (v: Viewport) => void;
  onReload: () => void;
}) {
  const copyPath = () => {
    void navigator.clipboard
      ?.writeText(activePath)
      .then(() => toast("Path copied", "success"))
      .catch(() => toast("Couldn't copy path", "error"));
  };
  return (
    <div className="no-print vr-chrome flex min-w-0 shrink-0 items-center gap-1.5 overflow-x-auto border-b border-line bg-panel-2 px-2 py-1.5 font-mono text-xs">
      <ChromeButton ariaLabel="Back" disabled={!canGoBack} onClick={onBack}>
        <ChevronLeft />
      </ChromeButton>
      <ChromeButton ariaLabel="Forward" disabled={!canGoForward} onClick={onForward}>
        <ChevronRight />
      </ChromeButton>

      {/* Address bar: click the path to copy it; reload lives at the right edge, browser-style.
          Capped width so it doesn't stretch full-width and crowd the controls after it. */}
      <div className="hidden min-w-0 max-w-[54rem] flex-1 items-center rounded border border-line bg-ink/50 md:flex">
        <button
          type="button"
          onClick={copyPath}
          title={`${activePath}\n(click to copy)`}
          className="vr-focus min-w-0 flex-1 truncate px-3 py-1 text-left text-muted hover:text-paper"
        >
          {activePath}
          {dirty && <span className="text-copper-hi"> *</span>}
        </button>
        <button
          type="button"
          onClick={onReload}
          aria-label="Reload preview"
          title="Reload preview"
          className="vr-press vr-focus shrink-0 border-l border-line px-2 py-1 text-muted hover:text-copper-hi"
        >
          <ReloadIcon />
        </button>
      </div>

      {/* On narrow widths the address bar is hidden — keep reload reachable. */}
      <ChromeButton ariaLabel="Reload preview" onClick={onReload} className="md:hidden">
        <ReloadIcon />
      </ChromeButton>

      {interactive && (
        <ChromeButton
          ariaLabel={stopped ? "Run scripts" : "Stop scripts"}
          active={!stopped}
          onClick={stopped ? onReload : onStop}
          className="px-2"
          title={
            stopped
              ? "Scripts are stopped. Click to run this page again (confined, no-network sandbox)."
              : "Scripts are running in a confined, no-network sandbox (opaque origin — can't read ViewRight or reach the network). Click to stop."
          }
        >
          <span className="inline-flex items-center gap-1.5">
            scripts
            {stopped ? <PlayIcon /> : <StopIcon />}
          </span>
        </ChromeButton>
      )}
      {/* The address bar (flex-1, capped) absorbs the free space and is the first thing to shrink when
          the window narrows — no separate spacer fighting it for width. Viewports + source trail it. */}
      <ViewportSwitch value={viewport} onChange={onViewport} />
      <div className="w-2 shrink-0" />
      <ChromeButton ariaLabel="Toggle source" active={sourceOpen} onClick={onToggleSource} className="px-2.5">
        source
      </ChromeButton>
    </div>
  );
}

// Browser-style device toggle for the preview pane: full-width desktop vs. constrained tablet/phone.
function ViewportSwitch({ value, onChange }: { value: Viewport; onChange: (v: Viewport) => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Preview viewport">
      <ViewportButton label="Desktop" active={value === "desktop"} onClick={() => onChange("desktop")}>
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
          <rect x="1.5" y="2.5" width="13" height="9" rx="1" fill="none" stroke="currentColor" />
          <path d="M6 14h4M8 11.5V14" stroke="currentColor" />
        </svg>
      </ViewportButton>
      <ViewportButton label="Tablet" active={value === "tablet"} onClick={() => onChange("tablet")}>
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
          <rect x="3.5" y="1.5" width="9" height="13" rx="1.2" fill="none" stroke="currentColor" />
          <path d="M7 12.5h2" stroke="currentColor" />
        </svg>
      </ViewportButton>
      <ViewportButton label="Mobile" active={value === "mobile"} onClick={() => onChange("mobile")}>
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
          <rect x="5" y="1.5" width="6" height="13" rx="1.2" fill="none" stroke="currentColor" />
          <path d="M7.5 12.5h1" stroke="currentColor" />
        </svg>
      </ViewportButton>
    </div>
  );
}

function ViewportButton({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={`vr-press vr-focus flex items-center rounded border px-1.5 py-1 ${
        active ? "border-copper/60 bg-copper/20 text-copper-hi" : "border-line text-muted hover:border-copper hover:text-copper-hi"
      }`}
    >
      {children}
    </button>
  );
}

export function InteractiveStopped({ onReload }: { onReload: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
      <p className="font-serif text-xl font-semibold text-paper">Interactive preview stopped</p>
      <p className="mt-2 max-w-md text-sm text-muted">
        The sandbox was unmounted, halting this page's scripts and timers. Reload to run it again, or switch to Safe in the View menu for a scriptless render.
      </p>
      <button onClick={onReload} className="vr-press vr-focus mt-4 rounded border border-line px-4 py-2 font-mono text-xs text-muted hover:border-copper hover:text-copper-hi">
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

function ChromeButton({
  ariaLabel,
  title,
  disabled,
  active,
  onClick,
  className,
  children,
}: {
  ariaLabel: string;
  title?: string;
  disabled?: boolean;
  active?: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      aria-label={ariaLabel}
      aria-pressed={active}
      title={title ?? ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={`vr-press vr-focus flex shrink-0 items-center justify-center rounded border px-1.5 py-1 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-muted ${
        active ? "border-copper/60 bg-copper/20 text-copper-hi" : "border-line text-muted hover:border-copper hover:text-copper-hi"
      } ${className ?? ""}`}
    >
      {children}
    </button>
  );
}
