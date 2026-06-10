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
  resolveConversationStyleForTrack,
  resolveStyleFromPersonaSegments,
  segmentToInterviewStyle,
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
      personaId: message.personaId ?? undefined,
      citations: message.citations ?? undefined,
      timestamp: new Date(message.createdAt).getTime(),
    }));
}

function parsePersonaIdsFromSearch(searchParams: URLSearchParams): string[] {
  const personasParam = searchParams.get('personas');
  if (personasParam) {
    return personasParam.split(',').map((id) => id.trim()).filter(Boolean);
  }
  const personaParam = searchParams.get('persona');
  return personaParam ? [personaParam] : [];
}

function buildPersonaQuery(ids: string[]): string {
  if (ids.length === 0) return '';
  if (ids.length === 1) return `?persona=${ids[0]}`;
  return `?personas=${ids.join(',')}`;
}

export function useChatSessionController() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { convId } = useParams();
  const [searchParams] = useSearchParams();

  const personasQuery = usePersonasQuery();
  const conversationsQuery = useConversationsQuery();
  const deleteConversationMutation = useDeleteConversationMutation();

  const setSelectedPersonaIds = useChatStore((state) => state.setSelectedPersonaIds);
  const setSelectedPersonaIdsSilent = useChatStore((state) => state.setSelectedPersonaIdsSilent);
  const setSelectedPersonaSilent = useChatStore((state) => state.setSelectedPersonaSilent);
  const setInterviewStyle = useChatStore((state) => state.setInterviewStyle);
  const startDraftConversation = useChatStore((state) => state.startDraftConversation);
  const clearMessages = useChatStore((state) => state.clearMessages);
  const loadChatMessages = useChatStore((state) => state.loadConversation);
  const selectedPersonaIds = useChatStore((state) => state.selectedPersonaIds);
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

  const activePersonas = useMemo(
    () => selectedPersonaIds
      .map((id) => personas.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p)),
    [personas, selectedPersonaIds],
  );

  const activePersona = activePersonas[0] ?? undefined;

  const error = conversationError
    ?? (conversationsQuery.error
      ? getErrorMessage(conversationsQuery.error, 'Failed to load conversations.')
      : personasQuery.error
        ? getErrorMessage(personasQuery.error, 'Failed to load personas.')
        : deleteConversationMutation.error
          ? getErrorMessage(deleteConversationMutation.error, 'Failed to delete the conversation.')
          : null);

  const isValidPersonaIds = (ids: string[]) =>
    ids.length > 0 && ids.every((id) => personas.some((p) => p.id === id));

  const getPersonaSegment = (personaId: string) =>
    personas.find((p) => p.id === personaId)?.traits?.segment;

  const styleForPersonaIds = (personaIds: string[]): InterviewStyle | null =>
    resolveStyleFromPersonaSegments(personaIds, getPersonaSegment);

  useEffect(() => {
    if (personas.length === 0 || selectedPersonaIds.length === 0) return;
    const validIds = selectedPersonaIds.filter((id) => personas.some((p) => p.id === id));
    if (validIds.length === selectedPersonaIds.length) return;
    setSelectedPersonaIdsSilent(validIds);
    if (validIds.length === 0) {
      clearMessages();
      setActiveConversationId(null);
      loadedConversationIdRef.current = null;
      navigate(ROUTES.PERSONA_CHAT, { replace: true });
    }
  }, [
    clearMessages,
    navigate,
    personas,
    selectedPersonaIds,
    setSelectedPersonaIdsSilent,
  ]);

  useEffect(() => {
    if (chatConversationId) {
      setActiveConversationId(chatConversationId);
      return;
    }

    setActiveConversationId(null);
  }, [chatConversationId]);

  useEffect(() => {
    if (!chatConversationId || convId === chatConversationId || selectedPersonaIds.length === 0) return;

    navigate(`${ROUTES.PERSONA_CHAT}/${chatConversationId}${buildPersonaQuery(selectedPersonaIds)}`, {
      replace: true,
    });
  }, [chatConversationId, convId, navigate, selectedPersonaIds]);

  useEffect(() => {
    if (isInitializing || personaResolved || convId) return;

    const urlIds = parsePersonaIdsFromSearch(searchParams);

    if (urlIds.length > 0 && isValidPersonaIds(urlIds)) {
      setSelectedPersonaIds(urlIds);
      const style = styleForPersonaIds(urlIds);
      if (style) setInterviewStyle(style);
      setPersonaResolved(true);
      return;
    }

    const lastPersonaId = getLastPersonaId();
    if (lastPersonaId && personas.some((p) => p.id === lastPersonaId)) {
      setSelectedPersonaSilent(lastPersonaId);
      navigate(`${ROUTES.PERSONA_CHAT}?persona=${lastPersonaId}`, { replace: true });
      setPersonaResolved(true);
      return;
    }

    const recentConversation = [...conversations]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];

    const recentIds = recentConversation?.personaIds
      ?? (recentConversation?.personaId ? [recentConversation.personaId] : []);

    if (recentIds.length > 0 && isValidPersonaIds(recentIds)) {
      setSelectedPersonaIds(recentIds);
      if (recentConversation) {
        setInterviewStyle(resolveConversationStyleForTrack(recentConversation, getPersonaSegment));
      } else {
        const style = styleForPersonaIds(recentIds);
        if (style) setInterviewStyle(style);
      }
      navigate(`${ROUTES.PERSONA_CHAT}${buildPersonaQuery(recentIds)}`, { replace: true });
    }

    setPersonaResolved(true);
  }, [
    convId,
    conversations,
    isInitializing,
    navigate,
    personaResolved,
    searchParams,
    setSelectedPersonaIds,
    setSelectedPersonaSilent,
    personas,
  ]);

  const loadConversationSession = async (conversationId: string) => {
    const conversation = conversations.find((item) => item.id === conversationId);
    setLoadingConversation(true);
    setConversationError(null);
    loadedConversationIdRef.current = conversationId;

    try {
      const personaIds = conversation?.personaIds
        ?? (conversation?.personaId ? [conversation.personaId] : []);

      if (personaIds.length > 0) {
        setSelectedPersonaIds(personaIds);
      }

      const messages = await fetchConversationMessages(queryClient, conversationId);
      const chatMessages = toChatMessages(messages);
      loadChatMessages(chatMessages, conversationId, conversation?.title, personaIds);
      setActiveConversationId(conversationId);

      if (conversation) {
        setInterviewStyle(resolveConversationStyleForTrack(conversation, getPersonaSegment));
      }

      navigate(`${ROUTES.PERSONA_CHAT}/${conversationId}${buildPersonaQuery(personaIds)}`, {
        replace: true,
      });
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
    if (!personas.some((p) => p.id === id)) return;

    setConversationError(null);
    setActiveConversationId(null);
    loadedConversationIdRef.current = null;

    if (options?.clearMessages !== false) {
      setSelectedPersonaIds([id]);
    } else {
      setSelectedPersonaSilent(id);
    }

    const style = segmentToInterviewStyle(personas.find((p) => p.id === id)?.traits?.segment);
    if (style) setInterviewStyle(style);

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

        const personaIds = deletedConversation?.personaIds
          ?? (deletedConversation?.personaId ? [deletedConversation.personaId] : selectedPersonaIds);
        navigate(
          personaIds.length > 0
            ? `${ROUTES.PERSONA_CHAT}${buildPersonaQuery(personaIds)}`
            : ROUTES.PERSONA_CHAT,
          { replace: true },
        );
      }
    } catch (e) {
      setConversationError(getErrorMessage(e, 'Failed to delete the conversation.'));
    }
  };

  const handleTrackSelect = (personaIds: string[], style: InterviewStyle) => {
    if (!isValidPersonaIds(personaIds)) return;

    setConversationError(null);
    setInterviewStyle(style);
    setSelectedPersonaIds(personaIds);
    clearMessages();
    setActiveConversationId(null);
    loadedConversationIdRef.current = null;
    navigate(`${ROUTES.PERSONA_CHAT}${buildPersonaQuery(personaIds)}`, { replace: true });
  };

  const handleNewConversation = (style: InterviewStyle, personaIds: string[]) => {
    if (!isValidPersonaIds(personaIds)) return;

    setConversationError(null);
    startDraftConversation(personaIds, style);
    setActiveConversationId(null);
    loadedConversationIdRef.current = null;
    navigate(`${ROUTES.PERSONA_CHAT}${buildPersonaQuery(personaIds)}`, { replace: true });
  };

  return {
    personas,
    conversations,
    selectedPersonaIds,
    interviewStyle,
    activePersona,
    activePersonas,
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
