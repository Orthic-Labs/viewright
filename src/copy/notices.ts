import type { WorkspaceNotices } from "@rightkit/document-workspace";

const counted = (matches: number, files: number) =>
  `${matches} ${matches === 1 ? "match" : "matches"} in ${files} ${files === 1 ? "file" : "files"}`;

const plural = (count: number) => (count === 1 ? "" : "s");

/** ViewRight's words for everything the document workspace says by itself. */
export const workspaceNotices: WorkspaceNotices = {
  updateReady: (appName, version, patch) =>
    `${appName} ${version} ${patch ? "patch" : "update"} is ready. Open Settings > Updates to install.`,
  documentContentsCopied: "Document contents copied",
  copiedToClipboard: "Copied to clipboard",
  clipboardCopyFailed: "Couldn't copy to clipboard",
  renderedMarkdownCopied: "Rendered Markdown copied",
  markdownCopied: "Markdown copied",
  copyAsMarkdownFailed: (error) => `Couldn't copy as Markdown: ${error}`,
  markdownRendererLoading: "Markdown renderer is still loading",
  exported: (fileName) => `Exported ${fileName}`,
  exportedWithWarnings: (fileName, warnings) =>
    `Exported ${fileName} with ${warnings} warning${plural(warnings)}`,
  exportFailed: (error) => `Export failed: ${error}`,
  pastedFromClipboard: "Pasted from clipboard",
  clipboardEmpty: "Nothing on the clipboard to open",
  duplicatedAsDraft: "Duplicated as a draft",

  crashTitle: (name) => `Something went wrong in ${name}`,
  crashText: "This view couldn't be displayed, and your unsaved changes and file are untouched.",
  crashReload: "Reload",
  crashReloadLabel: (name) => `Reload ${name}`,
  crashCloseTab: "Close tab",

  databaseQuarantined: (appName, keptAt) =>
    `${appName} couldn't read its local database, so recent files, pins and tabs start empty. The original was kept at ${keptAt}.`,
  databaseUnavailable: (appName) =>
    `${appName} couldn't open its local database; recent files, tabs and settings won't be saved this session.`,
  recoveryCopyFailed: (fileName) =>
    `Couldn't keep a recovery copy of ${fileName}. Save it to keep your changes.`,
  setupBlockEditNotPreserved: "Setup could not preserve an open block edit.",
  setupPreserveFailed: (error) => `Setup could not preserve unsaved changes: ${error}`,
  setupRestoreFailed: (error) => `Setup recovery could not be restored: ${error}`,
  setupUnsavedPdf: (fileName) => `Save or close ${fileName} before installing the update.`,
  setupNotPreserved: (fileName) => `Could not preserve ${fileName}.`,
  setupRecoveryDataMissing: (fileName) => `Recovery data is missing for ${fileName}.`,
  sessionFilesMissing: (count) => `${count} session file(s) not found`,

  closeAllCancelled: (fileName) => `Close All cancelled — could not save ${fileName}`,
  quitCancelled: (fileName) => `Quit cancelled — could not save ${fileName}`,

  unsupportedFileType: (appName, extension) =>
    `${appName} can't open ${extension} files yet. Supported: Markdown, TXT, HTML, DOCX, PDF, and images (PNG, JPG, WEBP, GIF, BMP, SVG, ICO, AVIF).`,
  openUrlRejected: "Open URL accepts http(s) URLs, localhost previews, and bare domains.",
  cannotFrameOwnOrigin: (appName) =>
    `${appName} cannot frame its own app origin. Use the localhost port for the app you want to preview.`,

  saved: (fileName) => `Saved ${fileName}`,
  savedNewerEditsRemain: (fileName) => `Saved ${fileName}; newer edits remain`,
  saveFailed: (reason) => `Couldn’t save. ${reason}`,
  saveTargetHasEdits: (fileName) =>
    `${fileName} is open in another tab with unsaved edits. Save or close that tab first, or choose another name.`,
  imageCopyExtensions: "Save image copies as .png, .jpg, .jpeg, or .webp.",
  pdfSerializeFailed: "PDF edits could not be serialized.",
  undecodableSaveRefused:
    "This file couldn’t be decoded cleanly, so saving over it would overwrite its original bytes. Use Save As to write a copy.",
  noChangesToSave: "No changes to save",
  pdfChangedOnDisk:
    "This PDF changed on disk, so your edits can't be saved to it. They stay open here until you reload.",
  fileIdentityRefreshFailed: "Couldn't refresh file identity before overwrite.",
  untitledFileName: (extension) => `untitled.${extension}`,

  reopenFailed: "Couldn't reopen — the file may have been removed",
  blockSourceChanged: "Source changed on disk while this block was open.",
  reloadFailed: "Couldn't reload the changed file on disk",

  webPrintUnsupported: "Printing web tabs isn't supported yet",
  printDialogFailed: "Couldn't open print dialog",
  printedWithWarnings: (warnings) => `Printed with ${warnings} warning${plural(warnings)}`,
  savedAsPdf: "Saved as PDF",
  saveAsPdfFailed: (error) => `Couldn't save as PDF. ${error}`,
  pdfFallbackName: "Document",

  distractionFreeHint: (escapeKey, shortcut) =>
    `Distraction-free — press ${escapeKey} or ${shortcut} to exit`,
  editCannotFinish: "This edit can’t be finished yet",
  legalReceiptMismatch: "The legal receipt does not match the agreement shown.",

  folderSearchUnavailable: "Folder search runs in the desktop app. Open the app to search this folder.",
  folderSearchRunning: (matches, files) => `${counted(matches, files)} so far`,
  folderSearchStopped: (matches, files) => `Stopped. ${counted(matches, files)}.`,
  folderSearchLimitReached: (matches, files) =>
    `Showing the first ${counted(matches, files)}. The search hit a limit.`,
  folderSearchDone: (matches, files) => `${counted(matches, files)}.`,
  searchSkippedTooLarge: (count) => `${count} too large`,
  searchSkippedBinary: (count) => `${count} binary`,
  searchUnreadable: (count) => `${count} could not be read`,
  searchNotSearched: (parts) => `Not searched: ${parts.join(", ")}.`,
};
