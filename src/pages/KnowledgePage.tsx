import { useTranslation } from 'react-i18next';
import { useRef } from 'react';
import { KnowledgeContainer } from '../features/knowledge/components/KnowledgeContainer';
import { Button } from '../components/ui/button';
import { useKnowledgeStore } from '../stores/knowledge';
import { Upload, Loader2 } from 'lucide-react';

export function KnowledgePage() {
  const { t } = useTranslation();
  const { uploadFile, status, uploadProgress } = useKnowledgeStore();
  const isUploading = status === 'uploading';
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) await uploadFile(file);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-[1.25rem] font-bold">{t('knowledge.pageTitle')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('knowledge.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            onChange={handleUpload}
            className="hidden"
            id="knowledge-file-upload"
            multiple
          />
          <Button variant="outline" size="sm" disabled={isUploading} onClick={() => inputRef.current?.click()}>
            {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {isUploading ? t('knowledge.uploading') : t('knowledge.uploadButton')}
          </Button>
        </div>
      </div>

      {isUploading && uploadProgress !== null && (
        <div className="mb-4 space-y-1">
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary transition-all duration-300 rounded-full" style={{ width: `${uploadProgress}%` }} />
          </div>
        </div>
      )}

      <KnowledgeContainer />
    </main>
  );
}
