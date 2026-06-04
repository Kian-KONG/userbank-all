import type { Components } from 'react-markdown';
import { Markdown } from '@/components/Markdown';

/** 仅当内容像 Markdown 时才走 react-markdown，避免纯文本被包进 <p> 导致宽度算错、提前换行 */
const MARKDOWN_PATTERN =
  /^(?:#{1,6}\s|```|>\s|\|.+\||\[[^\]]+\]\([^)]+\))|(?:\*\*|__|\*[^*]+\*|_[^_]+_)/m;

const chatMarkdownComponents: Partial<Components> = {
  p: ({ children }) => (
    <p className="m-0 whitespace-pre-wrap break-keep [overflow-wrap:anywhere] [&:not(:first-child)]:mt-2">
      {children}
    </p>
  ),
};

interface Props {
  content: string;
}

export function ChatMessageContent({ content }: Props) {
  if (!MARKDOWN_PATTERN.test(content)) {
    return (
      <div className="whitespace-pre-wrap break-keep text-left [overflow-wrap:anywhere]">
        {content}
      </div>
    );
  }

  return <Markdown content={content} components={chatMarkdownComponents} />;
}
