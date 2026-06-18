// Shared registry of the built-in component names the sandboxed MDX runtime exposes.
// The actual implementations live inside mdxBridgeScript.ts because the iframe cannot import
// app-bundle React components across an opaque-origin sandbox boundary.

export const mdxBuiltinNames = [
  "Callout",
  "Stepper",
  "Comparison",
  "Faq",
  "RichTable",
  "Frontmatter",
  "CodeBlock",
  "MermaidBlock",
  "Math",
] as const;

export type MdxBuiltinName = (typeof mdxBuiltinNames)[number];
