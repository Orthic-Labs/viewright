import type { DocFormat } from "@rightkit/document-core/documents/types";

/** The name of each document kind, as the title bar, the Info inspector and the tab preview show it. */
export const KIND_LABEL: Record<DocFormat, string> = {
  md: "Markdown",
  mdx: "MDX",
  txt: "Text",
  pdf: "PDF Document",
  docx: "Word Document",
  html: "HTML",
  image: "Image",
  web: "Web Preview",
  unknown: "Document",
};
