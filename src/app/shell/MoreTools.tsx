// The "…" button of the bottom bar. The Markdown editor puts its less used tools (focus, outline, links
// and so on) in the bar itself; styles/index.css shows that group as a menu above the bar while this is open.
import { useEffect, useRef, useState } from "react";
import { DotsThree } from "@phosphor-icons/react/dist/icons/DotsThree";

const GROUP = '[role="toolbar"][aria-label="Markdown tools"]';

export function MoreTools() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const group = button.current?.closest("[data-vr-doc-bar]")?.querySelector<HTMLElement>(GROUP);
    if (!open || !group) return;
    group.setAttribute("data-vr-more-open", "");
    group.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    const close = (event: Event) => {
      if (!button.current?.contains(event.target as Node)) setOpen(false);
    };
    const pressOutside = (event: Event) => {
      if (!group.contains(event.target as Node)) close(event);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    group.addEventListener("click", close);
    document.addEventListener("pointerdown", pressOutside, true);
    document.addEventListener("keydown", key, true);
    return () => {
      group.removeAttribute("data-vr-more-open");
      group.removeEventListener("click", close);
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
