import { useEffect, useState } from 'react';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useChatStore } from '@/stores/chat';
import { usePersonaStore } from '@/stores/persona';
import { useConversationStore } from '@/stores/conversation';
import { ChatContainer } from '@/features/chat/components/ChatContainer';
import { PersonaPanel } from '@/features/chat/components/PersonaPanel';
import { PersonaBackground } from '@/features/chat/components/PersonaBackground';
import { PersonaPool } from '@/pages/PersonaPool';
import { ConversationList } from '@/features/chat/components/ConversationList';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { copyToClipboard } from '@/lib/copy';
import { apiClient } from '@/services/api-client';
import { ArrowLeft, Clock, MessageSquare, Copy, Link } from 'lucide-react';
import { ROUTES } from '@/constants';

export function ChatView() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const showHistory = location.pathname.endsWith('/history');

  const setSelectedPersona = useChatStore((s) => s.setSelectedPersona);
  const setSelectedPersonaSilent = useChatStore((s) => s.setSelectedPersonaSilent);
  const selectedPersonaId = useChatStore((s) => s.selectedPersonaId);
  const messages = useChatStore((s) => s.messages);
  const conversationId = useChatStore((s) => s.conversationId);
  const clearMessages = useChatStore((s) => s.clearMessages);
  const { personas, fetchPersonas } = usePersonaStore();
  const { loadConversation } = useConversationStore();
  const { loadConversation: loadChatMsgs, interviewStyle, setInterviewStyle } = useChatStore();
  const loadingConversation = useConversationStore((s) => s.loadingConversation);

  const [initialized, setInitialized] = useState(false);
  const [copied, setCopied] = useState(false);

  const activePersona = personas.find((p) => p.id === selectedPersonaId);

  useEffect(() => {
    fetchPersonas().then(() => setInitialized(true));
  }, [fetchPersonas]);

  useEffect(() => {
    const personaParam = searchParams.get('persona');
    if (personaParam) {
      setSelectedPersona(personaParam);
    }
  }, [searchParams, setSelectedPersona]);

  if (!initialized) {
    return (
      <div className="flex items-center justify-center py-16 h-full">
        <LoadingSpinner />
      </div>
    );
  }

  if (!activePersona) {
    return <PersonaPool />;
  }

  const handleSelectConversation = async (id: string) => {
    const conv = useConversationStore.getState().conversations.find(c => c.id === id);
    if (conv?.personaId) setSelectedPersonaSilent(conv.personaId);
    const msgs = await loadConversation(id);
    loadChatMsgs(msgs, id);
    navigate(ROUTES.PERSONA_CHAT);
  };

  const handleNewConversation = () => {
    clearMessages();
    navigate(ROUTES.PERSONA_CHAT);
  };

  const handleCopy = async () => {
    const markdown = formatConversationMarkdown(activePersona.name, messages);
    await copyToClipboard(markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    if (!conversationId) return;
    try {
      const share = await apiClient.shareConversation(conversationId);
      await copyToClipboard(`${window.location.origin}${share.url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* */ }
  };

  const toggleHistory = () => {
    navigate(showHistory ? ROUTES.PERSONA_CHAT : ROUTES.PERSONA_CHAT_HISTORY);
  };

  const rightContent = showHistory ? (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <ConversationList
        onSelect={handleSelectConversation}
        onNew={handleNewConversation}
        loadingConversation={loadingConversation}
      />
    </div>
  ) : (
    <ChatContainer />
  );

  const rightPanel = (
    <div className="flex-1 flex flex-col min-w-0">
      <div className="shrink-0 px-4 py-1 flex items-center gap-1">
        <button
          onClick={() => navigate(ROUTES.PERSONA)}
          className="h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          aria-label={t('persona.pool.back')}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
        <select
          value={interviewStyle}
          onChange={(e) => setInterviewStyle(e.target.value)}
          className="h-7 rounded-sm border border-border bg-transparent px-2 text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring mr-auto"
        >
          <option value="interview_b2b">{t('chat.interviewType.b2b')}</option>
          <option value="interview_b2c">{t('chat.interviewType.b2c')}</option>
        </select>
        <button
            onClick={toggleHistory}
            className="h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          >
            {showHistory ? (
              <MessageSquare className="h-3.5 w-3.5" />
            ) : (
              <Clock className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            onClick={handleCopy}
            disabled={!conversationId && messages.length === 0}
            className="h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-30"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleShare}
            disabled={!conversationId}
            className="h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-30"
          >
            <Link className="h-3.5 w-3.5" />
          </button>
          {copied && (
            <span className="text-xs text-primary font-medium px-2">
              {t('chat.copied')}
            </span>
          )}
      </div>
      <div className="flex-1 flex justify-center overflow-hidden">
        <div className="w-full max-w-[800px] flex flex-col min-h-0">
          {rightContent}
        </div>
      </div>
    </div>
  );

  const personaPanelEl = (
    <PersonaPanel persona={activePersona} />
  );

  return (
    <div className="relative h-full overflow-hidden">
      {activePersona && <PersonaBackground persona={activePersona} />}
      <div className="relative z-10 h-full flex">
        {personaPanelEl}
        {rightPanel}
      </div>
    </div>
  );
}

function formatConversationMarkdown(personaName: string, msgs: { role: string; content: string }[]): string {
  const lines = [
    '**userbank Chat**',
    `Persona: ${personaName}`,
    `Date: ${new Date().toLocaleDateString()}`,
    '',
    '---',
    '',
  ];
  for (const m of msgs) {
    const label = m.role === 'user' ? 'You' : personaName;
    lines.push(`**${label}:** ${m.content}`);
    lines.push('');
  }
  return lines.join('\n');
}
