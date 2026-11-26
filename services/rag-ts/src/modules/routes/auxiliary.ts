import type { FastifyPluginAsync } from 'fastify';

import { verifyRagSecret } from '../../core/auth.js';
import { BadRequestError, ExternalServiceError } from '../../core/errors.js';
import type { BuildAppOptions } from '../../core/types.js';
import { tableIngestSchema, tableQuerySchema, visionSchema, type TableIngestRequest, type TableQueryRequest, type VisionRequest } from '../schemas.js';

export function auxiliaryRoutes(options: BuildAppOptions): FastifyPluginAsync {
  const { config, deps } = options;
  return async (app) => {
    app.addHook('preHandler', async (request, reply) => {
      await verifyRagSecret(request, reply, config.ragInternalSecret);
    });

    app.post('/api/v1/vision/describe-pages', async (request) => {
      const body = visionSchema.parse(request.body) as VisionRequest;
      if (!body.pages.length) throw new BadRequestError('Empty pages');
      try {
        return { descriptions: await deps.vision.describePagesWithDowngrade(body.pages) };
      } catch {
        throw new ExternalServiceError('vision describe failed');
      }
    });

    app.post('/api/v1/tables/ingest', async (request) => {
      const body = tableIngestSchema.parse(request.body) as TableIngestRequest;
      if (!body.group_id || !body.document_id) throw new BadRequestError('group_id and document_id are required');
      try {
        const result = await deps.tables.ingest({
          groupId: body.group_id,
          documentId: body.document_id,
          rows: body.rows,
          catalog: body.catalog,
          ...(body.filename !== undefined ? { filename: body.filename } : {}),
          ...(body.table_kind !== undefined ? { tableKind: body.table_kind } : {}),
          ...(body.schema_text !== undefined ? { schemaText: body.schema_text } : {}),
          extraTables: body.extra_tables.map((extra) => ({
            rows: extra.rows,
            catalog: extra.catalog,
            ...(extra.table_kind !== undefined ? { table_kind: extra.table_kind } : {}),
            ...(extra.schema_text !== undefined ? { schema_text: extra.schema_text } : {}),
          })),
        });
        return { document_id: body.document_id, ...result };
      } catch (error) {
        if (error instanceof BadRequestError) throw error;
        throw new ExternalServiceError('table ingest failed');
      }
    });

    app.post('/api/v1/tables/query', async (request) => {
      const body = tableQuerySchema.parse(request.body) as TableQueryRequest;
      if (!body.group_id) throw new BadRequestError('group_id is required');
      if (!body.query.trim() && !(body.sql ?? '').trim()) throw new BadRequestError('query or sql is required');
      try {
        return await deps.tables.query({
          groupId: body.group_id,
          question: body.query,
          ...(body.document_id !== undefined ? { documentId: body.document_id } : {}),
          ...(body.document_ids !== undefined ? { documentIds: body.document_ids } : {}),
          questions: body.questions,
          ...(body.sql !== undefined ? { sql: body.sql } : {}),
          ...(body.limit !== undefined ? { limit: body.limit } : {}),
          ...(body.table_kind !== undefined ? { tableKind: body.table_kind } : {}),
        });
      } catch (error) {
        if (error instanceof BadRequestError) throw error;
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 400 || statusCode === 404) throw error;
        throw new ExternalServiceError('table query failed');
      }
    });

    app.delete('/api/v1/tables/:group_id/:document_id', async (request) => {
      const params = request.params as { group_id: string; document_id: string };
      if (!params.group_id || !params.document_id) throw new BadRequestError('group_id and document_id are required');
      try {
        return { deleted: await deps.tables.delete(params.group_id, params.document_id) };
      } catch {
        throw new ExternalServiceError('table delete failed');
      }
    });
  };
}
