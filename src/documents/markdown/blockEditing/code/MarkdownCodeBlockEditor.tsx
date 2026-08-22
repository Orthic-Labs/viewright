/**
 * @deprecated Use `MarkdownRawFenceEditor` — ordinary code now projects to the
 * native `code_fence` PM node; only unsupported fences use the protected
 * `code-raw-fallback` route (contract 14 CE-3 / §5.6). This file is a
 * re-export for backward compat and will be removed.
 *
 * Ordinary code → native code_fence, only unsupported → raw fallback.
 */
export {
  MarkdownRawFenceEditor,
  MarkdownRawFenceEditor as MarkdownCodeBlockEditor,
} from "./MarkdownRawFenceEditor";
export type {
  MarkdownRawFenceEditorProps,
  MarkdownRawFenceEditorProps as MarkdownCodeBlockEditorProps,
} from "./MarkdownRawFenceEditor";
