import { useEffect, type RefObject } from "react";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Trap Tab focus inside `ref` while `active`, focus the first control on open, and restore focus to
 * the previously-focused element on close. Shared so modal surfaces (help overlay, dialogs) don't each
 * reimplement it. Scoped to the container's own keydown so a focused editor elsewhere is unaffected.
 */
export function useFocusTrap(
  ref: RefObject<HTMLElement | null>,
  active = true,
  opts: { autoFocus?: boolean } = {},
) {
  const { autoFocus = true } = opts;
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    // No offsetParent visibility filter: it's null for descendants of a position:fixed container
    // (our overlays) and unsupported in jsdom. `:not([disabled])` in the selector is enough here.
    const items = () => Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE));

    // autoFocus=false lets a dialog keep its own smarter initial focus (e.g. LinkDialog jumping to
    // the Address field when the display text is already filled).
    if (autoFocus) items()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const focusable = items();
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      if (event.shiftKey && (current === first || !el.contains(current))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus();
      }
    };

    el.addEventListener("keydown", onKeyDown);
    return () => {
      el.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [ref, active, autoFocus]);
}
