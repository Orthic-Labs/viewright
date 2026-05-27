import { marked } from "marked";
import DOMPurify from "dompurify";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";

marked.setOptions({ gfm: true, breaks: false });

export const turndown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
  bulletListMarker: "-",
  emDelimiter: "*",
});
turndown.use(gfm);

const SANITIZE_CONFIG = { FORBID_TAGS: ["style"], FORBID_ATTR: ["style"] };

export function sanitizeHtml(raw: string): string {
  return DOMPurify.sanitize(raw, SANITIZE_CONFIG);
}

export function mdToSafeHtml(md: string): string {
  return sanitizeHtml((marked.parse(md || "") as string) || "<p><br></p>");
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeAttr(s: string) {
  return escapeHtml(s).replace(/"/g, "&quot;");
}

