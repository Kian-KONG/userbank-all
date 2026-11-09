import { configureStore } from '@reduxjs/toolkit';
import { api } from '@/app/api';
import { attachAuthStore } from '@/features/auth/fetch-with-auth';
import { authListener } from '@/features/auth/model/auth-listeners';
import { authReducer } from '@/features/auth/model/auth-slice';
import { chatListener } from '@/features/chat/model/chat-listeners';
import { chatReducer } from '@/features/chat/model/chat-slice';
import { sidebarListener } from '@/features/sidebar/model/sidebar-listeners';
import { sidebarReducer } from '@/features/sidebar/model/sidebar-slice';
import { startThemeSystemSync, themeListener } from '@/features/theme/model/theme-listeners';
import { themeReducer } from '@/features/theme/model/theme-slice';

export const store = configureStore({
  reducer: {
    api: api.reducer,
    auth: authReducer,
    chat: chatReducer,
    theme: themeReducer,
    sidebar: sidebarReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: ['auth/logout/fulfilled', 'auth/logout/pending'],
        ignoredPaths: ['api'],
        ignoredActionPaths: ['meta.arg.originalArgs', 'meta.baseQueryMeta'],
      },
    })
      .concat(api.middleware)
      .prepend(authListener.middleware)
      .prepend(chatListener.middleware)
      .prepend(themeListener.middleware)
      .prepend(sidebarListener.middleware),
});

attachAuthStore(store);
startThemeSystemSync(store.dispatch);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
