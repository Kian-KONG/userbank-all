import type { ReactNode } from 'react';
import type { Components } from 'react-markdown';
import { Markdown } from '@/components/Markdown';
import { renderCiteChildren, splitCitationText } from '../lib/citation-text';

/** 仅当内容像 Markdown 时才走 react-markdown，避免纯文本被包进 <p> 导致宽度算错、提前换行 */
const MARKDOWN_PATTERN =
  /^(?:#{1,6}\s|```|>\s|\|.+\||\[[^\]]+\]\([^)]+\))|(?:\*\*|__|\*[^*]+\*|_[^_]+_)/m;

interface Props {
  content: string;
  citationCount?: number;
  activeCiteIndex?: number | null;
  onCiteClick?: (index: number) => void;
}

export function ChatMessageContent({
  content,
  citationCount = 0,
  activeCiteIndex = null,
  onCiteClick,
}: Props) {
  const citeProps = { citationCount, activeCiteIndex, onCiteClick };

  if (!MARKDOWN_PATTERN.test(content)) {
    return (
      <div className="whitespace-pre-wrap break-keep text-left [overflow-wrap:anywhere]">
        {splitCitationText(content, citationCount, onCiteClick, activeCiteIndex)}
      </div>
    );
  }

  return <Markdown content={content} components={chatMarkdownComponents(citeProps)} />;
}

function chatMarkdownComponents({
  citationCount,
  activeCiteIndex,
  onCiteClick,
}: {
  citationCount: number;
  activeCiteIndex: number | null;
  onCiteClick?: (index: number) => void;
}): Partial<Components> {
  const wrap = (children: ReactNode) =>
    renderCiteChildren(children, citationCount, onCiteClick, activeCiteIndex);

  return {
    p: ({ children }) => (
      <p className="m-0 whitespace-pre-wrap break-keep [overflow-wrap:anywhere] [&:not(:first-child)]:mt-2">
        {wrap(children)}
      </p>
    ),
    li: ({ children }) => <li>{wrap(children)}</li>,
    h3: ({ children }) => <h3 className="markdown-h">{wrap(children)}</h3>,
    blockquote: ({ children }) => (
      <blockquote className="markdown-blockquote">{wrap(children)}</blockquote>
    ),
  };
}
