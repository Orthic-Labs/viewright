/**
 * Protected-block host.
 *
 * Mounts the right editor shell for a given block kind. The host
 * is the only component that knows about every protected-block
 * editor; new editors are added by extending the `switch`
 * statement below.
 */

import type { ReactNode } from "react";
import { MarkdownTableEditor } from "./table/MarkdownTableEditor";
import { MarkdownCodeBlockEditor } from "./code/MarkdownCodeBlockEditor";
import { MarkdownMathBlockEditor } from "./math/MarkdownMathBlockEditor";
import { MarkdownMermaidEditor } from "./mermaid/MarkdownMermaidEditor";
import { MarkdownRawBlockEditor } from "./raw/MarkdownRawBlockEditor";
import {
  MarkdownFaqEditor,
  MarkdownStepperEditor,
  MarkdownComparisonEditor,
  MarkdownRichTableEditor,
} from "./semantic/MarkdownSemanticEditors";
import type { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import type { BlockKind } from "./types";

export interface ProtectedBlockHostProps {
  readonly core: MarkdownDocumentCore;
  readonly kind: BlockKind;
  readonly range: { from: number; to: number };
  readonly onClose?: () => void;
}

/**
 * Render the editor shell for `kind`. The host returns `null`
 * for kinds that have no dedicated editor; the PM NodeView then
 * falls back to the default source-text rendering.
 */
export function ProtectedBlockHost({
  core,
  kind,
  range,
  onClose,
}: ProtectedBlockHostProps): ReactNode {
  switch (kind) {
    case "table":
      return <MarkdownTableEditor core={core} range={range} onClose={onClose} />;
    case "code":
      return <MarkdownCodeBlockEditor core={core} range={range} onClose={onClose} />;
    case "math":
      return <MarkdownMathBlockEditor core={core} range={range} onClose={onClose} />;
    case "mermaid":
      return <MarkdownMermaidEditor core={core} range={range} onClose={onClose} />;
    case "faq":
      return <MarkdownFaqEditor core={core} range={range} onClose={onClose} />;
    case "stepper":
      return <MarkdownStepperEditor core={core} range={range} onClose={onClose} />;
    case "comparison":
      return <MarkdownComparisonEditor core={core} range={range} onClose={onClose} />;
    case "richTable":
      return <MarkdownRichTableEditor core={core} range={range} onClose={onClose} />;
    case "raw":
      return <MarkdownRawBlockEditor core={core} range={range} onClose={onClose} />;
    case "footnote-def":
    case "footnote-ref":
      // Footnote definitions/refs render inline; no dedicated
      // shell.
      return null;
    default:
      return null;
  }
}

/**
 * Render the mermaid editor shell. Exported separately so callers
 * that already know the source range is a mermaid block can skip
 * the `kind` switch.
 */
export function MermaidBlockHost({
  core,
  range,
}: {
  core: MarkdownDocumentCore;
  range: { from: number; to: number };
}): ReactNode {
  return <MarkdownMermaidEditor core={core} range={range} />;
}
