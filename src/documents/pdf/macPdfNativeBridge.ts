import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Rectangle for the native PDFKit view, in window CSS pixels. */
export interface NativePdfFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NativePdfOutlineNode {
  title: string;
  page: number | null;
  children: NativePdfOutlineNode[];
}

export type NativePdfEditingAction =
  | { kind: "annotation"; mode: "freeText" | "ink" | "highlight" | "stamp" }
  | { kind: "text" }
  | { kind: "stamp"; file: File }
  | { kind: "ocr" }
  | { kind: "ocr-document" };

export interface NativePdfState {
  owner: string;
  page: number;
  numPages: number;
  scale: number;
  fit: "width" | "page" | null;
  rotation: number;
  locked: boolean;
  hasOutline: boolean;
  outline: NativePdfOutlineNode[];
}

export interface NativePdfOpenArgs {
  owner: string;
  path: string;
  frame: NativePdfFrame;
  initialView: {
    page?: number;
    scale?: number;
    fit?: "width" | "page" | null;
    rotation?: number;
  };
  password?: string;
}

export interface NativePdfUpdateArgs {
  owner: string;
  frame?: NativePdfFrame;
  page?: number;
  scale?: number;
  /** An empty string clears a fit mode. */
  fit?: "width" | "page" | "";
  rotation?: number;
  /** Empty string means no side panel. */
  panel?: "" | "thumbs" | "outline";
  visible?: boolean;
}

export interface NativePdfFindArgs {
  owner: string;
  query?: string;
  matchCase?: boolean;
  wholeWord?: boolean;
  direction?: 1 | -1;
  index?: number;
  clear?: boolean;
}

export interface NativePdfSearchResult {
  count: number;
  activeIndex: number;
}

export interface NativePdfKeyEvent {
  /** Native key events may omit owner because window has one native PDF host. */
  owner?: string;
  key: string;
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

type QueueTask<T> = () => Promise<T>;

// Native PDFKit views are window-owned. Serializing every lifecycle command prevents a queued
// StrictMode cleanup (or a document switch) from racing a newer open and reusing an old native view.
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: QueueTask<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function nativePdfOpen(args: NativePdfOpenArgs): Promise<NativePdfState> {
  return enqueue(() => invoke<NativePdfState>("native_pdf_open", { ...args }));
}

export function nativePdfUpdate(args: NativePdfUpdateArgs): Promise<NativePdfState> {
  return enqueue(() => invoke<NativePdfState>("native_pdf_update", { ...args }));
}

export function nativePdfState(owner: string): Promise<NativePdfState> {
  return enqueue(() => invoke<NativePdfState>("native_pdf_state", { owner }));
}

export function nativePdfClose(owner: string): Promise<void> {
  return enqueue(() => invoke<void>("native_pdf_close", { owner }));
}

export function nativePdfFind(args: NativePdfFindArgs): Promise<NativePdfSearchResult> {
  return enqueue(() =>
    invoke<{ count: number; activeIndex: number | null }>("native_pdf_find", { ...args }).then(
      (result) => ({ count: result.count, activeIndex: result.activeIndex ?? -1 }),
    ),
  );
}

export function nativePdfPrint(owner: string): Promise<boolean> {
  return enqueue(() => invoke<boolean>("native_pdf_print", { owner }));
}

export async function listenNativePdfState(
  onState: (state: NativePdfState) => void,
): Promise<() => void> {
  return listen<NativePdfState>("viewright:native-pdf-state", (event) => onState(event.payload));
}

export async function listenNativePdfKey(
  onKey: (event: NativePdfKeyEvent) => void,
): Promise<() => void> {
  return listen<NativePdfKeyEvent>("viewright:native-pdf-key", (event) => onKey(event.payload));
}

/** Test-only queue reset; it does not send a native command. */
export function resetNativePdfBridgeForTests(): void {
  queue = Promise.resolve();
}
