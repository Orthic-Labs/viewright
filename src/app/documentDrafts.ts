export const draftKey = (path: string) => `vr.draft.${path}`;
export const legacyDraftKey = (path: string) => `rr.draft.${path}`;

export function readDraft(path: string): string | null {
  return localStorage.getItem(draftKey(path)) ?? localStorage.getItem(legacyDraftKey(path));
}

export function writeDraft(path: string, text: string): void {
  localStorage.setItem(draftKey(path), text);
  localStorage.removeItem(legacyDraftKey(path));
}

export function clearDraft(path: string): void {
  localStorage.removeItem(draftKey(path));
  localStorage.removeItem(legacyDraftKey(path));
}

// File-backed text draft: persists edit buffer + the disk content it was based on across sessions.
// Stored under a separate key prefix so the untitled-buffer startup restore doesn't touch them.
// On reopen: if `base` still matches disk content, the draft is applied; if the file changed on
// disk between sessions, the draft is discarded silently rather than clobbering new disk content.
export interface FileDraft { base: string; text: string }
const fileDraftKey = (path: string) => `vr.filedraft.${path}`;
const legacyFileDraftKey = (path: string) => `rr.filedraft.${path}`;
export function readFileDraft(path: string): FileDraft | null {
  try {
    const raw = localStorage.getItem(fileDraftKey(path)) ?? localStorage.getItem(legacyFileDraftKey(path));
    if (!raw) return null;
    const d = JSON.parse(raw) as { base?: unknown; text?: unknown };
    if (typeof d.base === "string" && typeof d.text === "string") {
      localStorage.setItem(fileDraftKey(path), raw);
      localStorage.removeItem(legacyFileDraftKey(path));
      return { base: d.base, text: d.text };
    }
    return null;
  } catch { return null; }
}
export function writeFileDraft(path: string, draft: FileDraft): void {
  try {
    localStorage.setItem(fileDraftKey(path), JSON.stringify(draft));
    localStorage.removeItem(legacyFileDraftKey(path));
  } catch { /* storage full — skip */ }
}
export function clearFileDraft(path: string): void {
  localStorage.removeItem(fileDraftKey(path));
  localStorage.removeItem(legacyFileDraftKey(path));
}
