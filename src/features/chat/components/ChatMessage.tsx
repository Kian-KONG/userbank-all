import type { ChatMessage as ChatMessageType } from "../../../types/chat";
import { CitationsList } from "./CitationsList";
import { Avatar, AvatarFallback } from "../../../components/ui/avatar";
import { Badge } from "../../../components/ui/badge";

interface Props {
  message: ChatMessageType;
}

export function ChatMessage({ message }: Props) {
  const isUser = message.role === "user";

  return (
    <article className="flex gap-3 py-3">
      <Avatar className="h-8 w-8 shrink-0">
        <AvatarFallback>{isUser ? "You" : "AI"}</AvatarFallback>
      </Avatar>
      <div
        className={`max-w-full rounded-lg px-3.5 py-2.5 ${
          isUser
            ? "bg-indigo-50"
            : "border bg-card"
        }`}
      >
        <p className="whitespace-pre-wrap break-words">{message.content}</p>
        {message.citations && <CitationsList citations={message.citations} />}
        {message.usage && (
          <Badge variant="secondary" className="mt-2 text-xs">
            Tokens: {message.usage.total_tokens}
          </Badge>
        )}
      </div>
    </article>
  );
}
