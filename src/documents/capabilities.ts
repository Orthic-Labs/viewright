import type { DocFormat } from "./types";

// Single source of truth for what the shell may do with a given format. Replaces ad-hoc
// `format === "docx"` / EDITABLE-set checks scattered across App and the action bar, so adding a
// format means updating this map — not hunting branches.
export interface DocumentCapabilities {
  /** Edited via ViewRight's own text/source surface (txt/md/mdx/html). DOCX edits in its editor. */
  canEdit: boolean;
  /** Offers Save As (text formats only — DOCX saves in place through its editor bridge). */
  canSaveAs: boolean;
  /** Printable via the shell's print path. DOCX prints through its own editor bridge instead. */
  canPrintInApp: boolean;
  /** Has a shell-level preview/source view toggle. */
  canSwitchView: boolean;
  /** Find supports replace (text formats). */
  canReplace: boolean;
}

const EDITABLE = new Set<DocFormat>(["txt", "md", "mdx", "html", "image"]);
// md/mdx (preview/source), html (interactive/safe + source drawer). Images edit inside the viewer shell.
const VIEW_SWITCH = new Set<DocFormat>(["md", "mdx", "html"]);
const TEXT_REPLACE = new Set<DocFormat>(["txt", "md", "mdx", "html"]);

export function capabilitiesFor(format: DocFormat): DocumentCapabilities {
  return {
    canEdit: EDITABLE.has(format),
    canSaveAs: EDITABLE.has(format),
    canPrintInApp: format !== "docx" && format !== "web",
    canSwitchView: VIEW_SWITCH.has(format),
    canReplace: TEXT_REPLACE.has(format),
  };
}
