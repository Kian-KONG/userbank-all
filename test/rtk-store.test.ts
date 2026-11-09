import assert from 'node:assert/strict';
import test from 'node:test';
import { createListenerMiddleware } from '@reduxjs/toolkit';
import { configureStore } from '@reduxjs/toolkit';
import { authReducer, apiTokenHydrateStarted, logoutStarted } from '../src/features/auth/model/auth-slice.ts';
import { initialAuthState } from '../src/features/auth/model/types.ts';
import {
  chatReducer,
  chatReset,
  loadConversation,
  initialChatState,
} from '../src/features/chat/model/chat-slice.ts';
import { sidebarReducer, toggleSidebar } from '../src/features/sidebar/model/sidebar-slice.ts';
import { themeReducer, toggleColorMode } from '../src/features/theme/model/theme-slice.ts';

test('chatReset clears the conversation', () => {
  const populated = chatReducer(
    {
      ...initialChatState,
      conversationId: 'conv-1',
      conversationTitle: 'Hello',
      messages: [{ id: 'm1', role: 'user', content: 'hi', timestamp: 1 }],
    },
    chatReset(),
  );
  assert.equal(populated.conversationId, null);
  assert.equal(populated.messages.length, 0);
  assert.equal(populated.status, 'idle');
});

test('logoutStarted listener resets chat so the next account cannot see the previous thread', () => {
  const logoutResetsChat = createListenerMiddleware();
  logoutResetsChat.startListening({
    actionCreator: logoutStarted,
    effect: (_action, listenerApi) => {
      listenerApi.dispatch(chatReset());
    },
  });

  const store = configureStore({
    reducer: { auth: authReducer, chat: chatReducer },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().prepend(logoutResetsChat.middleware),
  });

  store.dispatch(loadConversation({
    messages: [{ id: 'm1', role: 'user', content: 'secret', timestamp: 1 }],
    conversationId: 'conv-1',
    title: 'Secret',
  }));
  assert.equal(store.getState().chat.conversationId, 'conv-1');

  store.dispatch(logoutStarted());
  assert.equal(store.getState().chat.conversationId, null);
  assert.equal(store.getState().chat.messages.length, 0);
  assert.equal(store.getState().auth.sessionPhase, 'signing-out');
});

test('theme toggle flips color mode', () => {
  const next = themeReducer({ colorMode: 'light', designTheme: 'concrete' }, toggleColorMode());
  assert.equal(next.colorMode, 'dark');
  assert.equal(next.designTheme, 'concrete');
});

test('sidebar toggle flips collapsed', () => {
  const next = sidebarReducer({ collapsed: false }, toggleSidebar());
  assert.equal(next.collapsed, true);
});

test('a second token hydrate does not drop a live session back to loading', () => {
  const ready = authReducer(
    {
      ...initialAuthState,
      apiToken: 'cookie',
      apiTokenPhase: 'ready',
      organizationId: 'org-1',
      logtoPhase: 'authenticated',
      sessionPhase: 'active',
    },
    apiTokenHydrateStarted(),
  );
  assert.equal(ready.apiTokenPhase, 'ready');
  assert.equal(ready.apiToken, 'cookie');
});
