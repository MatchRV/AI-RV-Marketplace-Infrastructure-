import type { ReactNode } from "react";

/** Escape text, then render a small markdown subset: **bold**, lists, and line breaks. */
export function BasicMarkdown({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return (
    <div className="space-y-2">
      {blocks.map((block, i) => (
        <MarkdownBlock key={i} text={block} />
      ))}
    </div>
  );
}

function MarkdownBlock({ text }: { text: string }) {
  const lines = text.split("\n");
  const listItems = lines.filter((line) => /^\s*([-*]|\d+\.)\s+/.test(line));
  if (listItems.length === lines.length && lines.length > 0) {
    const ordered = /^\s*\d+\.\s+/.test(lines[0] ?? "");
    const Tag = ordered ? "ol" : "ul";
    return (
      <Tag className={ordered ? "list-decimal pl-5 space-y-1" : "list-disc pl-5 space-y-1"}>
        {lines.map((line, i) => (
          <li key={i}>{inlineMarkdown(line.replace(/^\s*([-*]|\d+\.)\s+/, ""))}</li>
        ))}
      </Tag>
    );
  }
  return (
    <p className="whitespace-pre-wrap">
      {lines.map((line, i) => (
        <span key={i}>
          {i > 0 ? <br /> : null}
          {inlineMarkdown(line)}
        </span>
      ))}
    </p>
  );
}

function inlineMarkdown(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = re.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(<strong key={key++}>{match[1]}</strong>);
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
