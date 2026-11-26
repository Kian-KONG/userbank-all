/** Auth is served publicly at /api/auth, while Better Auth's basePath is /auth. */
export function toPublicPasswordResetUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.pathname.startsWith('/auth/')) {
      parsed.pathname = `/api${parsed.pathname}`;
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildPasswordResetEmail(url: string): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = 'Reset your User Bank password';
  const safeUrl = escapeHtml(url);
  const text = [
    'Reset your User Bank password with this link (expires in 1 hour):',
    '',
    url,
    '',
    'If you did not request this, you can ignore this email.',
    '',
    '请使用下面的链接重置 User Bank 密码（1 小时内有效）。如非本人操作，请忽略此邮件。',
  ].join('\n');
  const html = [
    '<p>Reset your User Bank password with this link (expires in 1 hour):</p>',
    `<p><a href="${safeUrl}">${safeUrl}</a></p>`,
    '<p>If you did not request this, you can ignore this email.</p>',
    '<p>请使用上面的链接重置 User Bank 密码（1 小时内有效）。如非本人操作，请忽略此邮件。</p>',
  ].join('');
  return { subject, text, html };
}
