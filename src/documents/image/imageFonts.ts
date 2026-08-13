import { BUNDLED_FONTS } from "../../settings/fonts";

export const DEFAULT_IMAGE_FONT_ID = "inter";

export const VIEWRIGHT_IMAGE_FONTS = BUNDLED_FONTS;

export function isViewRightImageFontId(fontFamily: string | null | undefined): boolean {
  return VIEWRIGHT_IMAGE_FONTS.some((font) => font.id === fontFamily);
}

export function cssFontFamilyForImageText(fontFamily: string | null | undefined): string {
  const bundled = VIEWRIGHT_IMAGE_FONTS.find(
    (font) => font.id === (fontFamily || DEFAULT_IMAGE_FONT_ID),
  );
  if (bundled) return bundled.stack;
  const system = sanitizeFontFamily(fontFamily || "");
  return system
    ? `${JSON.stringify(system)}, system-ui, sans-serif`
    : "'Inter', system-ui, sans-serif";
}

export function fontCssForImageText(
  fontFamily: string | null | undefined,
  size: number,
  bold: boolean,
): string {
  const px = Math.max(8, Math.round(size || 8));
  return `${bold ? "700 " : ""}${px}px ${cssFontFamilyForImageText(fontFamily)}`;
}

function sanitizeFontFamily(fontFamily: string): string {
  return fontFamily
    .replace(/[\r\n]/g, " ")
    .replace(/["\\]/g, "")
    .trim();
}
