import { useCallback, useEffect, useRef, useState } from "react";
import { subscribeToasts, type Toast } from "../state/toastBus";

const TTL: Record<Toast["kind"], number> = { info: 3000, success: 3000, error: 6000 };

function ToastRow({
  toast,
  dismissing,
  onDismiss,
}: {
  toast: Toast;
  dismissing: boolean;
  onDismiss: () => void;
}) {
  const tone =
    toast.kind === "error"
      ? "border-[color:color-mix(in_srgb,#b3402a_55%,var(--line))] text-paper"
      : toast.kind === "success"
        ? "border-[color:color-mix(in_srgb,var(--accent-2)_50%,var(--line))] text-paper"
        : "border-line text-paper/90";
  return (
    <div
      role={toast.kind === "error" ? "alert" : undefined}
      className={`vr-toast-row${dismissing ? " vr-toast-exit" : ""} pointer-events-auto flex items-start gap-2 rounded-lg border ${tone} bg-panel px-2.5 py-1.5 font-sans text-xs shadow-2xl`}
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full ${toast.kind === "error" ? "bg-[#b3402a]" : toast.kind === "success" ? "bg-accent2" : "bg-copper"}`}
      />
      <span className="min-w-0 flex-1 break-words">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="vr-press vr-focus -mr-1 -mt-0.5 shrink-0 rounded px-1 text-muted-2 hover:bg-panel-2 hover:text-paper"
      >
        ✕
      </button>
    </div>
  );
}

// Single mount point for the toast bus. Bottom-right stack; the live region announces new toasts to
// assistive tech (polite for info/success, the error rows carry role="alert").
export function ToastViewport() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dismissing, setDismissing] = useState<Set<number>>(() => new Set());
  const timers = useRef<Map<number, number>>(new Map());

  const dismiss = useCallback((id: number) => {
    setDismissing((prev) => {
      if (prev.has(id)) return prev; // already animating out
      // cancel any pending TTL timer
      const ttl = timers.current.get(id);
      if (ttl != null) window.clearTimeout(ttl);
      // schedule actual removal after exit animation
      const exit = window.setTimeout(() => {
        setToasts((t) => t.filter((x) => x.id !== id));
        setDismissing((d) => {
          const n = new Set(d);
          n.delete(id);
          return n;
        });
        timers.current.delete(id); // this timer fired — stop tracking it (fixes a Map leak)
      }, 150);
      timers.current.set(id, exit);
      return new Set([...prev, id]);
    });
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToasts((toast) => {
      setToasts((prev) => [...prev.slice(-3), toast]); // cap the visible stack
      const timer = window.setTimeout(() => dismiss(toast.id), TTL[toast.kind]);
      timers.current.set(toast.id, timer);
    });
    const pending = timers.current;
    return () => {
      unsubscribe();
      for (const timer of pending.values()) window.clearTimeout(timer);
      pending.clear();
    };
  }, [dismiss]);

  return (
    <div
      className="no-print pointer-events-none fixed bottom-2 right-2 z-[95] flex max-h-[calc(100vh-1rem)] w-[min(20rem,calc(100vw-1rem))] flex-col gap-1.5 overflow-y-auto"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => (
        <ToastRow
          key={toast.id}
          toast={toast}
          dismissing={dismissing.has(toast.id)}
          onDismiss={() => dismiss(toast.id)}
        />
      ))}
    </div>
  );
}
