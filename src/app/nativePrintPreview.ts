import { invoke } from "@tauri-apps/api/core";

export interface NativePrintPreviewPayload {
  html: string;
  shadowHtml: string | null;
  bounds: NativePrintPreviewBounds | null;
}

export interface NativePrintPreviewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function openPrintPreviewWindow(payload: NativePrintPreviewPayload): Promise<boolean> {
  return invoke<boolean>("open_print_preview_window", { payload });
}

export function takePrintPreviewPayload(): Promise<NativePrintPreviewPayload> {
  return invoke<NativePrintPreviewPayload>("take_print_preview_payload");
}
