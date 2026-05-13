import { useTranslation } from 'react-i18next';
import type { ChatMessage as ChatMessageType } from "../../../types/chat";
import { CitationsList } from "./CitationsList";
import { Markdown } from "../../../components/Markdown";
import { Avatar, AvatarFallback } from "../../../components/ui/avatar";
import { Badge } from "../../../components/ui/badge";

interface Props {
  message: ChatMessageType;
  isStreaming?: boolean;
}

export function ChatMessage({ message, isStreaming }: Props) {
  const { t } = useTranslation();
  const isUser = message.role === "user";

  return (
    <article className="flex gap-3 py-3">
      <Avatar className="h-8 w-8 shrink-0">
        <AvatarFallback>{isUser ? t('chat.you') : t('chat.ai')}</AvatarFallback>
      </Avatar>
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
    </article>
  );
}
