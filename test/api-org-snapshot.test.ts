import assert from 'node:assert/strict';
import test from 'node:test';
import { configureStore } from '@reduxjs/toolkit';
import { api } from '../src/app/api.ts';
import { authReducer, apiTokenHydrateSucceeded } from '../src/features/auth/model/auth-slice.ts';
import { initialAuthState } from '../src/features/auth/model/types.ts';
import { personaClient } from '../src/services/persona-client.ts';
import type { Persona } from '../src/types/persona.ts';

function makeStore(orgId: string) {
  return configureStore({
    reducer: { api: api.reducer, auth: authReducer },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
        immutableCheck: false,
      }).concat(api.middleware),
    preloadedState: {
      auth: { ...initialAuthState, organizationId: orgId },
    },
  });
}

function persona(id: string, name: string): Persona {
  return {
    id,
    name,
    description: '',
    systemPrompt: '',
    newsEnabled: false,
    createdAt: 0,
    updatedAt: 0,
  } as Persona;
}

test('a mutation started in org A patches org A even if the org switches mid-flight', async () => {
  const store = makeStore('org-a');
  store.dispatch(api.util.upsertQueryData('listPersonas', 'org-a', [persona('p1', 'Existing')]));
  store.dispatch(api.util.upsertQueryData('listPersonas', 'org-b', [persona('p9', 'Other org')]));

  let resolveCreate!: (value: Persona) => void;
  const originalCreate = personaClient.create;
  personaClient.create = () => new Promise<Persona>((resolve) => {
    resolveCreate = resolve;
  });

  try {
    const pending = store.dispatch(api.endpoints.createPersona.initiate({
      name: 'New persona',
      systemPrompt: '',
    } as never));

    // The user switches organizations while the create request is in flight.
    store.dispatch(apiTokenHydrateSucceeded({ token: 'cookie', organizationId: 'org-b' }));
    assert.equal(store.getState().auth.organizationId, 'org-b');

    resolveCreate(persona('p2', 'New persona'));
    await pending;

    const orgA = api.endpoints.listPersonas.select('org-a')(store.getState()).data ?? [];
    const orgB = api.endpoints.listPersonas.select('org-b')(store.getState()).data ?? [];
    assert.deepEqual(orgA.map((p) => p.id), ['p1', 'p2']);
    assert.deepEqual(orgB.map((p) => p.id), ['p9']);
  } finally {
    personaClient.create = originalCreate;
    store.dispatch(api.util.resetApiState());
  }
});

test('a delete started in org A does not remove anything from org B after a switch', async () => {
  const store = makeStore('org-a');
  store.dispatch(api.util.upsertQueryData('listConversations', 'org-a', [{
    id: 'c1', title: 't', personaId: null, createdAt: '', updatedAt: '',
  }]));
  store.dispatch(api.util.upsertQueryData('listConversations', 'org-b', [{
    id: 'c1', title: 'same id different org', personaId: null, createdAt: '', updatedAt: '',
  }]));

  let resolveDelete!: () => void;
  const { apiClient } = await import('../src/services/api-client.ts');
  const originalDelete = apiClient.deleteConversation;
  apiClient.deleteConversation = () => new Promise<void>((resolve) => {
    resolveDelete = resolve;
  });

  try {
    const pending = store.dispatch(api.endpoints.deleteConversation.initiate('c1'));
    store.dispatch(apiTokenHydrateSucceeded({ token: 'cookie', organizationId: 'org-b' }));
    resolveDelete();
    await pending;

    const orgA = api.endpoints.listConversations.select('org-a')(store.getState()).data ?? [];
    const orgB = api.endpoints.listConversations.select('org-b')(store.getState()).data ?? [];
    assert.deepEqual(orgA.map((c) => c.id), []);
    assert.deepEqual(orgB.map((c) => c.id), ['c1']);
  } finally {
    apiClient.deleteConversation = originalDelete;
    store.dispatch(api.util.resetApiState());
  }
});