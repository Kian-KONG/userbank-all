import { useTranslation } from 'react-i18next';
import { useProductChat } from '../../../hooks/useProductChat';
import type { MediaAttachment } from '../../../types/product';
import { ProductChatMessage } from './ProductChatMessage';
import { ProductChatInput } from './ProductChatInput';
import { LoadingSpinner } from '../../../components/LoadingSpinner';
import { ErrorMessage } from '../../../components/ErrorMessage';

export function ProductChatContainer() {
  const { t } = useTranslation();
  const { messages, status, error, send, uploadMedia } = useProductChat();
  const isBusy = status === 'sending' || status === 'uploading';

  const handleSend = (content: string, media: MediaAttachment[]) => {
    send(content, media.length > 0 ? media : undefined);
  };

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 overflow-y-auto pb-4">
        {messages.length === 0 && status === 'idle' && (
          <div className="mt-16 text-center">
            <p className="text-muted-foreground text-lg font-medium mb-2">
              {t('product.emptyTitle')}
            </p>
            <p className="text-sm text-muted-foreground">
              {t('product.emptyDesc')}
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <ProductChatMessage key={msg.id} message={msg} />
        ))}

        {isBusy && (
          <div className="py-4 text-center">
            <LoadingSpinner />
            {status === 'uploading' && (
              <p className="text-xs text-muted-foreground mt-1">{t('product.uploading')}</p>
            )}
          </div>
        )}

        {status === 'error' && error && <ErrorMessage message={error} />}
      </div>

      <ProductChatInput
        onSend={handleSend}
        onUploadMedia={uploadMedia}
        disabled={isBusy}
      />
    </div>
  );
}
