import test from 'node:test';
import assert from 'node:assert/strict';
import { logtoMiddleware, setAuthSessionLookup } from '../../src/modules/auth/logto.js';

test('logtoMiddleware returns 401 when the session is missing', async () => {
  setAuthSessionLookup(async () => null);
  try {
    const capture = createReplyCapture();
    const request = { headers: {}, log: { error() {} } } as any;
    const reply = createReply(capture);

    await logtoMiddleware(request, reply);

    assert.equal(capture.statusCode, 401);
    assert.deepEqual(capture.body, { error: 'Unauthorized' });
  } finally {
    setAuthSessionLookup(null);
  }
});

test('logtoMiddleware sets request.user from the session', async () => {
  setAuthSessionLookup(async () => ({
    sub: 'user-1',
    email: 'user-1@example.com',
    orgId: 'org-a',
    accessMode: 'fixed',
  }));
  try {
    const capture = createReplyCapture();
    const request = { headers: { cookie: 'session=1' }, log: { error() {} } } as any;
    const reply = createReply(capture);

    await logtoMiddleware(request, reply);

    assert.equal(capture.statusCode, null);
    assert.deepEqual(request.user, {
      sub: 'user-1',
      email: 'user-1@example.com',
      orgId: 'org-a',
      accessMode: 'fixed',
    });
  } finally {
    setAuthSessionLookup(null);
  }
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
