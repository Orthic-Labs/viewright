import { useEffect, useRef, useState, type ReactNode } from "react";
import { AboutSection } from "./sections/AboutSection";
import { DiagnosticsSection } from "./sections/DiagnosticsSection";
import { EditorSection } from "./sections/EditorSection";
import { PrivacySection } from "./sections/PrivacySection";
import { ThemeSection } from "./sections/ThemeSection";
import { TypographySection } from "./sections/TypographySection";
import { UpdatesSection } from "./sections/UpdatesSection";

type SectionId =
  | "theme"
  | "typography"
  | "editor"
  | "privacy"
  | "updates"
  | "diagnostics"
  | "about";

const SECTION_TITLES: Record<SectionId, string> = {
  theme: "Theme",
  typography: "Typography",
  editor: "Editor",
  privacy: "Privacy",
  updates: "Updates",
  diagnostics: "Diagnostics",
  about: "About",
};

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const [section, setSection] = useState<SectionId>("theme");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          onClose();
          return;
        }
        if (e.key !== "Tab") return;

        const focusables = dialogRef.current
          ? Array.from(
              dialogRef.current.querySelectorAll<HTMLElement>(
                'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
              ),
            ).filter(
              (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
            )
          : [];
        if (!focusables.length) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="flex h-[80vh] max-h-[640px] w-[760px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-line bg-panel-2 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left nav */}
        <nav className="flex w-48 shrink-0 flex-col gap-1 border-r border-line bg-panel p-3">
          <div
            id="settings-title"
            className="mb-2 px-2 font-serif text-lg font-semibold text-paper"
          >
            Settings
          </div>
          <NavItem active={section === "theme"} onClick={() => setSection("theme")}>
            Theme
          </NavItem>
          <NavItem active={section === "typography"} onClick={() => setSection("typography")}>
            Typography
          </NavItem>
          <NavItem active={section === "editor"} onClick={() => setSection("editor")}>
            Editor
          </NavItem>
          <NavItem active={section === "privacy"} onClick={() => setSection("privacy")}>
            Privacy
          </NavItem>
          <NavItem active={section === "updates"} onClick={() => setSection("updates")}>
            Updates
          </NavItem>
          <NavItem active={section === "diagnostics"} onClick={() => setSection("diagnostics")}>
            Diagnostics
          </NavItem>
          <NavItem active={section === "about"} onClick={() => setSection("about")}>
            About
          </NavItem>
        </nav>

        {/* Section body */}
        <div className="min-w-0 flex-1 overflow-auto p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold text-paper">
              {SECTION_TITLES[section]}
            </h2>
            <button type="button"
              onClick={onClose}
              aria-label="Close settings"
              title="Close settings"
              className="vr-press vr-focus inline-flex h-8 w-8 items-center justify-center rounded font-mono text-sm text-muted hover:bg-panel-2 hover:text-paper"
            >
              &#x2715;
            </button>
          </div>
          {section === "theme" && <ThemeSection />}
          {section === "typography" && <TypographySection />}
          {section === "editor" && <EditorSection />}
          {section === "privacy" && <PrivacySection />}
          {section === "updates" && <UpdatesSection />}
          {section === "diagnostics" && <DiagnosticsSection />}
          {section === "about" && <AboutSection />}
        </div>
      </div>
    </div>
  );
}

function NavItem({
  active,
  onClick,
  children,
}: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`vr-press vr-focus rounded-md border px-2 py-1.5 text-left font-sans text-sm transition-colors ${
        active
          ? "border-line bg-panel-2 text-copper-hi"
          : "border-transparent text-paper/80 hover:border-line hover:bg-panel-2 hover:text-paper"
      }`}
    >
      {children}
    </button>
  );
}
