import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText } from 'lucide-react';
import { useChatStore } from '@/stores/chat';
import { apiClient } from '@/services/api-client';
import { getErrorMessage } from '@/lib/errors';
import { INTERVIEW_THEME } from '@/lib/interview-style';
import { OutputActionButton } from './OutputActionButton';

interface Props {
  conversationId?: string | null;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ChatOutputSection({ conversationId: conversationIdProp }: Props) {
  const { t } = useTranslation();
  const storeConversationId = useChatStore((s) => s.conversationId);
  const messages = useChatStore((s) => s.messages);
  const status = useChatStore((s) => s.status);
  const interviewStyle = useChatStore((s) => s.interviewStyle);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const conversationId = conversationIdProp ?? storeConversationId;
  const canExport = Boolean(conversationId)
    && messages.length > 0
    && status !== 'streaming'
    && status !== 'sending';

  const handleExportPdf = async () => {
    if (!conversationId || !canExport || exporting) return;

    setExporting(true);
    setError(null);
    try {
      const { blob, filename } = await apiClient.exportConversationPdf(conversationId);
      downloadBlob(blob, filename);
    } catch (err) {
      setError(getErrorMessage(err, t('chat.output.exportPdfError')));
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="mt-6 pt-4 border-t border-border">
      <h3 className="text-[16px] font-bold text-foreground">{t('chat.output.title')}</h3>
      <div className="mt-3 space-y-2">
        <OutputActionButton
          icon={<FileText className="h-5 w-5" strokeWidth={1.75} />}
          label={t('chat.output.exportPdf')}
          onClick={() => { void handleExportPdf(); }}
          disabled={!canExport}
          loading={exporting}
          backgroundColor={INTERVIEW_THEME[interviewStyle].soft}
        />
      </div>
      {error && (
        <p className="mt-2 text-xs text-destructive">{error}</p>
      )}
    </section>
  );
}
