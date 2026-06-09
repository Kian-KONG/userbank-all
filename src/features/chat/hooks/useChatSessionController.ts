import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  fetchConversationMessages,
  useConversationsQuery,
  useDeleteConversationMutation,
} from '@/features/chat/hooks/useConversationQueries';
import { usePersonasQuery } from '@/features/persona/hooks/usePersonaQueries';
import { ROUTES } from '@/constants';
import { getErrorMessage } from '@/lib/errors';
import { getLastPersonaId, useChatStore } from '@/stores/chat';
import {
  resolveConversationStyle,
  type InterviewStyle,
} from '@/lib/interview-style';
import type { ChatMessage, ConversationMessage } from '@/types/chat';

function isRenderableMessage(
  message: ConversationMessage,
): message is ConversationMessage & { role: 'user' | 'assistant' } {
  return message.role === 'user' || message.role === 'assistant';
}

function toChatMessages(messages: Awaited<ReturnType<typeof fetchConversationMessages>>): ChatMessage[] {
  return messages
    .filter(isRenderableMessage)
    .map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      citations: message.citations ?? undefined,
      timestamp: new Date(message.createdAt).getTime(),
    }));
}

export function useChatSessionController() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { convId } = useParams();
  const [searchParams] = useSearchParams();

  const personasQuery = usePersonasQuery();
  const conversationsQuery = useConversationsQuery();
  const deleteConversationMutation = useDeleteConversationMutation();

  const setSelectedPersona = useChatStore((state) => state.setSelectedPersona);
  const setSelectedPersonaSilent = useChatStore((state) => state.setSelectedPersonaSilent);
  const setInterviewStyle = useChatStore((state) => state.setInterviewStyle);
  const startDraftConversation = useChatStore((state) => state.startDraftConversation);
  const clearMessages = useChatStore((state) => state.clearMessages);
  const loadChatMessages = useChatStore((state) => state.loadConversation);
  const selectedPersonaId = useChatStore((state) => state.selectedPersonaId);
  const interviewStyle = useChatStore((state) => state.interviewStyle);
  const chatConversationId = useChatStore((state) => state.conversationId);

  const personas = personasQuery.data ?? [];
  const conversations = conversationsQuery.data ?? [];

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [personaResolved, setPersonaResolved] = useState(false);
  const loadedConversationIdRef = useRef<string | null>(null);

  const isInitializing =
    (personasQuery.isPending && personas.length === 0) ||
    (conversationsQuery.isPending && conversations.length === 0);

  const activePersona = useMemo(
    () => personas.find((persona) => persona.id === selectedPersonaId),
    [personas, selectedPersonaId],
  );

  const error = conversationError
    ?? (conversationsQuery.error
      ? getErrorMessage(conversationsQuery.error, 'Failed to load conversations.')
      : personasQuery.error
        ? getErrorMessage(personasQuery.error, 'Failed to load personas.')
        : deleteConversationMutation.error
          ? getErrorMessage(deleteConversationMutation.error, 'Failed to delete the conversation.')
          : null);

  const isValidPersona = (id: string) => personas.some((persona) => persona.id === id);

  useEffect(() => {
    if (chatConversationId) {
      setActiveConversationId(chatConversationId);
      return;
    }

    setActiveConversationId(null);
  }, [chatConversationId]);

  useEffect(() => {
    if (!chatConversationId || convId === chatConversationId || !selectedPersonaId) return;

    navigate(`${ROUTES.PERSONA_CHAT}/${chatConversationId}?persona=${selectedPersonaId}`, {
      replace: true,
    });
  }, [chatConversationId, convId, navigate, selectedPersonaId]);

  useEffect(() => {
    if (isInitializing || personaResolved || convId) return;

    const personaParam = searchParams.get('persona');

    if (personaParam && isValidPersona(personaParam)) {
      setSelectedPersona(personaParam);
      setPersonaResolved(true);
      return;
    }

    const lastPersonaId = getLastPersonaId();
    if (lastPersonaId && isValidPersona(lastPersonaId)) {
      setSelectedPersonaSilent(lastPersonaId);
      navigate(`${ROUTES.PERSONA_CHAT}?persona=${lastPersonaId}`, { replace: true });
      setPersonaResolved(true);
      return;
    }

    const recentConversation = [...conversations]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];

    if (recentConversation?.personaId && isValidPersona(recentConversation.personaId)) {
      setSelectedPersonaSilent(recentConversation.personaId);
      navigate(`${ROUTES.PERSONA_CHAT}?persona=${recentConversation.personaId}`, { replace: true });
    }

    setPersonaResolved(true);
  }, [
    convId,
    conversations,
    isInitializing,
    navigate,
    personaResolved,
    searchParams,
    setSelectedPersona,
    setSelectedPersonaSilent,
  ]);

  const loadConversationSession = async (conversationId: string) => {
    const conversation = conversations.find((item) => item.id === conversationId);
    setLoadingConversation(true);
    setConversationError(null);
    loadedConversationIdRef.current = conversationId;

    try {
      if (conversation?.personaId) {
        setSelectedPersonaSilent(conversation.personaId);
      }

      const messages = await fetchConversationMessages(queryClient, conversationId);
      const chatMessages = toChatMessages(messages);
      loadChatMessages(chatMessages, conversationId, conversation?.title);
      setActiveConversationId(conversationId);

      if (conversation) {
        setInterviewStyle(resolveConversationStyle(conversation.id, conversation.styleId));
      }

      const personaId = conversation?.personaId ?? selectedPersonaId;
      const target = personaId
        ? `${ROUTES.PERSONA_CHAT}/${conversationId}?persona=${personaId}`
        : `${ROUTES.PERSONA_CHAT}/${conversationId}`;
      navigate(target, { replace: true });
    } catch (e) {
      loadedConversationIdRef.current = null;
      setConversationError(getErrorMessage(e, 'Failed to load the conversation.'));
      throw e;
    } finally {
      setLoadingConversation(false);
    }
  };

  useEffect(() => {
    if (isInitializing || !convId || loadedConversationIdRef.current === convId) return;

    void loadConversationSession(convId).catch(() => undefined);
  }, [convId, isInitializing]);

  const handleSelectPersona = (id: string, options?: { clearMessages?: boolean }) => {
    if (!isValidPersona(id)) return;

    setConversationError(null);
    setActiveConversationId(null);
    loadedConversationIdRef.current = null;

    if (options?.clearMessages !== false) {
      setSelectedPersona(id);
    } else {
      setSelectedPersonaSilent(id);
    }

    navigate(`${ROUTES.PERSONA_CHAT}?persona=${id}`, { replace: true });
  };

  const handleSelectConversation = async (id: string) => {
    if (loadingConversation || activeConversationId === id) return;

    try {
      await loadConversationSession(id);
    } catch {
      // Error state is already captured for the UI.
    }
  };

  const handleDeleteConversation = async (id: string) => {
    const deletedConversation = conversations.find((conversation) => conversation.id === id);

    setConversationError(null);

    try {
      await deleteConversationMutation.mutateAsync(id);

      if (activeConversationId === id || chatConversationId === id) {
        clearMessages();
        setActiveConversationId(null);
        loadedConversationIdRef.current = null;

        const personaId = deletedConversation?.personaId ?? selectedPersonaId;
        navigate(
          personaId ? `${ROUTES.PERSONA_CHAT}?persona=${personaId}` : ROUTES.PERSONA_CHAT,
          { replace: true },
        );
      }
    } catch (e) {
      setConversationError(getErrorMessage(e, 'Failed to delete the conversation.'));
    }
  };

  const handleTrackSelect = (personaId: string, style: InterviewStyle) => {
    if (!isValidPersona(personaId)) return;

    setConversationError(null);
    setInterviewStyle(style);
    setSelectedPersonaSilent(personaId);
    clearMessages();
    setActiveConversationId(null);
    loadedConversationIdRef.current = null;
    navigate(`${ROUTES.PERSONA_CHAT}?persona=${personaId}`, { replace: true });
  };

  const handleNewConversation = (style: InterviewStyle, personaId: string) => {
    if (!isValidPersona(personaId)) return;

    setConversationError(null);
    startDraftConversation(personaId, style);
    setActiveConversationId(null);
    loadedConversationIdRef.current = null;
    navigate(`${ROUTES.PERSONA_CHAT}?persona=${personaId}`, { replace: true });
  };

  return {
    personas,
    conversations,
    selectedPersonaId,
    interviewStyle,
    activePersona,
    activeConversationId,
    loadingConversation,
    isInitializing,
    error,
    handleSelectPersona,
    handleSelectConversation,
    handleDeleteConversation,
    handleTrackSelect,
    handleNewConversation,
  };
}