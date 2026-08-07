/**
 * Code-block editor shell.
 *
 * Composes {@link parseMarkdownCodeBlock} and
 * {@link stringifyMarkdownCodeBlock} to render an editable fenced
 * block with language + metadata + content fields. Commits through
 * `core.applyCommand`.
 */

import { useMemo, useState, type ReactNode } from "react";
import {
  parseMarkdownCodeBlock,
  stringifyMarkdownCodeBlock,
  setCodeBlockLanguage,
  setCodeBlockContent,
  type MarkdownCodeBlockModel,
} from "../../editors/codeBlockModel";
import type { MarkdownDocumentCore } from "../../core/MarkdownDocumentCore";
import type { MarkdownTextEdit } from "../../core/types";

export interface MarkdownCodeBlockEditorProps {
  readonly core: MarkdownDocumentCore;
  readonly range: { from: number; to: number };
}

const SUGGESTED_LANGUAGES: readonly string[] = [
  "ts",
  "tsx",
  "js",
  "jsx",
  "json",
  "yaml",
  "rust",
  "python",
  "go",
  "sh",
  "bash",
  "css",
  "html",
  "sql",
];

/**
 * Render the code-block editor. Re-parses on every commit so the
 * editor always reflects the document's current state.
 */
export function MarkdownCodeBlockEditor({ core, range }: MarkdownCodeBlockEditorProps): ReactNode {
  const initial = useMemo(() => {
    const snap = core.snapshot();
    return parseMarkdownCodeBlock(snap.logicalSource, range.from, range.to);
  }, [core, range.from, range.to]);

  const [model, setModel] = useState<MarkdownCodeBlockModel | null>(initial);

  if (!model) {
    return <div data-testid="markdown-code-editor-invalid">Not a valid code block.</div>;
  }

  const commit = (next: MarkdownCodeBlockModel): void => {
    const serialized = stringifyMarkdownCodeBlock(next);
    const edit: MarkdownTextEdit = {
      from: range.from,
      to: range.to,
      insert: serialized,
      inheritMode: "preserve",
    };
    core.applyCommand({
      edits: [edit],
      origin: "block-editor",
      label: "Format",
      isolateHistory: true,
      timestampMs: Math.round(performance.now()),
    });
    setModel(next);
  };

  const onLanguageChange = (lang: string): void => {
    commit(setCodeBlockLanguage(model, lang));
  };

  const onContentChange = (content: string): void => {
    commit(setCodeBlockContent(model, content));
  };

  return (
    <div data-testid="markdown-code-editor">
      <label>
        Language
        <input
          type="text"
          value={model.language}
          list="md-code-languages"
          onChange={(e) => onLanguageChange(e.target.value)}
          data-testid="md-code-language"
        />
        <datalist id="md-code-languages">
          {SUGGESTED_LANGUAGES.map((lang) => (
            <option key={lang} value={lang} />
          ))}
        </datalist>
      </label>
      <textarea
        value={model.content}
        onChange={(e) => onContentChange(e.target.value)}
        spellCheck={false}
        data-testid="md-code-content"
      />
    </div>
  );
}
