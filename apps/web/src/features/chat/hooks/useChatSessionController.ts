import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  fetchConversationMessages,
  selectCachedConversationMessages,
  useConversationsQuery,
  useDeleteConversationMutation,
} from '@/features/chat/hooks/useConversationQueries';
import { usePersonasQuery } from '@/features/persona/hooks/usePersonaQueries';
import { store } from '@/app/store';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { ROUTES } from '@/constants';
import { getErrorMessage } from '@/lib/errors';
import { getLastPersonaId } from '@/features/chat/model/last-persona';
import {
  clearMessages,
  loadConversation,
  setSelectedPersonaIds,
  setSelectedPersonaIdsSilent,
  setSelectedPersonaSilent,
  setInterviewStyle,
  startDraftConversation,
} from '@/features/chat/model/chat-slice';
import {
  selectChatMessages,
  selectConversationId,
  selectDraftConversation,
  selectInterviewStyle,
  selectSelectedPersonaIds,
} from '@/features/chat/model/chat-selectors';
import {
  findLatestConversationForTrack,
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
      evidence: message.evidence ?? message.citations?.find((c) => c.evidence)?.evidence,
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

function readPersonaQueryKey(searchParams: URLSearchParams): string {
  return searchParams.get('personas') ?? searchParams.get('persona') ?? '';
}

export function useChatSessionController() {
  const navigate = useNavigate();
  const { convId } = useParams();
  const [searchParams] = useSearchParams();

  const personasQuery = usePersonasQuery();
  const conversationsQuery = useConversationsQuery();
  const deleteConversationMutation = useDeleteConversationMutation();

  const dispatch = useAppDispatch();
  const selectedPersonaIds = useAppSelector(selectSelectedPersonaIds);
  const interviewStyle = useAppSelector(selectInterviewStyle);

  const personas = personasQuery.data ?? [];
  const conversations = conversationsQuery.data ?? [];

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [defaultRouteResolved, setDefaultRouteResolved] = useState(false);
  const loadedConversationIdRef = useRef<string | null>(null);
  const pendingConversationIdRef = useRef<string | null>(null);
  const loadRequestSeqRef = useRef(0);
  const loadAbortControllerRef = useRef<AbortController | null>(null);
  const syncedPersonaQueryRef = useRef<string | null>(null);
  const shouldAutoLoadLatestRef = useRef(false);
  const chatMessages = useAppSelector(selectChatMessages);
  const chatConversationId = useAppSelector(selectConversationId);
  const draftConversation = useAppSelector(selectDraftConversation);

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

  const cancelInFlightConversationLoad = () => {
    loadRequestSeqRef.current += 1;
    if (loadAbortControllerRef.current) {
      loadAbortControllerRef.current.abort();
      loadAbortControllerRef.current = null;
    }
  };

  useEffect(() => {
    if (personas.length === 0 || selectedPersonaIds.length === 0) return;
    const validIds = selectedPersonaIds.filter((id) => personas.some((p) => p.id === id));
    if (validIds.length === selectedPersonaIds.length) return;
    dispatch(setSelectedPersonaIdsSilent(validIds));
    if (validIds.length === 0) {
      dispatch(clearMessages());
      setActiveConversationId(null);
      loadedConversationIdRef.current = null;
      navigate(ROUTES.PERSONA_CHAT, { replace: true });
    }
  }, [dispatch, navigate, personas, selectedPersonaIds]);

  useEffect(() => {
    if (!chatConversationId || convId === chatConversationId || selectedPersonaIds.length === 0) return;

    loadedConversationIdRef.current = chatConversationId;
    setActiveConversationId(chatConversationId);
    navigate(`${ROUTES.PERSONA_CHAT}/${chatConversationId}${buildPersonaQuery(selectedPersonaIds)}`, {
      replace: true,
    });
  }, [chatConversationId, convId, navigate, selectedPersonaIds]);

  useEffect(() => {
    if (isInitializing || convId) return;

    const personaQuery = readPersonaQueryKey(searchParams);
    const urlIds = parsePersonaIdsFromSearch(searchParams);

    if (urlIds.length > 0 && isValidPersonaIds(urlIds)) {
      if (personaQuery !== syncedPersonaQueryRef.current) {
        syncedPersonaQueryRef.current = personaQuery;
        const activeDraft = store.getState().chat.draftConversation;
        if (activeDraft) {
          shouldAutoLoadLatestRef.current = false;
          dispatch(setSelectedPersonaIdsSilent(urlIds));
          dispatch(setInterviewStyle(activeDraft.style));
        } else {
          shouldAutoLoadLatestRef.current = true;
          dispatch(setSelectedPersonaIds(urlIds));
          const style = styleForPersonaIds(urlIds);
          if (style) dispatch(setInterviewStyle(style));
        }
        setActiveConversationId(null);
        loadedConversationIdRef.current = null;
      }
      return;
    }

    if (defaultRouteResolved) return;

    const lastPersonaId = getLastPersonaId();
    if (lastPersonaId && personas.some((p) => p.id === lastPersonaId)) {
      syncedPersonaQueryRef.current = lastPersonaId;
      dispatch(setSelectedPersonaSilent(lastPersonaId));
      const style = styleForPersonaIds([lastPersonaId]);
      if (style) dispatch(setInterviewStyle(style));
      navigate(`${ROUTES.PERSONA_CHAT}?persona=${lastPersonaId}`, { replace: true });
      setDefaultRouteResolved(true);
      return;
    }

    const recentConversation = [...conversations]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];

    const recentIds = recentConversation?.personaIds
      ?? (recentConversation?.personaId ? [recentConversation.personaId] : []);

    if (recentIds.length > 0 && isValidPersonaIds(recentIds)) {
      syncedPersonaQueryRef.current = recentIds.length === 1
        ? recentIds[0]
        : recentIds.join(',');
      dispatch(setSelectedPersonaIds(recentIds));
      if (recentConversation) {
        dispatch(setInterviewStyle(resolveConversationStyleForTrack(recentConversation, getPersonaSegment)));
      } else {
        const style = styleForPersonaIds(recentIds);
        if (style) dispatch(setInterviewStyle(style));
      }
      navigate(`${ROUTES.PERSONA_CHAT}${buildPersonaQuery(recentIds)}`, { replace: true });
      setDefaultRouteResolved(true);
      return;
    }

    const firstPersona = personas.find((p) => p.source === 'seed') ?? personas[0];
    if (firstPersona) {
      const style = styleForPersonaIds([firstPersona.id]) ?? 'interview_b2b';
      syncedPersonaQueryRef.current = firstPersona.id;
      shouldAutoLoadLatestRef.current = false;
      dispatch(startDraftConversation({ personaIds: [firstPersona.id], style }));
      navigate(`${ROUTES.PERSONA_CHAT}?persona=${firstPersona.id}`, { replace: true });
    }

    setDefaultRouteResolved(true);
  }, [
    convId,
    dispatch,
    conversations,
    defaultRouteResolved,
    isInitializing,
    navigate,
    searchParams,
    personas,
  ]);

  const applyConversationSession = (
    conversationId: string,
    rawMessages: ConversationMessage[],
    conversation: (typeof conversations)[number] | undefined,
  ) => {
    const personaIds = conversation?.personaIds
      ?? (conversation?.personaId ? [conversation.personaId] : []);

    if (personaIds.length > 0) {
      syncedPersonaQueryRef.current = personaIds.length === 1
        ? personaIds[0]
        : personaIds.join(',');
      dispatch(setSelectedPersonaIdsSilent(personaIds));
    }

    navigate(`${ROUTES.PERSONA_CHAT}/${conversationId}${buildPersonaQuery(personaIds)}`, {
      replace: true,
    });

    dispatch(loadConversation({
      messages: toChatMessages(rawMessages),
      conversationId,
      title: conversation?.title,
      personaIds,
    }));
    setActiveConversationId(conversationId);
    loadedConversationIdRef.current = conversationId;

    if (conversation) {
      dispatch(setInterviewStyle(resolveConversationStyleForTrack(conversation, getPersonaSegment)));
    }
  };

  const loadConversationSession = async (conversationId: string) => {
    const current = store.getState().chat;
    if (current.conversationId === conversationId && current.messages.length > 0) {
      loadedConversationIdRef.current = conversationId;
      pendingConversationIdRef.current = conversationId;
      setActiveConversationId(conversationId);
      return;
    }

    const requestId = ++loadRequestSeqRef.current;

    if (loadAbortControllerRef.current) {
      loadAbortControllerRef.current.abort();
    }
    const loadAbortController = new AbortController();
    loadAbortControllerRef.current = loadAbortController;

    const conversation = conversations.find((item) => item.id === conversationId);
    setConversationError(null);
    pendingConversationIdRef.current = conversationId;
    setActiveConversationId(conversationId);
    loadedConversationIdRef.current = conversationId;

    const cachedMessages = selectCachedConversationMessages(conversationId);

    if (cachedMessages) {
      if (loadAbortControllerRef.current === loadAbortController) {
        loadAbortControllerRef.current = null;
      }
      applyConversationSession(conversationId, cachedMessages, conversation);
      return;
    }

    const personaIds = conversation?.personaIds
      ?? (conversation?.personaId ? [conversation.personaId] : []);
    setLoadingConversation(true);
    dispatch(loadConversation({
      messages: [],
      conversationId,
      title: conversation?.title,
      personaIds,
    }));

    try {
      const messages = await fetchConversationMessages(
        conversationId,
        loadAbortController.signal,
      );

      if (requestId !== loadRequestSeqRef.current) return;

      applyConversationSession(conversationId, messages, conversation);
    } catch (e) {
      if (requestId !== loadRequestSeqRef.current) return;
      if (loadAbortController.signal.aborted) return;

      loadedConversationIdRef.current = null;
      pendingConversationIdRef.current = null;
      setActiveConversationId(null);
      setConversationError(getErrorMessage(e, 'Failed to load the conversation.'));
      throw e;
    } finally {
      if (loadAbortControllerRef.current === loadAbortController) {
        loadAbortControllerRef.current = null;
      }
      if (requestId === loadRequestSeqRef.current) {
        setLoadingConversation(false);
      }
    }
  };

  useEffect(() => {
    if (isInitializing || convId || loadingConversation) return;
    if (!shouldAutoLoadLatestRef.current || draftConversation) return;

    const urlIds = parsePersonaIdsFromSearch(searchParams);
    if (urlIds.length === 0 || !isValidPersonaIds(urlIds)) return;
    if (chatConversationId || chatMessages.length > 0) return;

    const style = styleForPersonaIds(urlIds) ?? interviewStyle;
    const latest = findLatestConversationForTrack(
      conversations,
      urlIds,
      style,
      getPersonaSegment,
    );

    shouldAutoLoadLatestRef.current = false;
    if (latest) {
      if (loadedConversationIdRef.current === latest.id) return;
      void loadConversationSession(latest.id).catch(() => undefined);
      return;
    }

    dispatch(startDraftConversation({ personaIds: urlIds, style }));
  }, [
    chatConversationId,
    chatMessages.length,
    convId,
    conversations,
    dispatch,
    draftConversation,
    interviewStyle,
    isInitializing,
    loadingConversation,
    personas,
    searchParams,
  ]);

  useEffect(() => {
    if (pendingConversationIdRef.current && convId === pendingConversationIdRef.current) {
      pendingConversationIdRef.current = null;
    }
  }, [convId]);

  useEffect(() => {
    if (isInitializing || loadingConversation || !convId) return;
    if (loadedConversationIdRef.current === convId) return;
    if (pendingConversationIdRef.current && pendingConversationIdRef.current !== convId) {
      return;
    }

    const chat = store.getState().chat;
    if (chat.conversationId === convId && chat.messages.length > 0) {
      loadedConversationIdRef.current = convId;
      setActiveConversationId(convId);
      return;
    }

    void loadConversationSession(convId).catch(() => undefined);
  }, [convId, isInitializing, loadingConversation]);

  const handleSelectPersona = (id: string, options?: { clearMessages?: boolean }) => {
    if (!personas.some((p) => p.id === id)) return;

    setConversationError(null);
    setActiveConversationId(null);
    loadedConversationIdRef.current = null;
    syncedPersonaQueryRef.current = id;

    if (options?.clearMessages !== false) {
      dispatch(setSelectedPersonaIds([id]));
    } else {
      dispatch(setSelectedPersonaSilent(id));
    }

    const style = segmentToInterviewStyle(personas.find((p) => p.id === id)?.traits?.segment);
    if (style) dispatch(setInterviewStyle(style));
    shouldAutoLoadLatestRef.current = true;

    navigate(`${ROUTES.PERSONA_CHAT}?persona=${id}`, { replace: true });
  };

  const handleSelectConversation = async (id: string) => {
    if (activeConversationId === id) return;

    cancelInFlightConversationLoad();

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
        dispatch(clearMessages());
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

    cancelInFlightConversationLoad();
    setConversationError(null);
    dispatch(setInterviewStyle(style));
    dispatch(setSelectedPersonaIds(personaIds));
    dispatch(clearMessages());
    setActiveConversationId(null);
    loadedConversationIdRef.current = null;
    shouldAutoLoadLatestRef.current = true;
    syncedPersonaQueryRef.current = personaIds.length === 1
      ? personaIds[0]
      : personaIds.join(',');
    navigate(`${ROUTES.PERSONA_CHAT}${buildPersonaQuery(personaIds)}`, { replace: true });
  };

  const handleNewConversation = (style: InterviewStyle, personaIds: string[]) => {
    if (!isValidPersonaIds(personaIds)) return;

    cancelInFlightConversationLoad();
    setConversationError(null);
    shouldAutoLoadLatestRef.current = false;
    dispatch(startDraftConversation({ personaIds, style }));
    setActiveConversationId(null);
    loadedConversationIdRef.current = null;
    syncedPersonaQueryRef.current = personaIds.length === 1
      ? personaIds[0]
      : personaIds.join(',');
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
