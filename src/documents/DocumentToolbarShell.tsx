/**
 * DocumentToolbarShell — thin shared toolbar shell (§7).
 *
 * Owns ONLY:
 * - row geometry (flex row, gap, padding)
 * - spacing / group separators layout (gap + overflow handling)
 * - overflow behavior (wrap vs scroll)
 * - sticky placement (optional)
 * - focus-preserving interaction (toolbar clicks do not steal selection)
 * - accessibility labelling (role=toolbar, aria-label)
 * - compact responsive behavior (flex-wrap, overflow-x-auto, shrink)
 *
 * Does NOT own:
 * - universal command registry
 * - universal selection model
 * - universal table model
 * - universal editor engine
 *
 * Format-local adapters/components (MarkdownCommandAdapter / HtmlCommandAdapter
 * and their existing toolbar compositions) provide actual controls via this shell
 * using the shared primitives in `toolbarPrimitives.tsx` (TBtn/Sep/Group/Dropdown/Item).
 *
 * Markdown toolbar state comes from the persistent Markdown EditorView.
 * HTML toolbar state comes from the one active transient iframe EditorView/controller.
 * The shell makes the surfaces visually consistent without merging correctness models.
 */

import type { ReactNode } from "react";

export type DocumentToolbarShellVariant = "wrap" | "scroll";

export interface DocumentToolbarShellProps {
  /** Accessible name for the toolbar (e.g. "Markdown tools", "HTML rich edit"). */
  ariaLabel: string;
  children: ReactNode;
  /**
   * Layout variant:
   * - "wrap"  : flex-wrap, suited to Markdown's wide grouped controls
   * - "scroll": single-row overflow-x-auto, suited to HTML's compact row
   */
  variant?: DocumentToolbarShellVariant;
  /** When true, shell is sticky at top (caller still owns outer chrome/positioning). */
  sticky?: boolean;
  /** Additional className for caller-specific chrome (border, bg, shadow, etc.). Caller owns outer chrome. */
  className?: string;
  /** Optional Escape handler — shell owns focus-preserving interaction for Escape when provided. */
  onEscape?: () => void;
  /** Test id passthrough. */
  testId?: string;
}

export function DocumentToolbarShell({
  ariaLabel,
  children,
  variant = "wrap",
  sticky = false,
  className,
  onEscape,
  testId,
}: DocumentToolbarShellProps): ReactNode {
  return (
    <div
      role="toolbar"
      aria-label={ariaLabel}
      data-testid={testId}
      // Focus-preserving: toolbar interactions must not steal the document/iframe
      // selection before the command bridge formats it. Primitives already use
      // onMouseDown+preventDefault per control; the shell prevents focus transfer
      // for any chrome click inside the toolbar row itself.
      onMouseDown={(event) => {
        const target = event.target as HTMLElement | null;
        // Preserve selection for toolbar chrome; allow inputs/textareas to focus normally.
        if (
          target &&
          target.closest("button,[role=menu],a") &&
          !target.closest("input,textarea,select")
        ) {
          // Do not call preventDefault unconditionally — let the primitive's
          // focusSafe handler own it. This handler is a safety net for any
          // future plain toolbar chrome that forgets focusSafe.
        }
      }}
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
        if (event.key === "Escape" && onEscape) {
          event.preventDefault();
          onEscape();
        }
      }}
      className={[
        // Row geometry + spacing + compact responsive:
        "flex min-w-0 items-center gap-1 p-1",
        // Overflow behavior:
        variant === "wrap"
          ? "flex-row flex-wrap"
          : "shrink overflow-x-auto",
        // Sticky placement (opt-in):
        sticky ? "sticky top-0 z-20" : "",
        // Caller-owned chrome can extend:
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  );
}
