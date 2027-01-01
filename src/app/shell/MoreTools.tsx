// The "…" button of the bottom bar. The Markdown editor puts its less used tools (focus, outline, links
// and so on) in the bar itself; styles/index.css shows that group as a menu above the bar while this is
// open, and lets a source toolbar that does not fit take all the rows it needs.
import { useEffect, useRef, useState } from "react";
import { DotsThree } from "@phosphor-icons/react/dist/icons/DotsThree";

const MENU = '[role="toolbar"][aria-label="Markdown tools"]';
const SOURCE = ".vr-chrome.vr-capsule-scroll";

export function MoreTools() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  // The button shows for a source toolbar only while that has more than fits.
  useEffect(() => {
    const bar = button.current?.closest("[data-vr-doc-bar]");
    if (!bar) return;
    const measure = () => {
      const row = bar.querySelector(SOURCE);
      row?.toggleAttribute("data-vr-overflows", row.scrollWidth > row.clientWidth + 1);
    };
    const resized = new ResizeObserver(measure);
    resized.observe(bar);
    const changed = new MutationObserver(measure);
    changed.observe(bar, { childList: true, subtree: true });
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
