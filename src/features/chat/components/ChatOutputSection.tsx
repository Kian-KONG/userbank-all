import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText } from 'lucide-react';
import { useAppSelector } from '@/app/hooks';
import {
  selectChatMessages,
  selectChatStatus,
  selectConversationId,
  selectConversationTitle,
  selectInterviewStyle,
} from '@/features/chat/model/chat-selectors';
import { useConversationsQuery } from '@/features/chat/hooks/useConversationQueries';
import { usePersonasQuery } from '@/features/persona/hooks/usePersonaQueries';
import { getErrorMessage } from '@/lib/errors';
import { resolveConversationStyle, type InterviewStyle } from '@/lib/interview-style';
import { useInterviewTheme } from '@/hooks/useInterviewTheme';
import type { ChatMessage } from '@/types/chat';
import { OutputActionButton } from './OutputActionButton';

interface Props {
  conversationId?: string | null;
  audience?: InterviewStyle;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ChatOutputSection({ conversationId: conversationIdProp, audience }: Props) {
  const { t } = useTranslation();
  const storeConversationId = useAppSelector(selectConversationId);
  const conversationTitle = useAppSelector(selectConversationTitle);
  const messages = useAppSelector(selectChatMessages);
  const status = useAppSelector(selectChatStatus);
  const interviewStyle = useAppSelector(selectInterviewStyle);
  const conversationsQuery = useConversationsQuery();
  const personasQuery = usePersonasQuery();
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const conversationId = storeConversationId ?? conversationIdProp;
  const activeConversation = useMemo(
    () => conversationsQuery.data?.find((conversation) => conversation.id === conversationId),
    [conversationId, conversationsQuery.data],
  );
  const outputStyle = audience
    ?? resolveConversationStyle(conversationId ?? undefined, activeConversation?.styleId, interviewStyle);
  const { bg: exportBg } = useInterviewTheme(outputStyle);
  const canExport = messages.length > 0
    && status !== 'streaming'
    && status !== 'sending';

  const personaNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const persona of personasQuery.data ?? []) {
      map.set(persona.id, persona.name);
    }
    return map;
  }, [personasQuery.data]);

  const personaLabel = useMemo(() => {
    const personaIds = activeConversation?.personaIds
      ?? (activeConversation?.personaId ? [activeConversation.personaId] : []);
    const names = personaIds
      .map((id) => personaNameById.get(id))
      .filter((name): name is string => Boolean(name));
    if (names.length > 0) return names.join(', ');
    return personaIds.length > 1 ? t('chat.output.groupInterview') : undefined;
  }, [activeConversation, personaNameById, t]);

  const speakerNameForMessage = useCallback((message: ChatMessage) => (
    message.personaId ? personaNameById.get(message.personaId) : undefined
  ), [personaNameById]);

  const handleExportPdf = async () => {
    if (!canExport || exporting) return;

    setExporting(true);
    setError(null);
    try {
      const title = activeConversation?.title?.trim()
        || conversationTitle?.trim()
        || t('chat.output.defaultExportTitle');
      const { exportChatPdf } = await import('@/features/chat/lib/export-chat-pdf');
      const { blob, filename } = await exportChatPdf({
        title,
        style: outputStyle,
        personaLabel,
        sessionDate: activeConversation?.createdAt,
        messages,
        speakerNameForMessage,
      });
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
          backgroundColor={exportBg}
        />
      </div>
      {error && (
        <p className="mt-2 text-xs text-destructive">{error}</p>
      )}
    </section>
  );
}
