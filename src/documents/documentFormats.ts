import documentFormatsTsv from "../../shared/document_formats.tsv?raw";
import type { DocFormat } from "./types";

export interface DocumentFormatEntry {
  extension: string;
  format: Exclude<DocFormat, "web" | "unknown">;
  mime?: string;
}

export const documentFormatEntries: readonly DocumentFormatEntry[] = documentFormatsTsv
  .trim()
  .split("\n")
  .filter((line) => !line.startsWith("#"))
  .map((line) => {
    const [extension, format, mime] = line.split("\t");
    return { extension, format: format as DocumentFormatEntry["format"], mime };
  });

const formatByExtension = new Map(documentFormatEntries.map((entry) => [entry.extension, entry]));

export function formatEntryForExtension(extension: string): DocumentFormatEntry | undefined {
  return formatByExtension.get(extension.toLowerCase());
}
