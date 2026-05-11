import { useTranslation } from 'react-i18next';
import type { ChatMessage as ChatMessageType } from "../../../types/chat";
import { CitationsList } from "./CitationsList";
import { Avatar, AvatarFallback } from "../../../components/ui/avatar";
import { Badge } from "../../../components/ui/badge";

interface Props {
  message: ChatMessageType;
}

export function ChatMessage({ message }: Props) {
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
            : "border bg-card shadow-md-1"
        }`}
      >
        <p className="whitespace-pre-wrap break-words">{message.content}</p>
        {message.citations && <CitationsList citations={message.citations} />}
        {message.usage && (
          <Badge variant="secondary" className="mt-2 text-xs">
            {t('chat.tokens')}: {message.usage.total_tokens}
          </Badge>
        )}
      </div>
    </article>
  );
}
