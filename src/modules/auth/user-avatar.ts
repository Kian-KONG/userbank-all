import { mkdir, writeFile } from 'node:fs/promises';
import type { IncomingHttpHeaders } from 'node:http';
import { join } from 'node:path';
import { fromNodeHeaders } from 'better-auth/node';
import { pool } from '../../plugins/db.js';
import { auth } from './better-auth.js';
import {
  assertAvatarBufferSize,
  assertSafeUserId,
  buildUserAvatarPublicPath,
  resolveAvatarExtension,
} from './user-avatar-path.js';

export {
  USER_AVATAR_MAX_BYTES,
  USER_AVATAR_EXTENSIONS,
  UserAvatarError,
  assertSafeUserId,
  buildUserAvatarPublicPath,
  resolveAvatarExtension,
} from './user-avatar-path.js';

export async function saveUserAvatar(input: {
  userId: string;
  originalFilename: string;
  mimeType?: string;
  buffer: Buffer;
  headers: IncomingHttpHeaders;
}): Promise<{ avatar: string }> {
  const userId = assertSafeUserId(input.userId);
  const ext = resolveAvatarExtension(input.originalFilename, input.mimeType);
  assertAvatarBufferSize(input.buffer.length);

  const localDir = join(process.cwd(), 'data', 'avatars');
  await mkdir(localDir, { recursive: true });
  await writeFile(join(localDir, `user-${userId}.${ext}`), input.buffer);

  const avatar = buildUserAvatarPublicPath(userId, ext);
  await pool.query(
    `UPDATE "user" SET image = $1, "updatedAt" = NOW() WHERE id = $2`,
    [avatar, userId],
  );

  try {
    await auth.api.updateUser({
      headers: fromNodeHeaders(input.headers),
      body: { image: avatar },
    });
  } catch {
    // Client will also call updateUser so the session cookie stays in sync.
  }

  return { avatar };
}
