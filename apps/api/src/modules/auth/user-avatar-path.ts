export const USER_AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const USER_AVATAR_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp'] as const;

export class UserAvatarError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = 'UserAvatarError';
  }
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

type AllowedExt = (typeof USER_AVATAR_EXTENSIONS)[number];

function isAllowedExt(value: string): value is AllowedExt {
  return (USER_AVATAR_EXTENSIONS as readonly string[]).includes(value);
}

export function assertSafeUserId(userId: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
    throw new UserAvatarError('Invalid user id.', 400);
  }
  return userId;
}

export function resolveAvatarExtension(filename: string, mimeType?: string): string {
  const fromName = filename.split('.').pop()?.toLowerCase() ?? '';
  if (isAllowedExt(fromName)) {
    return fromName === 'jpeg' ? 'jpg' : fromName;
  }
  const fromMime = mimeType ? MIME_TO_EXT[mimeType.toLowerCase()] : undefined;
  if (fromMime) {
    return fromMime;
  }
  throw new UserAvatarError(
    `Invalid image type. Allowed: ${USER_AVATAR_EXTENSIONS.join(', ')}`,
    400,
  );
}

export function buildUserAvatarPublicPath(userId: string, ext: string, version = Date.now()): string {
  return `/api/data/avatars/user-${assertSafeUserId(userId)}.${ext}?v=${version}`;
}

export function assertAvatarBufferSize(byteLength: number): void {
  if (byteLength === 0) {
    throw new UserAvatarError('Empty file', 400);
  }
  if (byteLength > USER_AVATAR_MAX_BYTES) {
    throw new UserAvatarError('File too large (max 5MB)', 400);
  }
}
