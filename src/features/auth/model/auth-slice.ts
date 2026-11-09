import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import {
  initialAuthState,
  type ApiTokenFailReason,
  type LogtoPhase,
  type OrgMembership,
  type RouteKind,
  type UserProfile,
} from './types';

export const authSlice = createSlice({
  name: 'auth',
  initialState: initialAuthState,
  reducers: {
    locationObserved: (
      state,
      action: PayloadAction<{
        routeKind: RouteKind;
        hasCallbackParams: boolean;
        hasPersistedSession: boolean;
        nowMs: number;
      }>,
    ) => {
      state.routeKind = action.payload.routeKind;
      state.hasCallbackParams = action.payload.hasCallbackParams;
      state.hasPersistedSession = action.payload.hasPersistedSession;
      state.nowMs = action.payload.nowMs;
    },
    logtoObserved: (
      state,
      action: PayloadAction<{ phase: Exclude<LogtoPhase, 'unknown'>; error: string | null; nowMs: number }>,
    ) => {
      if (state.sessionPhase === 'signing-out') {
        return;
      }
      state.logtoPhase = action.payload.phase;
      state.logtoError = action.payload.error;
      state.nowMs = action.payload.nowMs;
      if (action.payload.phase === 'authenticated') {
        state.signInPhase = 'idle';
        state.staleStartedAt = null;
        return;
      }
      const restoring =
        state.hasPersistedSession || state.sessionPhase === 'active';
      if (restoring && state.staleStartedAt === null) {
        state.staleStartedAt = action.payload.nowMs;
      }
      if (!restoring) {
        state.staleStartedAt = null;
      }
    },
    signInRequested: (state) => {
      if (state.logtoPhase === 'authenticated') {
        return;
      }
      state.signInPhase = 'redirecting';
    },
    signInReleased: (state) => {
      state.signInPhase = 'idle';
    },
    signedIn: (state) => {
      state.sessionPhase = 'active';
      state.staleStartedAt = null;
    },
    sessionApplied: (
      state,
      action: PayloadAction<{ token: string | null; organizationId?: string | null }>,
    ) => {
      const token = action.payload.token;
      state.apiToken = token;
      state.apiTokenFailReason = null;
      if (!token) {
        state.apiTokenPhase = 'idle';
        state.organizationId = null;
        state.availableOrganizations = [];
        state.sessionPhase = 'idle';
        state.profile = null;
        return;
      }
      state.apiTokenPhase = 'ready';
      state.sessionPhase = 'active';
      state.organizationId = action.payload.organizationId ?? state.organizationId;
    },
    profileSet: (state, action: PayloadAction<UserProfile | null>) => {
      state.profile = action.payload;
    },
    organizationsSet: (state, action: PayloadAction<OrgMembership[]>) => {
      state.availableOrganizations = action.payload;
    },
    apiTokenHydrateStarted: (state) => {
      // Keep the app mounted if a token is already live. A second hydrate
      // (session refetch / setActive) must not flash the loading screen.
      if (state.apiTokenPhase === 'ready' && state.apiToken) {
        return;
      }
      state.apiTokenPhase = 'hydrating';
    },
    apiTokenHydrateSucceeded: (
      state,
      action: PayloadAction<{ token: string; organizationId: string | null }>,
    ) => {
      state.apiToken = action.payload.token;
      state.apiTokenPhase = 'ready';
      state.apiTokenFailReason = null;
      state.sessionPhase = 'active';
      if (action.payload.organizationId) {
        state.organizationId = action.payload.organizationId;
      }
    },
    apiTokenHydrateFailed: (state, action: PayloadAction<ApiTokenFailReason>) => {
      state.apiTokenPhase = 'unavailable';
      state.apiTokenFailReason = action.payload;
    },
    logoutStarted: (state) => {
      state.sessionPhase = 'signing-out';
      state.apiToken = null;
      state.apiTokenPhase = 'idle';
      state.apiTokenFailReason = null;
      state.organizationId = null;
      state.availableOrganizations = [];
      state.profile = null;
      state.signInPhase = 'idle';
      state.logtoPhase = 'anonymous';
      state.logtoError = null;
      state.hasPersistedSession = false;
      state.staleStartedAt = null;
    },
    signingOutReset: (state) => {
      if (state.sessionPhase === 'signing-out') {
        state.sessionPhase = 'idle';
      }
    },
    staleClockElapsed: (state, action: PayloadAction<number>) => {
      state.nowMs = action.payload;
    },
  },
});

export const {
  locationObserved,
  logtoObserved,
  signInRequested,
  signInReleased,
  signedIn,
  sessionApplied,
  profileSet,
  organizationsSet,
  apiTokenHydrateStarted,
  apiTokenHydrateSucceeded,
  apiTokenHydrateFailed,
  logoutStarted,
  signingOutReset,
  staleClockElapsed,
} = authSlice.actions;

export const authReducer = authSlice.reducer;
