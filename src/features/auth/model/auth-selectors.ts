import { classifyAuthSession, selectAuthViewFromState } from './select-auth-view';
import type { RootState } from '@/app/store';
import type { AuthView } from './types';

export const selectAuthState = (root: RootState) => root.auth;
export const selectAuthView = (root: RootState): AuthView => selectAuthViewFromState(root.auth);
export const selectAuthKind = (root: RootState) => classifyAuthSession(root.auth);
export const selectApiToken = (root: RootState) => root.auth.apiToken;
export const selectOrganizationId = (root: RootState) => root.auth.organizationId;
export const selectProfile = (root: RootState) => root.auth.profile;
export const selectLogtoError = (root: RootState) => root.auth.logtoError;
export const selectApiTokenFailReason = (root: RootState) => root.auth.apiTokenFailReason;
export const selectIsAuthenticated = (root: RootState) =>
  root.auth.logtoPhase === 'authenticated' || root.auth.sessionPhase === 'active';
export const selectIsSigningOut = (root: RootState) => root.auth.sessionPhase === 'signing-out';
