// The "…" button of the bottom bar. The Markdown editor puts its less used tools (focus, outline, links
// and so on) in the bar itself; styles/index.css shows that group as a menu above the bar while this is
// open, and lets a source toolbar that does not fit take all the rows it needs.
import { useEffect, useRef, useState } from "react";
import { DotsThree } from "@phosphor-icons/react/dist/icons/DotsThree";

const MENU = '[role="toolbar"][aria-label="Markdown tools"]';
const SOURCE = ".vr-chrome.vr-capsule-scroll";
const OUTLINE = '[title="Jump to heading"]';
const TABLE = '[title="Table"], [title="Row"], [title="Column"], [title="Align"]';

/** Marks the editor's tools for styles/index.css, which would need costly `:has()` rules to find them. */
function markTools(bar: Element) {
  const marks = ["data-vr-tool-first", "data-vr-tool-group", "data-vr-tool-named"];
  for (const mark of marks) {
    for (const tool of bar.querySelectorAll(`[${mark}]`)) tool.removeAttribute(mark);
  }
  const menu = bar.querySelector(MENU);
  bar.closest("[data-vr-dock]")?.toggleAttribute("data-vr-page-tools", menu !== null);
  for (const tool of menu?.children ?? []) {
    tool.toggleAttribute("data-vr-tool-named", tool.querySelector(":scope > svg") === null);
  }
  for (const row of bar.querySelectorAll(".vr-capsule-scroll")) {
    // The outline button, the wrapper it sits in, and the group of source tools around that.
    for (const outline of row.querySelectorAll(OUTLINE)) {
      let part = outline;
      for (; part.parentElement && part.parentElement !== row; part = part.parentElement) {
        part.setAttribute("data-vr-tool-first", "");
      }
      part.setAttribute(part === outline ? "data-vr-tool-first" : "data-vr-tool-group", "");
    }
    if (!menu) continue;
    for (const tool of row.querySelectorAll(TABLE)) {
      const part = tool.parentElement === row ? tool : tool.parentElement;
      if (part?.parentElement === row) part.setAttribute("data-vr-tool-first", "");
    }
  }
}


export function MoreTools() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  // The button shows for a source toolbar only while that has more than fits.
  useEffect(() => {
    const bar = button.current?.closest("[data-vr-doc-bar]");
    if (!bar) return;
    const measure = () => {
      const row = bar.querySelector(SOURCE);
      const overflows = row !== null && row.scrollWidth > row.clientWidth + 1;
      bar.closest("[data-vr-dock]")?.toggleAttribute("data-vr-overflows", overflows);
    };
    const resized = new ResizeObserver(measure);
    resized.observe(bar);
    const changed = new MutationObserver(() => {
      markTools(bar);
      measure();
    });
    changed.observe(bar, { childList: true, subtree: true });
    markTools(bar);
    measure();
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, []);

  useEffect(() => {
    const bar = button.current?.closest("[data-vr-doc-bar]");
    if (!open || !bar) return;
    const menu = bar.querySelector<HTMLElement>(MENU);
    const shown = [menu, bar.querySelector<HTMLElement>(SOURCE)].filter((part) => part !== null);
    for (const part of shown) part.setAttribute("data-vr-more-open", "");
    menu?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();

    const close = () => setOpen(false);
    const pressOutside = (event: Event) => {
      const target = event.target as Node;
      if (!button.current?.contains(target) && !shown.some((part) => part.contains(target))) close();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
      button.current?.focus();
    };
    menu?.addEventListener("click", close);
    document.addEventListener("pointerdown", pressOutside, true);
    document.addEventListener("keydown", key, true);
    return () => {
      for (const part of shown) part.removeAttribute("data-vr-more-open");
      menu?.removeEventListener("click", close);
      document.removeEventListener("pointerdown", pressOutside, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);

  return (
    <button
      ref={button}
      type="button"
      data-vr-more-tools=""
      aria-label="More tools"
      aria-expanded={open}
      title="More tools"
      onClick={() => setOpen((was) => !was)}
      className="vr-press vr-focus"
    >
      <DotsThree size={18} weight="bold" aria-hidden />
    </button>
  );
}
