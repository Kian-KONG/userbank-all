import { configureStore } from '@reduxjs/toolkit';
import { authListener } from '@/features/auth/model/auth-listeners';
import { authReducer } from '@/features/auth/model/auth-slice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: ['auth/logout/fulfilled', 'auth/logout/pending'],
      },
    }).prepend(authListener.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
