import { useState, useRef, type FormEvent, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { MediaAttachment } from '../../../types/product';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { SendHorizonal, Paperclip, Loader2 } from 'lucide-react';
import { MediaPreview } from './MediaPreview';

interface Props {
  onSend: (content: string, media: MediaAttachment[]) => void;
  onUploadMedia: (file: File) => Promise<MediaAttachment>;
  disabled?: boolean;
}

export function ProductChatInput({ onSend, onUploadMedia, disabled }: Props) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [attachments, setAttachments] = useState<MediaAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled || uploading) return;
    onSend(trimmed, attachments);
    setValue('');
    setAttachments([]);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    for (const file of Array.from(files)) {
      try {
        const att = await onUploadMedia(file);
        setAttachments((prev) => [...prev, att]);
      } catch {
        // Error handled by hook
      }
    }
    setUploading(false);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  return (
    <form onSubmit={handleSubmit} className="border-t border-border pt-3 space-y-2">
      <MediaPreview
        attachments={attachments}
        onRemove={handleRemoveAttachment}
      />
      <div className="flex items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          onChange={handleFileChange}
          className="hidden"
          id="product-media-upload"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled || uploading}
          onClick={() => fileInputRef.current?.click()}
          aria-label={t('product.attach')}
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Paperclip className="h-4 w-4" />
          )}
        </Button>
        <Input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t('product.placeholder')}
          disabled={disabled || uploading}
          className="flex-1"
        />
        <Button
          type="submit"
          size="icon"
          disabled={disabled || uploading || (!value.trim() && attachments.length === 0)}
          aria-label={t('product.send')}
        >
          <SendHorizonal className="h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}
