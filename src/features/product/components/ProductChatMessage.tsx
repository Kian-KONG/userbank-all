import { useTranslation } from 'react-i18next';
import type { ProductChatMessage as ProductChatMessageType } from '../../../types/product';
import { CitationsList } from '../../chat/components/CitationsList';
import { Markdown } from '../../../components/Markdown';
import { Avatar, AvatarFallback } from '../../../components/ui/avatar';
import { Badge } from '../../../components/ui/badge';

interface Props {
  message: ProductChatMessageType;
}

export function ProductChatMessage({ message }: Props) {
  const { t } = useTranslation();
  const isUser = message.role === 'user';

  return (
    <article className="flex gap-3 py-3">
      <Avatar className="h-8 w-8 shrink-0">
        <AvatarFallback>{isUser ? t('product.you') : t('product.ai')}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div
          className={`inline-block max-w-full rounded-lg px-3.5 py-2.5 ${
            isUser ? 'bg-muted' : 'border bg-card shadow-1'
          }`}
        >
          {isUser && message.mediaAttachments && message.mediaAttachments.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2">
              {message.mediaAttachments.map((att) => (
                <div
                  key={att.id}
                  className="rounded-md overflow-hidden border border-border"
                  style={{ maxWidth: 200 }}
                >
                  {att.type === 'image' ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="w-full max-h-40 object-cover"
                    />
                  ) : (
                    <video
                      src={att.previewUrl}
                      controls
                      className="w-full max-h-40"
                    />
                  )}
                  <p className="text-[10px] text-muted-foreground px-1.5 py-0.5 truncate">
                    {att.name}
                  </p>
                </div>
              ))}
            </div>
          )}

          {message.content && (
            <div className="min-w-0 break-words">
              <Markdown content={message.content} />
            </div>
          )}

          {message.citations && <CitationsList citations={message.citations} />}
          {message.usage && (
            <Badge variant="secondary" className="mt-2 text-xs">
              {t('product.tokens')}: {message.usage.total_tokens}
            </Badge>
          )}
        </div>
      </div>
    </article>
  );
}
