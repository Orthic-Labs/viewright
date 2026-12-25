import { useEffect } from "react";
import { useSettings } from "@rightkit/document-core/settings/settings";
import { nativeSettingsBackend } from "@rightkit/document-core/state/tauriBridge";
import { fontToSave } from "./retiredFonts";

/**
 * Saves the replacement whenever the font in use is a retired one: an older saved choice, or the
 * shared package's default (still "sentient") on a new install and after "reset".
 */
export function useRetiredFontMigration(): void {
  const { settings, update } = useSettings();
  const family = settings.fontFamily;
  useEffect(() => {
    let live = true;
    const backend = nativeSettingsBackend();
    fontToSave(family, backend ? () => backend.load() : undefined).then(
      (next) => {
        if (live && next) update({ fontFamily: next });
      },
      // A failed read leaves the saved choice alone; the settings provider reports the failure.
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [family, update]);
}
