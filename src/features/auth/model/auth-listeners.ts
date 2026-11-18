import { createListenerMiddleware } from '@reduxjs/toolkit';
import { api } from '@/app/api';
import { chatReset } from '@/features/chat/model/chat-slice';
import { cancelActiveStream } from '@/features/chat/model/chat-runtime';
import { clearLastPersona } from '@/features/chat/model/last-persona';
import { clearAllChatModelLabConfigs } from '@/lib/chat-model-lab';
import { clearComposerChatModels } from '@/lib/chat-models';
import { clearConversationStyles } from '@/lib/interview-style';
import { clearSelectedOrganizations } from '@/features/auth/selected-org-storage';
import { clearPersistedOrgLists } from '@/features/auth/org-list-storage';
import { STALE_SESSION_MS, SIGN_OUT_WATCHDOG_MS, type AuthState } from './types';
import { classifyAuthSession } from './select-auth-view';
import { logtoObserved, logoutStarted, signedIn, signingOutReset, staleClockElapsed } from './auth-slice';
import { hydrateApiToken, loadProfile } from './auth-thunks';

type AuthRoot = { auth: AuthState };

export const authListener = createListenerMiddleware();

authListener.startListening({
  actionCreator: logtoObserved,
  effect: async (action, listenerApi) => {
    const auth = (listenerApi.getState() as AuthRoot).auth;
    if (action.payload.phase !== 'authenticated') {
      return;
    }
    if (auth.sessionPhase === 'signing-out') {
      return;
    }
    listenerApi.dispatch(signedIn());
    if (!auth.profile) {
      listenerApi.dispatch(loadProfile());
    }
    if (auth.apiTokenPhase === 'ready' || auth.apiTokenPhase === 'hydrating') {
      return;
    }
    listenerApi.dispatch(hydrateApiToken({ force: false }));
  },
});

authListener.startListening({
  predicate: (_action, currentState) =>
    classifyAuthSession((currentState as AuthRoot).auth) === 'restoring',
  effect: async (_action, listenerApi) => {
    const leftRestoring = await listenerApi.condition(
      (_next, state) => classifyAuthSession((state as AuthRoot).auth) !== 'restoring',
      STALE_SESSION_MS,
    );
    if (!leftRestoring) {
      listenerApi.dispatch(staleClockElapsed(Date.now()));
    }
  },
});

authListener.startListening({
  actionCreator: logoutStarted,
  effect: async (_action, listenerApi) => {
    cancelActiveStream();
    listenerApi.dispatch(chatReset());
    listenerApi.dispatch(api.util.resetApiState());
    // Per-account browser state must not leak into the next signed-in account.
    clearAllChatModelLabConfigs();
    clearComposerChatModels();
    clearSelectedOrganizations();
    clearPersistedOrgLists();
    clearLastPersona();
    clearConversationStyles();
    const finished = await listenerApi.condition(
      (_next, state) => (state as AuthRoot).auth.sessionPhase !== 'signing-out',
      SIGN_OUT_WATCHDOG_MS,
    );
    if (!finished) {
      listenerApi.dispatch(signingOutReset());
    }
  },
});
