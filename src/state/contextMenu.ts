import { blockNativeContextMenu } from "@rightkit/platform-ui/headless";

/**
 * Cancel the webview's native context menu for ViewRight's own document. HTML preview iframe
 * events live in their own documents & never reach it, so this removes native Inspect Element from
 * app chrome plus Markdown/DOCX/PDF/etc while preserving iframe-native HTML inspection.
 */
export function installNativeContextMenuBlocker(): () => void {
  return blockNativeContextMenu();
}
