import type { FastifyInstance } from 'fastify';
import { logtoMiddleware } from '../auth/logto.js';
import { createShare } from '../chat/context.js';
import {
  MAX_CONTACT_MESSAGE_LENGTH,
  MAX_CONTACT_PAGE_LENGTH,
  contactMessageSchema,
} from './contact.constants.js';
import {
  ensureMailConfigured,
  handleMailSendError,
  requireAuthenticatedOrg,
  requireConversationForOrg,
  trimMessage,
} from './contact.helpers.js';
import {
  formatConversationTranscript,
  getPublicAppOrigin,
  sendAppFeedbackEmail,
  sendBmcUxContactEmail,
} from './contact.service.js';

const bmcUxBodySchema = {
  type: 'object',
  required: ['conversationId', 'message'],
  properties: {
    conversationId: { type: 'string', minLength: 1 },
    message: contactMessageSchema,
  },
} as const;

const feedbackBodySchema = {
  type: 'object',
  required: ['message'],
  properties: {
    message: contactMessageSchema,
    page: { type: 'string', maxLength: MAX_CONTACT_PAGE_LENGTH },
  },
} as const;

export async function contactRoutes(app: FastifyInstance) {
  app.post('/contact/bmc-ux', {
    preHandler: [logtoMiddleware],
    schema: { body: bmcUxBodySchema },
  }, async (request, reply) => {
    if (!ensureMailConfigured(reply)) return;

    const body = request.body as { conversationId?: string; message?: string };
    const conversationId = trimMessage(body.conversationId);
    const userMessage = trimMessage(body.message);
    if (!conversationId) {
      return reply.status(400).send({ error: 'conversationId is required' });
    }
    if (!userMessage) {
      return reply.status(400).send({ error: 'message is required' });
    }

    const auth = requireAuthenticatedOrg(request, reply);
    if (!auth) return;

    const loaded = await requireConversationForOrg(conversationId, auth.orgId, reply);
    if (!loaded) return;

    const share = await createShare(conversationId);
    const shareUrl = `${getPublicAppOrigin()}/shared/${share.id}`;

    try {
      await sendBmcUxContactEmail({
        senderEmail: auth.user.email,
        senderSub: auth.user.sub,
        orgId: auth.orgId,
        conversationId,
        conversationTitle: loaded.conversation.title,
        shareUrl,
        userMessage,
        transcript: formatConversationTranscript(loaded.messageRows),
      });
    } catch (error) {
      return handleMailSendError(
        request,
        reply,
        error,
        { conversationId, orgId: auth.orgId },
        'BMC/UX contact email failed',
      );
    }

    return reply.status(202).send({ ok: true });
  });

  app.post('/contact/feedback', {
    preHandler: [logtoMiddleware],
    schema: { body: feedbackBodySchema },
  }, async (request, reply) => {
    if (!ensureMailConfigured(reply)) return;

    const body = request.body as { message?: string; page?: string };
    const message = trimMessage(body.message);
    if (!message) {
      return reply.status(400).send({ error: 'message is required' });
    }

    const auth = requireAuthenticatedOrg(request, reply);
    if (!auth) return;

    try {
      await sendAppFeedbackEmail({
        senderEmail: auth.user.email,
        senderSub: auth.user.sub,
        orgId: auth.orgId,
        message,
        page: trimMessage(body.page) || undefined,
      });
    } catch (error) {
      return handleMailSendError(request, reply, error, { orgId: auth.orgId }, 'App feedback email failed');
    }

    return reply.status(202).send({ ok: true });
  });
}
