import { useEffect, useRef, useState } from "react";
import { subscribeToasts, type Toast } from "../state/toastBus";

const TTL: Record<Toast["kind"], number> = { info: 3000, success: 3000, error: 6000 };

function ToastRow({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const tone =
    toast.kind === "error"
      ? "border-[color:color-mix(in_srgb,#b3402a_55%,var(--line))] text-paper"
      : toast.kind === "success"
        ? "border-[color:color-mix(in_srgb,var(--accent-2)_50%,var(--line))] text-paper"
        : "border-line text-paper/90";
  return (
    <div role={toast.kind === "error" ? "alert" : undefined} className={`pointer-events-auto flex items-start gap-2 rounded-lg border ${tone} bg-panel px-3 py-2 font-mono text-xs shadow-2xl`}>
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
  const timers = useRef<Map<number, number>>(new Map());

  const dismiss = (id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer != null) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  };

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
  }, []);

  return (
    <div className="no-print pointer-events-none fixed bottom-4 right-4 z-[95] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <ToastRow key={toast.id} toast={toast} onDismiss={() => dismiss(toast.id)} />
      ))}
    </div>
  );
}
