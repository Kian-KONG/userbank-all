import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query/react';
import { preferLatestDocumentByFilename } from '@/lib/knowledge-document';
import { apiClient } from '@/services/api-client';
import { knowledgeClient } from '@/services/knowledge-client';
import { meClient, type OrgMember } from '@/services/me-client';
import { personaClient } from '@/services/persona-client';
import { productProjectClient } from '@/services/product-project-client';
import type { Conversation, ConversationMessage } from '@/types/chat';
import type {
  KnowledgeAuditEventsResponse,
    KnowledgeDocument,
    KnowledgeDocumentDetail,
    KnowledgeDocumentRetryResponse,
    KnowledgeSourceType,
} from '@/types/knowledge';
import type { MeResponse } from '@/types/org';
import type {
  CreatePersonaRequest,
  Persona,
  PersonaDocument,
  UpdatePersonaRequest,
} from '@/types/persona';
import type {
  CreateProjectRequest,
  CsvUploadResponse,
  ProductProject,
  TestResponse,
} from '@/types/product-project';

async function run<T>(fn: () => Promise<T>): Promise<{ data: T } | { error: unknown }> {
  try {
    return { data: await fn() };
  } catch (error) {
    return { error };
  }
}

function orgIdFromState(state: unknown): string {
  return (state as { auth: { organizationId: string | null } }).auth.organizationId ?? 'anonymous';
}

export const api = createApi({
  reducerPath: 'api',
  baseQuery: fakeBaseQuery<unknown>(),
  keepUnusedDataFor: 60,
  refetchOnFocus: false,
  refetchOnReconnect: false,
  refetchOnMountOrArgChange: 30,
  tagTypes: [
    'Conversations',
    'ConversationMessages',
    'Personas',
    'PersonaDocuments',
    'ProductProjects',
    'ProductProject',
    'KnowledgeDocuments',
    'KnowledgeDocument',
    'KnowledgeAudit',
    'OrgFeatures',
    'OrgUsers',
    'UserOrgList',
  ],
  endpoints: (builder) => ({
    listConversations: builder.query<Conversation[], string>({
      queryFn: () => run(() => apiClient.listConversations()),
      providesTags: (_result, _error, orgId) => [{ type: 'Conversations', id: orgId }],
    }),

    getConversationMessages: builder.query<ConversationMessage[], { orgId: string; id: string }>({
      queryFn: ({ id }, api) => run(() => apiClient.getConversationMessages(id, api.signal)),
      providesTags: (_result, _error, arg) => [{ type: 'ConversationMessages', id: arg.id }],
    }),

    deleteConversation: builder.mutation<void, string>({
      queryFn: (id) => run(() => apiClient.deleteConversation(id)),
      async onQueryStarted(id, { dispatch, getState, queryFulfilled }) {
        try {
          await queryFulfilled;
        } catch {
          return;
        }
        const orgId = orgIdFromState(getState());
        dispatch(api.util.updateQueryData('listConversations', orgId, (draft) => {
          const index = draft.findIndex((item) => item.id === id);
          if (index >= 0) draft.splice(index, 1);
        }));
      },
      invalidatesTags: (_result, _error, id) => [{ type: 'ConversationMessages', id }],
    }),

    listPersonas: builder.query<Persona[], string>({
      queryFn: () => run(async () => (await personaClient.list()).personas),
      providesTags: (_result, _error, orgId) => [{ type: 'Personas', id: orgId }],
    }),

    createPersona: builder.mutation<Persona, CreatePersonaRequest>({
      queryFn: (request) => run(() => personaClient.create(request)),
      async onQueryStarted(_request, { dispatch, getState, queryFulfilled }) {
        try {
          const persona = await queryFulfilled.then((result) => result.data);
          dispatch(api.util.updateQueryData('listPersonas', orgIdFromState(getState()), (draft) => {
            draft.push(persona);
          }));
        } catch {
          // Keep the list unchanged when create fails.
        }
      },
    }),

    updatePersona: builder.mutation<Persona, { id: string; request: UpdatePersonaRequest }>({
      queryFn: ({ id, request }) => run(() => personaClient.update(id, request)),
      async onQueryStarted(_arg, { dispatch, getState, queryFulfilled }) {
        try {
          const persona = await queryFulfilled.then((result) => result.data);
          dispatch(api.util.updateQueryData('listPersonas', orgIdFromState(getState()), (draft) => {
            const index = draft.findIndex((item) => item.id === persona.id);
            if (index >= 0) draft[index] = persona;
          }));
        } catch {
          // Keep the list unchanged when update fails.
        }
      },
    }),

    deletePersona: builder.mutation<void, string>({
      queryFn: (id) => run(() => personaClient.delete(id)),
      async onQueryStarted(id, { dispatch, getState, queryFulfilled }) {
        try {
          await queryFulfilled;
        } catch {
          return;
        }
        dispatch(api.util.updateQueryData('listPersonas', orgIdFromState(getState()), (draft) => {
          const index = draft.findIndex((item) => item.id === id);
          if (index >= 0) draft.splice(index, 1);
        }));
      },
    }),

    generatePersonaPrompt: builder.mutation<
      { name: string; description: string; systemPrompt: string },
      { description: string; existingPrompt?: string }
    >({
      queryFn: ({ description, existingPrompt }) =>
        run(() => personaClient.generatePrompt(description, existingPrompt)),
    }),

    generatePersonaProfile: builder.mutation<
      { profile: Record<string, unknown>; avatar?: string },
      { generatorId: string; input: string }
    >({
      queryFn: ({ generatorId, input }) => run(() => personaClient.generateProfile(generatorId, input)),
    }),

    uploadPersonaAvatar: builder.mutation<{ avatar: string; url?: string }, { personaId: string; file: File }>({
      queryFn: ({ personaId, file }) => run(() => personaClient.uploadAvatar(personaId, file)),
      async onQueryStarted({ personaId }, { dispatch, getState, queryFulfilled }) {
        try {
          const result = await queryFulfilled.then((value) => value.data);
          dispatch(api.util.updateQueryData('listPersonas', orgIdFromState(getState()), (draft) => {
            const item = draft.find((persona) => persona.id === personaId);
            if (item) item.avatar = result.avatar;
          }));
        } catch {
          // Keep the existing avatar when upload fails.
        }
      },
    }),

    listPersonaDocuments: builder.query<PersonaDocument[], { orgId: string; personaId: string }>({
      queryFn: ({ personaId }) => run(() => apiClient.listPersonaDocuments(personaId)),
      providesTags: (_result, _error, arg) => [{ type: 'PersonaDocuments', id: arg.personaId }],
    }),

    uploadPersonaDocument: builder.mutation<
      PersonaDocument,
      { personaId: string; file: File; onProgress?: (pct: number) => void }
    >({
      queryFn: ({ personaId, file, onProgress }) =>
        run(() => apiClient.uploadPersonaDocument(personaId, file, onProgress)),
      async onQueryStarted({ personaId }, { dispatch, getState, queryFulfilled }) {
        try {
          const document = await queryFulfilled.then((result) => result.data);
          dispatch(api.util.updateQueryData(
            'listPersonaDocuments',
            { orgId: orgIdFromState(getState()), personaId },
            (draft) => {
              draft.push(document);
            },
          ));
        } catch {
          // Keep the existing documents when upload fails.
        }
      },
    }),

    deletePersonaDocument: builder.mutation<void, { personaId: string; docId: string }>({
      queryFn: ({ personaId, docId }) => run(() => apiClient.deletePersonaDocument(personaId, docId)),
      async onQueryStarted({ personaId, docId }, { dispatch, getState, queryFulfilled }) {
        try {
          await queryFulfilled;
        } catch {
          return;
        }
        dispatch(api.util.updateQueryData(
          'listPersonaDocuments',
          { orgId: orgIdFromState(getState()), personaId },
          (draft) => {
            const index = draft.findIndex((item) => item.id === docId);
            if (index >= 0) draft.splice(index, 1);
          },
        ));
      },
    }),

    listProductProjects: builder.query<ProductProject[], string>({
      queryFn: () => run(() => productProjectClient.list()),
      providesTags: (_result, _error, orgId) => [{ type: 'ProductProjects', id: orgId }],
    }),

    getProductProject: builder.query<ProductProject, { orgId: string; id: string }>({
      queryFn: ({ id }) => run(() => productProjectClient.get(id)),
      providesTags: (_result, _error, arg) => [{ type: 'ProductProject', id: arg.id }],
    }),

    createProductProject: builder.mutation<ProductProject, CreateProjectRequest>({
      queryFn: (input) => run(() => productProjectClient.create(input)),
      async onQueryStarted(_input, { dispatch, getState, queryFulfilled }) {
        try {
          const project = await queryFulfilled.then((result) => result.data);
          syncProductProject(dispatch, getState, project);
        } catch {
          // Keep product caches unchanged when create fails.
        }
      },
    }),

    updateProductProject: builder.mutation<
      ProductProject,
      { id: string; input: Partial<CreateProjectRequest> }
    >({
      queryFn: ({ id, input }) => run(() => productProjectClient.update(id, input)),
      async onQueryStarted(_arg, { dispatch, getState, queryFulfilled }) {
        try {
          const project = await queryFulfilled.then((result) => result.data);
          syncProductProject(dispatch, getState, project);
        } catch {
          // Keep product caches unchanged when update fails.
        }
      },
    }),

    deleteProductProject: builder.mutation<void, string>({
      queryFn: (id) => run(() => productProjectClient.remove(id)),
      async onQueryStarted(id, { dispatch, getState, queryFulfilled }) {
        try {
          await queryFulfilled;
        } catch {
          return;
        }
        const orgId = orgIdFromState(getState());
        dispatch(api.util.updateQueryData('listProductProjects', orgId, (draft) => {
          const index = draft.findIndex((item) => item.id === id);
          if (index >= 0) draft.splice(index, 1);
        }));
      },
      invalidatesTags: (_result, _error, id) => [{ type: 'ProductProject', id }],
    }),

    runProductProjectTest: builder.mutation<TestResponse, { id: string; personaIds?: string[] }>({
      queryFn: ({ id, personaIds }) => run(() => productProjectClient.test(id, personaIds)),
      async onQueryStarted({ id, personaIds }, { dispatch, getState, queryFulfilled }) {
        try {
          const result = await queryFulfilled.then((value) => value.data);
          const orgId = orgIdFromState(getState());
          const current = api.endpoints.getProductProject.select({ orgId, id })(getState() as never).data;
          if (!current) return;
          syncProductProject(dispatch, getState, {
            ...current,
            personaIds: personaIds ?? current.personaIds,
            evaluation: result.evaluation,
            evaluations: result.evaluations ?? null,
            status: 'tested',
          });
        } catch {
          // Keep the project unchanged when the test fails.
        }
      },
    }),

    uploadProductCsv: builder.mutation<CsvUploadResponse, File>({
      queryFn: (file) => run(() => productProjectClient.uploadCsv(file)),
    }),

    listAllKnowledgeDocuments: builder.query<KnowledgeDocument[], string>({
      queryFn: () => run(() => knowledgeClient.listDocuments()),
      providesTags: (_result, _error, orgId) => [
        { type: 'KnowledgeDocuments', id: orgId },
        { type: 'KnowledgeDocuments', id: `${orgId}-all` },
      ],
    }),

    listVisibleKnowledgeDocuments: builder.query<KnowledgeDocument[], string>({
      queryFn: () => run(async () => preferLatestDocumentByFilename(await knowledgeClient.listDocuments())),
      providesTags: (_result, _error, orgId) => [
        { type: 'KnowledgeDocuments', id: orgId },
        { type: 'KnowledgeDocuments', id: `${orgId}-visible` },
      ],
    }),

    listKnowledgeDocumentsBySource: builder.query<
      KnowledgeDocument[],
      { orgId: string; sourceType: KnowledgeSourceType }
    >({
      queryFn: ({ sourceType }) => run(async () => {
        const all = await knowledgeClient.listDocuments();
        return preferLatestDocumentByFilename(all.filter((doc) => doc.sourceType === sourceType));
      }),
      providesTags: (_result, _error, arg) => [
        { type: 'KnowledgeDocuments', id: arg.orgId },
        { type: 'KnowledgeDocuments', id: `${arg.orgId}-${arg.sourceType}` },
      ],
    }),

    getKnowledgeDocument: builder.query<KnowledgeDocumentDetail, string>({
      queryFn: (id) => run(() => knowledgeClient.getDocument(id)),
      providesTags: (_result, _error, id) => [{ type: 'KnowledgeDocument', id }],
    }),

    deleteKnowledgeDocument: builder.mutation<void, string>({
      queryFn: (id) => run(() => knowledgeClient.deleteDocument(id)),
      invalidatesTags: (_result, _error, id) => [
        'KnowledgeDocuments',
        { type: 'KnowledgeDocument', id },
      ],
    }),

    cancelKnowledgeDocument: builder.mutation<{ taskId: string; status: string; message: string }, string>({
      queryFn: (id) => run(() => knowledgeClient.cancelDocument(id)),
      invalidatesTags: (_result, _error, id) => [
        'KnowledgeDocuments',
        { type: 'KnowledgeDocument', id },
      ],
    }),

    retryKnowledgeDocument: builder.mutation<KnowledgeDocumentRetryResponse, string>({
      queryFn: (id) => run(() => knowledgeClient.retryDocument(id)),
      invalidatesTags: (_result, _error, id) => [
        'KnowledgeDocuments',
        { type: 'KnowledgeDocument', id },
      ],
    }),

    listKnowledgeAuditEvents: builder.query<KnowledgeAuditEventsResponse, string>({
      queryFn: () => run(() => knowledgeClient.listAuditEvents({ limit: 100 })),
      providesTags: (_result, _error, orgId) => [{ type: 'KnowledgeAudit', id: orgId }],
      keepUnusedDataFor: 15,
    }),

    getOrgFeatures: builder.query<MeResponse, string>({
      queryFn: () => run(() => meClient.getMe()),
      providesTags: (_result, _error, orgId) => [{ type: 'OrgFeatures', id: orgId }],
      keepUnusedDataFor: 300,
    }),

    listUserOrganizations: builder.query<Array<{ id: string; name: string | null }>, string>({
      queryFn: () => run(() => meClient.listOrganizations()),
      providesTags: (_result, _error, sub) => [{ type: 'UserOrgList', id: sub }],
    }),

    listOrgUsers: builder.query<OrgMember[], string>({
      queryFn: () => run(() => meClient.listOrgUsers()),
      providesTags: (_result, _error, orgId) => [{ type: 'OrgUsers', id: orgId }],
    }),
  }),
});

function syncProductProject(
  dispatch: (action: unknown) => unknown,
  getState: () => unknown,
  project: ProductProject,
) {
  const orgId = orgIdFromState(getState());
  dispatch(api.util.upsertQueryData('getProductProject', { orgId, id: project.id }, project));
  dispatch(api.util.updateQueryData('listProductProjects', orgId, (draft) => {
    const index = draft.findIndex((item) => item.id === project.id);
    if (index >= 0) {
      draft[index] = project;
      return;
    }
    draft.push(project);
  }));
}
