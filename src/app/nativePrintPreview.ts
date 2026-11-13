import { invoke } from "@tauri-apps/api/core";

export interface NativePrintPreviewPayload {
  html: string;
  shadowHtml: string | null;
}

export function openPrintPreviewWindow(payload: NativePrintPreviewPayload): Promise<boolean> {
  return invoke<boolean>("open_print_preview_window", { payload });
}

export async function takePrintPreviewPayload(): Promise<NativePrintPreviewPayload> {
  const payload = await invoke<NativePrintPreviewPayload | null>("rk_shell_take_payload");
  if (payload === null) throw new Error("Print preview payload is unavailable");
  return payload;
}
