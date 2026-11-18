import test from 'node:test';
import assert from 'node:assert/strict';

const { pool } = await import('../../src/plugins/db.js');
const { changeOwnPassword, resetOrgMemberPassword, revokeUserSessions } = await import(
  '../../src/modules/auth/password.service.js'
);
const { auth } = await import('../../src/modules/auth/better-auth.js');

interface QueryCall {
  sql: string;
  params: unknown[];
}

function mockPoolQueries(
  t: { mock: { method: (obj: object, name: string, impl: (...args: any[]) => any) => any } },
  handler: (sql: string, params: unknown[]) => { rows?: unknown[]; rowCount?: number },
): QueryCall[] {
  const calls: QueryCall[] = [];
  t.mock.method(pool, 'query', async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    return handler(sql, params);
  });
  return calls;
}

test('resetOrgMemberPassword revokes all sessions of the target user', async (t) => {
  const calls = mockPoolQueries(t, (sql) => {
    if (/SELECT id FROM member/.test(sql)) return { rows: [{ id: 'member-1' }], rowCount: 1 };
    if (/UPDATE account/.test(sql)) return { rows: [], rowCount: 1 };
    if (/DELETE FROM session/.test(sql)) return { rows: [], rowCount: 3 };
    throw new Error(`Unexpected query: ${sql}`);
  });

  await resetOrgMemberPassword({
    orgId: 'org-a',
    targetUserId: 'target-user',
    newPassword: 'brand-new-password-1',
  });

  const revoke = calls.find((call) => /DELETE FROM session/.test(call.sql));
  assert.ok(revoke, 'expected sessions to be revoked');
  assert.deepEqual(revoke!.params, ['target-user']);
  // Revocation happens after the password update.
  const updateIndex = calls.findIndex((call) => /UPDATE account/.test(call.sql));
  const revokeIndex = calls.findIndex((call) => /DELETE FROM session/.test(call.sql));
  assert.ok(revokeIndex > updateIndex);
});

test('resetOrgMemberPassword does not revoke sessions when the user has no password login', async (t) => {
  const calls = mockPoolQueries(t, (sql) => {
    if (/SELECT id FROM member/.test(sql)) return { rows: [{ id: 'member-1' }], rowCount: 1 };
    if (/UPDATE account/.test(sql)) return { rows: [], rowCount: 0 };
    throw new Error(`Unexpected query: ${sql}`);
  });

  await assert.rejects(
    resetOrgMemberPassword({
      orgId: 'org-a',
      targetUserId: 'target-user',
      newPassword: 'brand-new-password-1',
    }),
    /does not have a password login/,
  );
  assert.ok(!calls.some((call) => /DELETE FROM session/.test(call.sql)));
});

test('revokeUserSessions deletes sessions scoped to the user id', async (t) => {
  const calls = mockPoolQueries(t, () => ({ rows: [], rowCount: 2 }));
  const count = await revokeUserSessions('user-42');
  assert.equal(count, 2);
  assert.match(calls[0].sql, /DELETE FROM session WHERE "userId" = \$1/);
  assert.deepEqual(calls[0].params, ['user-42']);
});

test('changeOwnPassword asks better-auth to revoke other sessions', async (t) => {
  let capturedBody: Record<string, unknown> | undefined;
  t.mock.method(auth.api, 'changePassword', async (input: { body: Record<string, unknown> }) => {
    capturedBody = input.body;
    return { status: true };
  });

  await changeOwnPassword({
    headers: {},
    currentPassword: 'old-password-1',
    newPassword: 'new-password-2',
  });

  assert.equal(capturedBody?.revokeOtherSessions, true);
});