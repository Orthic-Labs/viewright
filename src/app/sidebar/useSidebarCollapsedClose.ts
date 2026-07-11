// The collapsed-rail "floating close X" state machine: shows/hides a portal-rendered close button
// next to whichever collapsed tab is hovered or focused, with a hover corridor so the cursor can
// travel from the tab row to the floating X without it vanishing mid-hop, plus keyboard support
// (Tab into the X, Enter/Space to close, Shift+Tab / Escape to return focus to the tab).
//
// Focus-within semantics: when focus leaves a tab row, the hide decision is deferred by one tick
// and re-checks document.activeElement. If focus landed on the close X or another tab in the
// same target, the X stays open. This prevents the 1ms hide/show flicker seen when focus moves
// rapidly inside the collapsed rail.
//
// This logic is regression-sensitive: it was the subject of several recent fix commits
// (ce671b3c, f31803e8, 0d833244, a0dc05e9) around the collapsed-tab close button
// lingering/flickering/dismiss-timing.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import type { LoadedDocument } from "../../documents/types";
import { logEvent } from "../../state/diagnostics";

export type CollapsedCloseState = {
  path: string;
  railRight: number;
  rowBottom: number;
  rowTop: number;
  top: number;
  zoneHeight: number;
  zoneLeft: number;
  zoneWidth: number;
};

export function useSidebarCollapsedClose({
  activePath,
  collapsed,
  onClose,
  openDocs,
}: {
  activePath: string | null;
  collapsed: boolean;
  onClose: (path: string) => void;
  openDocs: LoadedDocument[];
}) {
  const collapsedRailRef = useRef<HTMLElement | null>(null);
  const collapsedCloseRef = useRef<CollapsedCloseState | null>(null);
  const collapsedCloseButtonRef = useRef<HTMLButtonElement | null>(null);
  const collapsedCloseHideTimer = useRef<number | null>(null);
  const collapsedCloseFocusHideTimer = useRef<number | null>(null);
  const collapsedCloseLockedPath = useRef<string | null>(null);
  const collapsedTabButtons = useRef<Map<string, HTMLButtonElement>>(new Map());
  const collapsedTabRows = useRef<Map<string, HTMLDivElement>>(new Map());
  const [collapsedClose, setCollapsedClose] = useState<CollapsedCloseState | null>(null);

  const collapsedCloseDoc = collapsedClose
    ? (openDocs.find((doc) => doc.path === collapsedClose.path) ?? null)
    : null;
  const collapsedCloseDetail = useCallback(
    (path: string | null, reason: string) =>
      `reason=${reason}; path=${path ?? "none"}; active=${activePath ?? "none"}; tabs=${openDocs.length}`,
    [activePath, openDocs.length],
  );
  const isWithinCollapsedTabTarget = useCallback(
    (path: string, node: EventTarget | Node | null) =>
      node instanceof HTMLElement &&
      node.closest("[data-vr-tab-path]")?.getAttribute("data-vr-tab-path") === path,
    [],
  );
  const isWithinCollapsedCloseTarget = useCallback(
    (path: string, node: EventTarget | Node | null) =>
      node instanceof HTMLElement &&
      node
        .closest("[data-vr-collapsed-close-path]")
        ?.getAttribute("data-vr-collapsed-close-path") === path,
    [],
  );
  const setCollapsedCloseState = useCallback((next: CollapsedCloseState | null) => {
    collapsedCloseRef.current = next;
    if (!next) collapsedCloseButtonRef.current = null;
    setCollapsedClose(next);
  }, []);
  const setCollapsedTabRowRef = useCallback(
    (path: string) => (node: HTMLDivElement | null) => {
      if (node) collapsedTabRows.current.set(path, node);
      else collapsedTabRows.current.delete(path);
    },
    [],
  );
  const setCollapsedTabButtonRef = useCallback(
    (path: string) => (node: HTMLButtonElement | null) => {
      if (node) collapsedTabButtons.current.set(path, node);
      else collapsedTabButtons.current.delete(path);
    },
    [],
  );
  const cancelCollapsedCloseHide = useCallback(() => {
    if (collapsedCloseHideTimer.current != null) {
      window.clearTimeout(collapsedCloseHideTimer.current);
      collapsedCloseHideTimer.current = null;
    }
  }, []);
  const cancelCollapsedCloseFocusHide = useCallback(() => {
    if (collapsedCloseFocusHideTimer.current != null) {
      window.clearTimeout(collapsedCloseFocusHideTimer.current);
      collapsedCloseFocusHideTimer.current = null;
    }
  }, []);
  const hideCollapsedClose = useCallback(
    (reason: string) => {
      if (collapsedCloseHideTimer.current != null) {
        window.clearTimeout(collapsedCloseHideTimer.current);
        collapsedCloseHideTimer.current = null;
      }
      cancelCollapsedCloseFocusHide();
      const current = collapsedCloseRef.current;
      if (!current) return;
      collapsedCloseLockedPath.current = null;
      logEvent("sidebar:collapsed-close:hide", collapsedCloseDetail(current.path, reason));
      setCollapsedCloseState(null);
    },
    [collapsedCloseDetail, setCollapsedCloseState, cancelCollapsedCloseFocusHide],
  );
  const scheduleCollapsedCloseFocusHide = useCallback(
    (path: string, reason: string) => {
      cancelCollapsedCloseFocusHide();
      collapsedCloseFocusHideTimer.current = window.setTimeout(() => {
        collapsedCloseFocusHideTimer.current = null;
        const current = collapsedCloseRef.current;
        if (!current || current.path !== path) return;
        const active = document.activeElement;
        if (isWithinCollapsedCloseTarget(path, active) || isWithinCollapsedTabTarget(path, active))
          return;
        hideCollapsedClose(reason);
      }, 0);
    },
    [
      cancelCollapsedCloseFocusHide,
      hideCollapsedClose,
      isWithinCollapsedCloseTarget,
      isWithinCollapsedTabTarget,
    ],
  );
  const showCollapsedCloseFor = useCallback(
    (path: string, element: HTMLElement, reason: "pointerenter" | "focus") => {
      if (collapsedCloseLockedPath.current && collapsedCloseLockedPath.current !== path) return;
      if (collapsedCloseHideTimer.current != null) {
        window.clearTimeout(collapsedCloseHideTimer.current);
        collapsedCloseHideTimer.current = null;
      }
      cancelCollapsedCloseFocusHide();
      const tabRect = element.getBoundingClientRect();
      const railRect = collapsedRailRef.current?.getBoundingClientRect();
      if (!railRect) return;
      const zoneHeight = Math.max(48, tabRect.height + 16);
      const next: CollapsedCloseState = {
        path,
        railRight: railRect.right,
        rowBottom: tabRect.bottom,
        rowTop: tabRect.top,
        top: railRect ? tabRect.top - railRect.top : tabRect.top,
        zoneHeight,
        zoneLeft: railRect.left + 16,
        zoneWidth: 58,
      };
      const current = collapsedCloseRef.current;
      if (
        current?.path === next.path &&
        current.rowTop === next.rowTop &&
        current.zoneLeft === next.zoneLeft &&
        current.zoneHeight === next.zoneHeight
      ) {
        return;
      }
      if (reason === "focus") collapsedCloseLockedPath.current = path;
      logEvent(
        "sidebar:collapsed-close:show",
        `${collapsedCloseDetail(path, reason)}; top=${Math.round(next.top)}`,
      );
      setCollapsedCloseState(next);
    },
    [collapsedCloseDetail, setCollapsedCloseState, cancelCollapsedCloseFocusHide],
  );
  const hideCollapsedCloseSoon = useCallback(() => {
    if (collapsedCloseHideTimer.current != null) {
      window.clearTimeout(collapsedCloseHideTimer.current);
    }
    collapsedCloseHideTimer.current = window.setTimeout(() => {
      collapsedCloseHideTimer.current = null;
      const current = collapsedCloseRef.current;
      if (!current) return;
      collapsedCloseLockedPath.current = null;
      logEvent(
        "sidebar:collapsed-close:hide",
        collapsedCloseDetail(current.path, "pointerleave-timeout"),
      );
      setCollapsedCloseState(null);
    }, 60);
  }, [collapsedCloseDetail, setCollapsedCloseState]);
  const hideCollapsedCloseOnBlur = useCallback(
    (path: string) => (event: ReactFocusEvent<HTMLDivElement>) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      if (isWithinCollapsedCloseTarget(path, event.relatedTarget)) return;
      scheduleCollapsedCloseFocusHide(path, "blur");
    },
    [scheduleCollapsedCloseFocusHide, isWithinCollapsedCloseTarget],
  );
  // Single close path for mouse (pointerdown) and keyboard (Enter/Space). Hide first so the portal
  // unmounts before onClose re-renders the list; guard against a path that's already gone.
  const closeCollapsedTab = useCallback(
    (path: string, reason: string) => {
      logEvent("sidebar:collapsed-close:click", collapsedCloseDetail(path, reason));
      hideCollapsedClose(reason);
      if (!openDocs.some((doc) => doc.path === path)) return;
      onClose(path);
    },
    [collapsedCloseDetail, hideCollapsedClose, onClose, openDocs],
  );
  const focusCollapsedTabButton = useCallback((path: string) => {
    collapsedTabButtons.current.get(path)?.focus();
  }, []);
  const handleCollapsedTabKeyDown = useCallback(
    (path: string) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== "Tab" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey)
        return;
      if (collapsedCloseRef.current?.path !== path) return;
      event.preventDefault();
      collapsedCloseLockedPath.current = path;
      collapsedCloseButtonRef.current?.focus();
    },
    [],
  );
  const handleCollapsedCloseKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (
        (event.key === "Enter" || event.key === " ") &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        const path = collapsedCloseRef.current?.path;
        if (!path) return;
        // onClick is neutralized (close runs on pointerdown for mouse), so keyboard activation must
        // close here and preventDefault stops the button's default synthetic click.
        event.preventDefault();
        closeCollapsedTab(path, "keyboard");
        return;
      }
      if (
        event.key === "Tab" &&
        event.shiftKey &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        const path = collapsedCloseRef.current?.path;
        if (!path) return;
        event.preventDefault();
        focusCollapsedTabButton(path);
        return;
      }
      if (event.key === "Escape" && !event.altKey && !event.ctrlKey && !event.metaKey) {
        const path = collapsedCloseRef.current?.path;
        if (!path) return;
        event.preventDefault();
        hideCollapsedClose("keyboard-escape");
        focusCollapsedTabButton(path);
      }
    },
    [closeCollapsedTab, focusCollapsedTabButton, hideCollapsedClose],
  );

  useEffect(() => {
    if (!collapsedClose) return;
    if (!openDocs.some((doc) => doc.path === collapsedClose.path)) {
      logEvent(
        "sidebar:collapsed-close:hide",
        collapsedCloseDetail(collapsedClose.path, "openDocs-changed"),
      );
      collapsedCloseLockedPath.current = null;
      setCollapsedCloseState(null);
    }
  }, [collapsedClose, openDocs, setCollapsedCloseState, collapsedCloseDetail]);

  useEffect(() => {
    if (!collapsed) hideCollapsedClose("sidebar-expanded");
  }, [collapsed, hideCollapsedClose]);

  useEffect(() => {
    if (!collapsed || !collapsedClose) {
      collapsedCloseLockedPath.current = null;
      return;
    }
    const onPointerMove = (event: PointerEvent) => {
      const current = collapsedCloseRef.current;
      const railRect = collapsedRailRef.current?.getBoundingClientRect();
      const rowEl = current ? (collapsedTabRows.current.get(current.path) ?? null) : null;
      if (!current || !railRect || !rowEl) {
        hideCollapsedClose("geometry-missing");
        return;
      }
      const rowRect = rowEl.getBoundingClientRect();
      // Corridor bridges the tab row to the floating X, which overhangs the rail's right edge — so the
      // cursor can travel from the tab onto the X without it vanishing mid-hop. Kept tight (a few px
      // past the button at rail.left+58) so resting just outside the rail still dismisses.
      const corridor = {
        left: railRect.left + 14,
        right: railRect.left + 62,
        top: rowRect.top - 6,
        bottom: rowRect.bottom + 6,
      };
      const inCorridor =
        (event.clientX >= rowRect.left &&
          event.clientX <= rowRect.right &&
          event.clientY >= rowRect.top &&
          event.clientY <= rowRect.bottom) ||
        (event.clientX >= corridor.left &&
          event.clientX <= corridor.right &&
          event.clientY >= corridor.top &&
          event.clientY <= corridor.bottom);
      if (inCorridor) {
        cancelCollapsedCloseHide();
        return;
      }
      // Over a different collapsed row inside the rail: move the X to it. No mouse "lock" — the lock was
      // the regression (aaa96584); once the cursor touched the X it pinned the X to that row and refused
      // to move or hide. Keyboard/focus still locks via collapsedCloseLockedPath elsewhere for a11y.
      const hoveredRow =
        typeof document.elementsFromPoint === "function"
          ? (document
              .elementsFromPoint(event.clientX, event.clientY)
              .find((el) => el instanceof HTMLElement && el.dataset.vrCollapsedTabRowPath) as
              | HTMLElement
              | undefined)
          : undefined;
      const hoveredPath = hoveredRow?.dataset.vrCollapsedTabRowPath ?? null;
      if (hoveredPath && event.clientX <= railRect.right + 2) {
        const hoveredEl = collapsedTabRows.current.get(hoveredPath);
        if (hoveredEl) {
          showCollapsedCloseFor(hoveredPath, hoveredEl, "pointerenter");
          return;
        }
      }
      hideCollapsedCloseSoon();
    };
    const onResize = () => hideCollapsedClose("resize");
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
    };
  }, [
    collapsed,
    collapsedClose,
    hideCollapsedCloseSoon,
    hideCollapsedClose,
    showCollapsedCloseFor,
    cancelCollapsedCloseHide,
  ]);

  useEffect(() => {
    return () => {
      if (collapsedCloseHideTimer.current != null) {
        window.clearTimeout(collapsedCloseHideTimer.current);
      }
      if (collapsedCloseFocusHideTimer.current != null) {
        window.clearTimeout(collapsedCloseFocusHideTimer.current);
      }
    };
  }, []);

  return {
    collapsedClose,
    collapsedCloseButtonRef,
    collapsedCloseDetail,
    collapsedCloseDoc,
    collapsedRailRef,
    cancelCollapsedCloseHide,
    closeCollapsedTab,
    handleCollapsedCloseKeyDown,
    handleCollapsedTabKeyDown,
    hideCollapsedClose,
    hideCollapsedCloseOnBlur,
    hideCollapsedCloseSoon,
    isWithinCollapsedTabTarget,
    setCollapsedTabButtonRef,
    setCollapsedTabRowRef,
    showCollapsedCloseFor,
  };
}
