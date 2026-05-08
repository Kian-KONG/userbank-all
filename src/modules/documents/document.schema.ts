export const uploadResponseSchema = {
  type: 'object',
  properties: {
    taskId: { type: 'string' },
    message: { type: 'string' },
  },
} as const;

export const statusResponseSchema = {
  type: 'object',
  properties: {
    taskId: { type: 'string' },
    status: { type: 'string' },
    filename: { type: 'string' },
    chunksCount: { type: 'integer' },
    errorMessage: { type: 'string' },
    createdAt: { type: 'string' },
  },
} as const;
