import { useSettings } from "./settings";
import { BASE_THEME_IDS, themeById } from "./themes";
import { BUNDLED_FONTS } from "./fonts";

/** Compact appearance popover (theme + font), Claude/VS-Code style. "More…" opens the full panel. */
export function AppearanceMenu({ onClose, onMore }: { onClose: () => void; onMore: () => void }) {
  const { settings, update } = useSettings();

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div className="vr-glass-panel absolute bottom-12 left-2 z-40 w-60 rounded-lg p-3">
        <Label>Theme</Label>
        <div className="mb-3 flex flex-wrap gap-1.5">
          <Dot
            auto
            active={settings.themeId === "auto"}
            onClick={() => update({ themeId: "auto" })}
            title="Auto"
          />
          {BASE_THEME_IDS.map((id) => {
            const t = themeById(id);
            return (
              <Dot
                key={t.id}
                active={settings.themeId === t.id}
                onClick={() => update({ themeId: t.id })}
                ink={t.tokens.ink}
                primary={t.tokens.primary}
                paper={t.tokens.paper}
                title={t.name}
              />
            );
          })}
        </div>

        <Label>Font</Label>
        <div className="mb-3 flex flex-wrap gap-1">
          {BUNDLED_FONTS.map((f) => (
            <button
              type="button"
              key={f.id}
              onClick={() => update({ fontFamily: f.id })}
              title={f.name}
              style={{ fontFamily: f.stack }}
              className={`rounded border px-2 py-0.5 text-xs ${
                settings.fontFamily === f.id
                  ? "border-copper text-copper-hi"
                  : "border-line text-muted hover:text-paper"
              }`}
            >
              {f.name.split(" ")[0]}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            onMore();
            onClose();
          }}
          className="w-full rounded border border-line px-2 py-1 text-center font-mono text-xs text-muted hover:border-copper hover:text-copper-hi"
        >
          More settings…
        </button>
      </div>
    </>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-2">
      {children}
    </div>
  );
}

function Dot({
  active,
  auto,
  ink,
  primary,
  paper,
  title,
  onClick,
}: {
  active: boolean;
  auto?: boolean;
  ink?: string;
  primary?: string;
  paper?: string;
  title: string;
  onClick: () => void;
}) {
  // Each theme swatch is a 3-wedge pie of its ink / primary / paper, so dark themes with
  // near-black backgrounds stay distinguishable. Auto is a clean two-tone (paper/ink) pie.
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`h-6 w-6 rounded-full border-2 ${active ? "border-copper" : "border-line hover:border-muted-2"}`}
      style={{
        background: auto
          ? "conic-gradient(from 135deg, #F7F4EE 0 50%, #121417 50% 100%)"
          : `conic-gradient(from 135deg, ${ink} 0 33%, ${primary} 33% 66%, ${paper} 66% 100%)`,
      }}
    />
  );
}
