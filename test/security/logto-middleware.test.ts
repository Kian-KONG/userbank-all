import test from 'node:test';
import assert from 'node:assert/strict';
import { logtoMiddleware } from '../../src/modules/auth/logto.js';

test('logtoMiddleware returns 401 when bearer token is missing', async () => {
  const capture = createReplyCapture();
  const request = { headers: {} } as any;
  const reply = createReply(capture);

  await logtoMiddleware(request, reply);

  assert.equal(capture.statusCode, 401);
  assert.deepEqual(capture.body, { error: 'Missing authorization token' });
});

test('logtoMiddleware returns 503 when userinfo endpoint is unreachable', async () => {
  await withMockFetch(async () => {
    throw new Error('connect ECONNREFUSED');
  }, async () => {
    const capture = createReplyCapture();
    const request = { headers: { authorization: 'Bearer opaque-token' } } as any;
    const reply = createReply(capture);

    await logtoMiddleware(request, reply);

    assert.equal(capture.statusCode, 503);
    assert.deepEqual(capture.body, { error: 'Authentication service unavailable' });
  });
});

test('logtoMiddleware returns 401 for invalid opaque token', async () => {
  await withMockFetch(async () => new Response('unauthorized', { status: 401 }), async () => {
    const capture = createReplyCapture();
    const request = { headers: { authorization: 'Bearer opaque-token' } } as any;
    const reply = createReply(capture);

    await logtoMiddleware(request, reply);

    assert.equal(capture.statusCode, 401);
    assert.deepEqual(capture.body, { error: 'Invalid or expired token' });
  });
});

test('logtoMiddleware sets request.user for valid opaque token', async () => {
  const claims = {
    sub: 'user-1',
    email: 'user-1@example.com',
    organization_data: [{ id: 'org-a' }],
  };

  await withMockFetch(
    async () => new Response(JSON.stringify(claims), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
    async () => {
      const capture = createReplyCapture();
      const request = { headers: { authorization: 'Bearer opaque-token' } } as any;
      const reply = createReply(capture);

      await logtoMiddleware(request, reply);

      assert.equal(capture.statusCode, null);
      assert.equal(capture.body, null);
      assert.deepEqual(request.user, {
        sub: 'user-1',
        email: 'user-1@example.com',
        orgId: 'org-a',
        accessMode: 'fixed',
      });
    },
  );
});

test('logtoMiddleware accepts organization_id claim shape', async () => {
  const claims = {
    sub: 'user-2',
    email: 'user-2@example.com',
    organization_id: 'rko7oeoqnt36',
  };

  await withMockFetch(
    async () => new Response(JSON.stringify(claims), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
    async () => {
      const capture = createReplyCapture();
      const request = { headers: { authorization: 'Bearer opaque-token' } } as any;
      const reply = createReply(capture);

      await logtoMiddleware(request, reply);

      assert.equal(capture.statusCode, null);
      assert.deepEqual(request.user, {
        sub: 'user-2',
        email: 'user-2@example.com',
        orgId: 'rko7oeoqnt36',
        accessMode: 'fixed',
      });
    },
  );
});

type ReplyCapture = {
  statusCode: number | null;
  body: unknown;
};

function createReplyCapture(): ReplyCapture {
  return { statusCode: null, body: null };
}

function createReply(capture: ReplyCapture) {
  return {
    status(code: number) {
      capture.statusCode = code;
      return {
        send(body: unknown) {
          capture.body = body;
        },
      };
    },
  };
}

async function withMockFetch(
  mockFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  run: () => Promise<void>,
): Promise<void> {
  const originalFetch = globalThis.fetch;
  (globalThis as any).fetch = mockFetch;
  try {
    await run();
  } finally {
    (globalThis as any).fetch = originalFetch;
  }
}
