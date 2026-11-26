import { classifyAuthSession, selectAuthViewFromState } from './select-auth-view';
import type { RootState } from '@/app/store';
import type { AuthView } from './types';

export const selectAuthView = (root: RootState): AuthView => selectAuthViewFromState(root.auth);
export const selectAuthKind = (root: RootState) => classifyAuthSession(root.auth);
export const selectOrganizationId = (root: RootState) => root.auth.organizationId;
export const selectAvailableOrganizations = (root: RootState) => root.auth.availableOrganizations;
export const selectApiTokenPhase = (root: RootState) => root.auth.apiTokenPhase;
export const selectProfile = (root: RootState) => root.auth.profile;
export const selectLogtoError = (root: RootState) => root.auth.logtoError;
export const selectApiTokenFailReason = (root: RootState) => root.auth.apiTokenFailReason;
export const selectIsAuthenticated = (root: RootState) =>
  root.auth.logtoPhase === 'authenticated' || root.auth.sessionPhase === 'active';
