interface Props {
  content: string;
}

/** TXT is dumb plain text on purpose — typography only, no parsing, no smart-render. */
export function TxtViewer({ content }: Props) {
  return (
    <pre className="mx-auto max-w-4xl whitespace-pre-wrap px-8 py-10 font-mono text-sm leading-relaxed text-paper/90">
      {content}
    </pre>
  );
}
