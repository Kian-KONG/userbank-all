import { useTranslation } from 'react-i18next';
import type { ProductChatMessage as ProductChatMessageType } from '@/types/product';
import { CitationsList } from '@/features/chat/components/CitationsList';
import { Markdown } from '@/components/Markdown';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface Props {
  message: ProductChatMessageType;
}

export function ProductChatMessage({ message }: Props) {
  const { t } = useTranslation();
  const isUser = message.role === 'user';

  return (
    <article className={cn('flex flex-col py-2', isUser ? 'items-end' : 'items-start')}>
      {!isUser && (
        <div className="flex items-center gap-2 mb-1 px-1">
          <Avatar className="h-6 w-6 shrink-0">
            <AvatarFallback className="text-[10px] bg-avatar">{t('product.ai')}</AvatarFallback>
          </Avatar>
        </div>
      )}
      <div
        className={cn(
          'max-w-[85%] rounded-md px-4 py-2.5',
          isUser ? 'bg-message-user text-on-dark' : 'bg-message-ai text-foreground',
        )}
      >
        {isUser && message.mediaAttachments && message.mediaAttachments.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2">
            {message.mediaAttachments.map((att) => (
              <div
                key={att.id}
                className="rounded-md overflow-hidden border border-white/20"
                style={{ maxWidth: 200 }}
              >
                {att.type === 'image' ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="w-full max-h-40 object-cover"
                  />
                ) : (
                  <video src={att.previewUrl} controls className="w-full max-h-40" />
                )}
                <p className="text-[10px] opacity-80 px-1.5 py-0.5 truncate">{att.name}</p>
              </div>
            ))}
          </div>
        )}

        {message.content && (
          <div className="min-w-0 break-words text-sm leading-relaxed">
            <Markdown content={message.content} />
          </div>
        )}

        {message.citations && <CitationsList citations={message.citations} />}
        {message.usage && (
          <Badge variant="secondary" className="mt-2 text-xs normal-case">
            {t('product.tokens')}: {message.usage.total_tokens}
          </Badge>
        )}
      </div>
    </article>
  );
}
