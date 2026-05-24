import { useEffect, useMemo, useRef } from "react";
import FilerobotImageEditor, { TABS, TOOLS, type getCurrentImgDataFunction } from "react-filerobot-image-editor";
import { fontStackFor } from "../../settings/fonts";
import { shade } from "../../settings/themes";
import { resolveTheme, useSettings } from "../../settings/settings";
import type { LoadedDocument } from "../types";
import { editableImageOutputForPath, exportFilerobotImage, type ImageSaveFunction } from "./imageSave";

interface Props {
  doc: LoadedDocument;
  onChange: () => void;
  registerSave: (fn: ImageSaveFunction | null) => void;
}

function editorTheme(settings: ReturnType<typeof useSettings>["settings"]) {
  const preset = resolveTheme(settings);
  const t = preset.tokens;
  const primary = settings.customPrimary ?? t.primary;
  const primaryHi = settings.customPrimary ? shade(settings.customPrimary, preset.mode === "dark" ? 0.1 : -0.1) : t.primaryHi;
  const panelHover = shade(t.panel2, preset.mode === "dark" ? 0.06 : -0.04);
  return {
    palette: {
      "bg-secondary": t.ink,
      "bg-primary": t.panel,
      "bg-primary-active": panelHover,
      "accent-primary": primary,
      "accent-primary-active": primaryHi,
      "icons-primary": t.paper,
      "icons-secondary": t.muted,
      "borders-secondary": t.line,
      "borders-primary": t.line,
      "borders-strong": primary,
      "light-shadow": "rgba(0,0,0,0.28)",
      warning: primaryHi,
    },
    typography: {
      fontFamily: fontStackFor(settings.fontFamily),
    },
  };
}

export function ImagePane({ doc, onChange, registerSave }: Props) {
  const { settings } = useSettings();
  const getCurrentImgDataFnRef = useRef<getCurrentImgDataFunction>();
  const theme = useMemo(() => editorTheme(settings), [settings]);
  const source = doc.content || doc.assetUrl || "";
  const output = editableImageOutputForPath(doc.path) ?? "png";

  useEffect(() => {
    registerSave(async (outputExt = output) => {
      const getImageData = getCurrentImgDataFnRef.current;
      if (!getImageData) return null;
      return exportFilerobotImage(getImageData, doc.path, outputExt);
    });
    return () => registerSave(null);
  }, [doc.path, output, registerSave]);

  if (!source) {
    return <div className="flex h-full items-center justify-center font-mono text-sm text-muted-2">No image data.</div>;
  }

  return (
    <div className="h-full min-h-[560px] bg-ink">
      <FilerobotImageEditor
        source={source}
        theme={theme}
        tabsIds={[TABS.ADJUST, TABS.FINETUNE, TABS.FILTERS, TABS.ANNOTATE, TABS.RESIZE]}
        defaultTabId={TABS.ADJUST}
        defaultToolId={TOOLS.CROP}
        Rotate={{ angle: 90, componentType: "buttons" }}
        Crop={{
          ratio: "original",
          presetsItems: [
            { titleKey: "1:1", ratio: 1 },
            { titleKey: "4:3", ratio: 4 / 3 },
            { titleKey: "16:9", ratio: 16 / 9 },
            { titleKey: "3:4", ratio: 3 / 4 },
            { titleKey: "9:16", ratio: 9 / 16 },
          ],
        }}
        Text={{ fonts: [fontStackFor(settings.fontFamily), "Arial", "Tahoma", "Sans-serif"] }}
        Image={{ disableUpload: true }}
        Watermark={{ hideTextWatermark: true, gallery: [] }}
        previewPixelRatio={Math.min(window.devicePixelRatio || 1, 2)}
        savingPixelRatio={2}
        defaultSavedImageType={output}
        defaultSavedImageQuality={0.92}
        forceToPngInEllipticalCrop
        useBackendTranslations={false}
        avoidChangesNotSavedAlertOnLeave
        observePluginContainerSize
        removeSaveButton
        closeAfterSave={false}
        onModify={onChange}
        getCurrentImgDataFnRef={getCurrentImgDataFnRef}
      />
    </div>
  );
}
