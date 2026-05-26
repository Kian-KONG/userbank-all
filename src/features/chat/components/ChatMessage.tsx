import { useTranslation } from 'react-i18next';
import type { ChatMessage as ChatMessageType } from "../../../types/chat";
import { CitationsList } from "./CitationsList";
import { Markdown } from "../../../components/Markdown";
import { Badge } from "../../../components/ui/badge";
import { ThinkingLabel } from "./ThinkingLabel";
import { BlockBar } from "./BlockBar";

interface Props {
  message: ChatMessageType;
  isStreaming?: boolean;
  streamDuration?: number;
}

export function ChatMessage({ message, isStreaming, streamDuration }: Props) {
  const { t } = useTranslation();
  const isUser = message.role === "user";
  const showThought = !isUser && !isStreaming && streamDuration != null && streamDuration > 0;

  return (
    <article className="py-3">
      {!isUser && isStreaming && (
        <p className="text-xs text-muted-foreground/50 mb-1 px-1">
          <ThinkingLabel />
        </p>
      )}
      {showThought && (
        <p className="text-xs text-muted-foreground/50 mb-1 px-1">
          {t('chat.thought')} · {streamDuration.toFixed(1)}s
        </p>
      )}
      <div
        className={`max-w-full rounded-lg px-3.5 py-2.5 ${
          isUser
            ? "bg-muted"
            : "border bg-card shadow-1"
        }`}
      >
        <div className="min-w-0 break-words">
          {message.content && <Markdown content={message.content} />}
          {isStreaming && <span className="inline-block w-1.5 h-4 ml-0.5 bg-foreground animate-pulse align-text-bottom" />}
        </div>
        {message.citations && message.citations.length > 0 && <CitationsList citations={message.citations} />}
        {message.usage && message.usage.total_tokens > 0 && (
          <Badge variant="secondary" className="mt-2 text-xs">
            {t('chat.tokens')}: {message.usage.total_tokens}
          </Badge>
        )}
      </div>
      {!isUser && isStreaming && (
        <p className="mt-1 px-1">
          <BlockBar />
        </p>
      )}
    </article>
  );
}
