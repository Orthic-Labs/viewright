export const draftKey = (path: string) => `vr.draft.${path}`;

export function readDraft(path: string): string | null {
  return localStorage.getItem(draftKey(path));
}

export function writeDraft(path: string, text: string): void {
  localStorage.setItem(draftKey(path), text);
}

export function clearDraft(path: string): void {
  localStorage.removeItem(draftKey(path));
}

// File-backed text draft: persists edit buffer + the disk content it was based on across sessions.
// Stored under a separate key prefix so the untitled-buffer startup restore doesn't touch them.
// On reopen: if `base` still matches disk content, the draft is applied; if the file changed on
// disk between sessions, the draft is discarded silently rather than clobbering new disk content.
export interface FileDraft { base: string; text: string }
const fileDraftKey = (path: string) => `vr.filedraft.${path}`;
export function readFileDraft(path: string): FileDraft | null {
  try {
    const raw = localStorage.getItem(fileDraftKey(path));
    if (!raw) return null;
    const d = JSON.parse(raw) as { base?: unknown; text?: unknown };
    if (typeof d.base === "string" && typeof d.text === "string") {
      return { base: d.base, text: d.text };
    }
    return null;
  } catch { return null; }
}
export function writeFileDraft(path: string, draft: FileDraft): void {
  try {
    localStorage.setItem(fileDraftKey(path), JSON.stringify(draft));
  } catch { /* storage full — skip */ }
}
export function clearFileDraft(path: string): void {
  localStorage.removeItem(fileDraftKey(path));
}
