import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useChatStore } from '@/stores/chat';
import { usePersonaStore } from '@/stores/persona';
import { useConversationStore } from '@/stores/conversation';
import { ChatContainer } from '@/features/chat/components/ChatContainer';
import { ChatLayout } from '@/features/chat/components/ChatLayout';
import { PersonaPanel } from '@/features/chat/components/PersonaPanel';
import { PersonaBackground } from '@/features/chat/components/PersonaBackground';
import { PersonaPool } from '@/pages/PersonaPool';
import { ConversationList } from '@/features/chat/components/ConversationList';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { copyToClipboard } from '@/lib/copy';
import { apiClient } from '@/services/api-client';
import { ArrowLeft, Copy, Link } from 'lucide-react';

export function ChatView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const setSelectedPersona = useChatStore((s) => s.setSelectedPersona);
  const setSelectedPersonaSilent = useChatStore((s) => s.setSelectedPersonaSilent);
  const selectedPersonaId = useChatStore((s) => s.selectedPersonaId);
  const messages = useChatStore((s) => s.messages);
  const conversationId = useChatStore((s) => s.conversationId);
  const clearMessages = useChatStore((s) => s.clearMessages);
  const { personas, fetchPersonas } = usePersonaStore();
  const { loadConversation } = useConversationStore();
  const { loadConversation: loadChatMsgs } = useChatStore();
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
    const conv = useConversationStore.getState().conversations.find((c) => c.id === id);
    if (conv?.personaId) setSelectedPersonaSilent(conv.personaId);
    const msgs = await loadConversation(id);
    loadChatMsgs(msgs, id);
  };

  const handleNewConversation = () => {
    clearMessages();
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
    } catch {
      /* ignore */
    }
  };

  const toolbar = (
    <>
      <button
        onClick={() => navigate(-1)}
        className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-hover transition-colors"
        aria-label={t('persona.pool.back')}
      >
        <ArrowLeft className="h-4 w-4" />
      </button>
      <span className="text-sm font-semibold truncate hidden sm:inline">{activePersona.name}</span>
      <div className="flex items-center gap-1 ml-auto">
        <button
          onClick={handleCopy}
          disabled={!conversationId && messages.length === 0}
          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-hover transition-colors disabled:opacity-30"
        >
          <Copy className="h-4 w-4" />
        </button>
        <button
          onClick={handleShare}
          disabled={!conversationId}
          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-hover transition-colors disabled:opacity-30"
        >
          <Link className="h-4 w-4" />
        </button>
        {copied && (
          <span className="text-xs text-primary font-medium px-2">{t('chat.copied')}</span>
        )}
      </div>
    </>
  );

  return (
    <div className="relative h-full overflow-hidden">
      <PersonaBackground persona={activePersona} />
      <div className="relative z-10 h-full">
        <ChatLayout
          listPanel={
            <ConversationList
              onSelect={handleSelectConversation}
              onNew={handleNewConversation}
              loadingConversation={loadingConversation}
            />
          }
          mainPanel={<ChatContainer />}
          personaPanel={<PersonaPanel persona={activePersona} />}
          toolbar={toolbar}
        />
      </div>
    </div>
  );
}

function formatConversationMarkdown(
  personaName: string,
  msgs: { role: string; content: string }[],
): string {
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
