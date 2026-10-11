import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle } from "@phosphor-icons/react/dist/icons/CheckCircle";
import { Info } from "@phosphor-icons/react/dist/icons/Info";
import { WarningCircle } from "@phosphor-icons/react/dist/icons/WarningCircle";
import { defaultToastBus, type Toast, type ToastKind } from "@rightkit/platform-ui/headless";

const KIND_ICON: Record<ToastKind, typeof Info> = {
  info: Info,
  success: CheckCircle,
  warning: WarningCircle,
  error: WarningCircle,
};

function ToastRow({
  toast,
  dismissing,
  onDismiss,
}: {
  toast: Toast;
  dismissing: boolean;
  onDismiss: () => void;
}) {
  const KindIcon = KIND_ICON[toast.kind];
  return (
    <div
      role={toast.kind === "error" ? "alert" : undefined}
      className={`vr-toast-row${dismissing ? " vr-toast-exit" : ""} vr-capsule vr-over-content pointer-events-auto h-10 w-fit max-w-full gap-2.5 pl-4 pr-2 font-sans text-[13px] font-medium text-paper`}
    >
      <KindIcon size={16} weight="regular" aria-hidden="true" className="shrink-0 text-copper" />
      <span className="min-w-0 flex-1 truncate">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="vr-press vr-focus flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-2 hover:bg-ink/40 hover:text-paper"
      >
        ✕
      </button>
    </div>
  );
}

// Single mount point for the toast bus. Centred bottom capsules; the live region announces new
// toasts to assistive tech (polite for info/success, the error rows carry role="alert").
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
    const unsubscribe = defaultToastBus.subscribe((event) => {
      if (event.type !== "push") return;
      const toast = event.toast;
      setToasts((prev) => [...prev.slice(-3), toast]); // cap the visible stack
      const timer = window.setTimeout(() => dismiss(toast.id), toast.ttl); // package defaults: info/success 3000, error 6000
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
      className="no-print pointer-events-none fixed bottom-4 left-1/2 z-[95] flex max-h-[calc(100vh-2rem)] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 flex-col items-center gap-2 overflow-y-auto"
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
