import { useSettings } from "./settings";
import { BASE_THEME_IDS, themeById } from "./themes";
import { useEffect, useRef } from "react";

/** Compact theme menu from the sidebar footer. The interface font lives in Settings → Typography
 *  (a quick menu shouldn't restyle every control); "More settings…" opens the full panel. */
export function AppearanceMenu({ onClose, onMore }: { onClose: () => void; onMore: () => void }) {
  const { settings, update } = useSettings();
  const panelRef = useRef<HTMLDivElement>(null);

  // Keyboard: focus the selected theme on open, Escape closes, arrows move between themes.
  useEffect(() => {
    const panel = panelRef.current;
    panel?.querySelector<HTMLButtonElement>('[role="radio"][aria-checked="true"]')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (!panel || !["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key))
        return;
      const radios = [...panel.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
      const at = radios.indexOf(document.activeElement as HTMLButtonElement);
      if (at < 0) return;
      event.preventDefault();
      const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
      const next = radios[(at + step + radios.length) % radios.length];
      next.focus();
      next.click();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const options = [
    { id: "auto", name: "Auto", auto: true as const },
    ...BASE_THEME_IDS.map((id) => {
      const t = themeById(id);
      return {
        id: t.id,
        name: t.name,
        ink: t.tokens.ink,
        primary: t.tokens.primary,
        paper: t.tokens.paper,
      };
    }),
  ];

  return (
    <>
      <div className="fixed inset-0 z-30" aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-label="Theme"
        className="vr-glass-panel absolute bottom-12 left-2 z-40 w-60 rounded-lg p-2"
      >
        <div role="radiogroup" aria-label="Theme" className="flex flex-col">
          {options.map((o) => {
            const active = settings.themeId === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                onClick={() => update({ themeId: o.id })}
                className={`vr-focus flex h-9 items-center gap-2.5 rounded-md px-2 text-left font-sans text-[13px] ${
                  active ? "bg-copper/15 text-paper" : "text-paper/85 hover:bg-ink/30"
                }`}
              >
                <Dot {...o} />
                <span className="flex-1">{o.name}</span>
                {o.id === "auto" && <span className="text-[11px] text-muted">Follows system</span>}
                {active && (
                  <span aria-hidden="true" className="text-copper-hi">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            onMore();
            onClose();
          }}
          className="vr-focus mt-2 w-full rounded-md border border-line px-2 py-1.5 text-center font-sans text-xs text-muted hover:border-copper hover:text-paper"
        >
          More settings…
        </button>
      </div>
    </>
  );
}

function Dot({
  auto,
  ink,
  primary,
  paper,
}: {
  auto?: boolean;
  ink?: string;
  primary?: string;
  paper?: string;
}) {
  // Decorative swatch: a 3-segment pie of the theme's ink / primary / paper so dark themes stay
  // distinguishable; Auto is a two-tone light/dark pie. The row text carries the name.
  return (
    <span
      aria-hidden="true"
      className="h-5 w-5 shrink-0 rounded-full border border-line"
      style={{
        background: auto
          ? "conic-gradient(from 135deg, #F7F4EE 0 50%, #121417 50% 100%)"
          : `conic-gradient(from 135deg, ${ink} 0 33%, ${primary} 33% 66%, ${paper} 66% 100%)`,
      }}
    />
  );
}
