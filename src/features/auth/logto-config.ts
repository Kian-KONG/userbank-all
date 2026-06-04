import { UserScope, type LogtoConfig } from '@logto/react';

export const logtoResource = import.meta.env.VITE_LOGTO_RESOURCE?.trim();

export const logtoConfig: LogtoConfig = {
  endpoint: import.meta.env.VITE_LOGTO_ENDPOINT ?? 'http://localhost:3001',
  appId: import.meta.env.VITE_LOGTO_APP_ID ?? 'logto-app-id',
  scopes: [UserScope.Email],
  ...(logtoResource ? { resources: [logtoResource] } : {}),
};

export function getRedirectUri() {
  return import.meta.env.VITE_LOGTO_REDIRECT ?? `${window.location.origin}/callback`;
}

export function getPostLogoutRedirectUri() {
  return import.meta.env.VITE_LOGTO_POST_LOGOUT_REDIRECT ?? window.location.origin;
}