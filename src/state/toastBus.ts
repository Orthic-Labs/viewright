// A tiny, dependency-free toast bus. Any module (React or not) can call `toast(...)`; the single
// ToastViewport mounted in App subscribes and renders the stack inside an aria-live region, so toasts
// double as screen-reader announcements. Kept out of React context so non-component code (save
// pipeline, bridges, utilities) can announce without prop-drilling.

export type ToastKind = "info" | "success" | "error";
export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

let seq = 0;
const listeners = new Set<(toast: Toast) => void>();

export function toast(message: string, kind: ToastKind = "info"): number {
  const item: Toast = { id: ++seq, message, kind };
  for (const listener of listeners) listener(item);
  return item.id;
}

export function subscribeToasts(listener: (toast: Toast) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
