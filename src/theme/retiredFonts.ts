// Fonts ViewRight no longer ships. A saved id or typed family name moves to the replacement.
const REPLACEMENTS = new Map([
  ["sentient", "newsreader"],
  ["switzer", "inter"],
]);

/** The replacement for a retired font, or null when the family is not retired. */
export function replacementFontId(family: string): string | null {
  return REPLACEMENTS.get(family.trim().toLowerCase()) ?? null;
}

/**
 * The font to save in place of `current`, or null to leave settings alone. `load` reads the stored
 * document: `current` can still be the shared package's default before that read has landed, and a
 * stored choice must not be written over.
 */
export async function fontToSave(
  current: string,
  load: (() => Promise<{ values: Record<string, unknown> }>) | undefined,
): Promise<string | null> {
  if (!replacementFontId(current)) return null;
  const stored = load ? (await load()).values.fontFamily : undefined;
  return replacementFontId(typeof stored === "string" ? stored : current);
}
