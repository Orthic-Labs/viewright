export type DocFormat = "md" | "mdx" | "txt" | "pdf" | "html" | "docx" | "image" | "web" | "unknown";

export const TEXT_EXTENSIONS = [
  "txt",
  "text",
  "log",
  "csv",
  "tsv",
  "json",
  "jsonc",
  "xml",
  "yml",
  "yaml",
  "toml",
  "ini",
  "cfg",
  "conf",
  "config",
  "env",
  "gitignore",
  "gitattributes",
  "editorconfig",
  "npmrc",
  "css",
  "scss",
  "sass",
  "less",
  "js",
  "jsx",
  "ts",
  "tsx",
  "mjs",
  "cjs",
  "vue",
  "svelte",
  "astro",
  "py",
  "rb",
  "php",
  "java",
  "kt",
  "kts",
  "cs",
  "c",
  "h",
  "cpp",
  "cc",
  "cxx",
  "hpp",
  "rs",
  "go",
  "swift",
  "sh",
  "bash",
  "zsh",
  "fish",
  "ps1",
  "psm1",
  "bat",
  "cmd",
  "sql",
  "lua",
  "pl",
  "r",
  "dockerfile",
  "makefile",
] as const;

const TEXT_EXTENSION_SET = new Set<string>(TEXT_EXTENSIONS);

// Shared across formats. md/mdx use preview+source; html uses `interactive` (scripts + in-page nav,
// default) + `preview` (Safe) — its source is an in-place drawer, not a mode. Legacy persisted values
// (`split`, `edit` from removed modes) are coerced by normalizeViewMode() on read, so they never reach
// this type. md/html also override the restored mode on open; other formats ignore view entirely.
export type ViewMode = "preview" | "source" | "interactive";

/** Coerce a persisted/raw view string to a valid ViewMode (legacy `split`→source, `edit`→preview),
 *  returning undefined for anything unrecognized so the open path falls back to the format default. */
export function normalizeViewMode(raw: string | null | undefined): ViewMode | undefined {
  switch (raw) {
    case "preview":
    case "source":
    case "interactive":
      return raw;
    case "split":
      return "source";
    case "edit":
      return "preview";
    default:
      return undefined;
  }
}

// Virtual browser tab for explicit Open-URL previews. Local .html is owned by the normal html document
// tab (HtmlDocument), which renders the interactive preview as a view mode.
export type WebDocument = { kind: "url"; url: string };

/** Per-format restored view state. scroll = text/markdown/html outer-container scrollTop;
 *  page/scale/fit/rotation = PDF position + zoom + rotation. Persisted as JSON in the DB per recent file. */
export interface ViewMeta {
  scroll?: number;
  page?: number;
  scale?: number;
  fit?: "width" | "page" | null;
  /** PDF page rotation in degrees, normalized to 0 | 90 | 180 | 270. */
  rotation?: number;
}

export interface LoadedDocument {
  /** Stable identity for the tab slot. The backing `path` can change after Save As or image paging,
   *  but the pane should stay mounted unless the user really opened a different tab. */
  tabKey?: string;
  path: string;
  displayName: string;
  format: DocFormat;
  /** UTF-8 text for md/mdx/txt. Images may keep a data URL fallback for canvas export. Empty for pdf/docx. */
  content: string;
  /** Revocable custom-protocol URL for binary viewers. PDF uses range requests instead of
   *  receiving base64 over IPC; DOCX fetches the buffer from the same tokenized URL. */
  assetUrl?: string;
  lastView?: ViewMode;
  /** Restored per-format view state (scroll / pdf page+zoom+fit). */
  viewMeta?: ViewMeta;
  /** True only when even the detected encoding couldn't decode the bytes cleanly (garbled input). */
  lossy?: boolean;
  /** Encoding the content was decoded from (e.g. "UTF-8", "windows-1252"). Preserved on save. */
  encoding?: string;
  /** Cheap on-disk identity (modified-time + size) captured at read/save time. Compared on tab
   *  activation to detect a background-tab file that changed on disk while it wasn't being watched
   *  (the watcher is active-file-only). Undefined for untitled/web/binary-without-metadata. */
  fingerprint?: FileFingerprint;
  /** Virtual browser-like previews. These are session-only tabs, not brokered file documents. */
  web?: WebDocument;
}

/** Modified-time (ms since epoch) + byte size — a cheap "did this file change on disk?" check that
 *  doesn't read or hash the whole file. Either field being unavailable (0) means "can't tell". */
export interface FileFingerprint {
  mtimeMs: number;
  size: number;
}

export function formatFromPath(path: string): DocFormat {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "md":
    case "markdown":
      return "md";
    case "mdx":
      return "mdx";
    case "txt":
    case "text":
      return "txt";
    case "pdf":
      return "pdf";
    case "html":
    case "htm":
      return "html";
    case "docx":
      return "docx";
    case "png":
    case "jpg":
    case "jpeg":
    case "webp":
    case "gif":
    case "bmp":
    case "svg":
    case "ico":
    case "avif":
      return "image";
    default:
      if (TEXT_EXTENSION_SET.has(ext)) return "txt";
      return "unknown";
  }
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** New, never-saved documents use an `untitled:N` pseudo-path. */
export function isUntitled(path: string): boolean {
  return path.startsWith("untitled:");
}

export function docTitle(path: string): string {
  return isUntitled(path) ? `Untitled ${path.split(":")[1]}` : baseName(path);
}

/** Display name with the recognized document extension stripped (the icon shows the type). */
export function displayTitle(path: string): string {
  return baseName(path).replace(
    /\.(md|mdx|markdown|txt|text|log|csv|tsv|jsonc?|xml|ya?ml|toml|ini|cfg|conf|config|env|gitignore|gitattributes|editorconfig|npmrc|css|scss|sass|less|jsx?|tsx?|mjs|cjs|vue|svelte|astro|py|rb|php|java|kts?|cs|c|h|cpp|cc|cxx|hpp|rs|go|swift|sh|bash|zsh|fish|ps1|psm1|bat|cmd|sql|lua|pl|r|dockerfile|makefile|pdf|html?|docx|png|jpe?g|webp|gif|bmp|svg|ico|avif)$/i,
    "",
  );
}

/** Notepad-style: name an unsaved doc by its first 1-2 words. */
export function untitledTitle(text: string): string {
  const t = text.trim();
  if (!t) return "Untitled";
  const words = t.split(/\s+/).slice(0, 2).join(" ");
  return (words.length > 28 ? words.slice(0, 28) + "…" : words) || "Untitled";
}

// Windows reserved device names — illegal as a base file name (with or without an extension).
const WINDOWS_RESERVED_NAMES = new Set([
  "CON", "PRN", "AUX", "NUL",
  "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
  "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
]);

/**
 * Turn an arbitrary title (e.g. an untitled doc's first-line name) into a filesystem-safe filename STEM
 * (no extension), or `null` if nothing usable remains. Used to seed the Save-As dialog; the caller falls
 * back to "untitled" on null. Strips path separators + Windows-illegal characters + control chars,
 * collapses whitespace, trims leading/trailing dots/spaces (which Windows mangles), caps length at 50,
 * and rejects reserved device names (CON, NUL, COM1…). Conservative cross-platform: applies the Windows
 * rules everywhere so the same buffer suggests the same name on every OS.
 */
export function safeFileStem(title: string): string | null {
  let s = "";
  for (const ch of title) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20) continue; // control characters
    if ("\\/:*?\"<>|".includes(ch)) continue; // path separators + Windows-illegal characters
    s += ch;
  }
  s = s.replace(/\s+/g, " ").replace(/^[.\s]+|[.\s]+$/g, "");
  if (s.length > 50) s = s.slice(0, 50).replace(/[.\s]+$/g, "");
  if (!s) return null;
  if (WINDOWS_RESERVED_NAMES.has(s.toUpperCase())) return null;
  return s;
}

const BINARY_EXTS = new Set([
  "doc", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "rtf", "pages",
  "zip", "rar", "7z", "tar", "gz", "exe", "dll", "bin",
  "tif", "tiff",
  "mp3", "wav", "flac", "mp4", "mov", "avi", "mkv", "webm",
]);

/** True for known binary formats ViewRight can't open as text/pdf/html yet. */
export function isUnsupportedBinary(path: string): boolean {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return BINARY_EXTS.has(ext);
}

/** Find options shared across formats. Regex is intentionally not exposed (yet). */
export interface SearchOptions {
  matchCase: boolean;
  wholeWord: boolean;
}

/** Result of any find/navigate/replace call. The PROVIDER owns the active-match index — the
 *  FindBar must read it from here, never track its own (which drifts). `activeIndex` is 0-based,
 *  or -1 when there are no matches. */
export interface SearchResult {
  count: number;
  activeIndex: number;
}

/**
 * One Find/Replace contract for every format. The provider owns match state; find/next/prev/
 * replace/replaceAll all return the updated SearchResult (sync or async — the FindBar awaits).
 * Capability flags let the FindBar enable only the toggles a given format actually supports.
 */
export interface SearchProvider {
  kind: "pdf" | "source" | "markdown-preview" | "html-preview" | "docx";
  canReplace: boolean;
  supportsMatchCase: boolean;
  supportsWholeWord: boolean;
  find(query: string, options: SearchOptions): SearchResult | Promise<SearchResult>;
  next(): SearchResult | Promise<SearchResult>;
  prev(): SearchResult | Promise<SearchResult>;
  replace?(replacement: string): SearchResult | Promise<SearchResult>;
  replaceAll?(replacement: string): SearchResult | Promise<SearchResult>;
  seek?(matchIndex: number): void;
  close(): void;
}
