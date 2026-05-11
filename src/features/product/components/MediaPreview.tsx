import { useTranslation } from 'react-i18next';
import type { MediaAttachment } from '../../../types/product';
import { X, FileImage, Film } from 'lucide-react';

interface Props {
  attachments: MediaAttachment[];
  onRemove: (id: string) => void;
}

export function MediaPreview({ attachments, onRemove }: Props) {
  const { t } = useTranslation();

  if (attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 p-2 border-t border-border">
      {attachments.map((att) => (
        <div
          key={att.id}
          className="relative group rounded-md overflow-hidden border border-border bg-muted"
          style={{ width: 80, height: 80 }}
        >
          {att.type === 'image' ? (
            <img
              src={att.previewUrl}
              alt={att.name}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Film className="h-6 w-6 text-muted-foreground" />
            </div>
          )}
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center">
            <button
              type="button"
              onClick={() => onRemove(att.id)}
              className="opacity-0 group-hover:opacity-100 transition-opacity rounded-full bg-destructive text-destructive-foreground p-0.5"
              aria-label={t('product.removeAria', { name: att.name })}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="absolute bottom-0 left-0 right-0 bg-black/50 px-1 py-0.5">
            <span className="text-[10px] text-white truncate block">
              {att.type === 'image' ? (
                <FileImage className="h-2.5 w-2.5 inline mr-0.5" />
              ) : (
                <Film className="h-2.5 w-2.5 inline mr-0.5" />
              )}
              {att.name}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
