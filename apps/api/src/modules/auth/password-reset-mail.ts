import { getMailFrom, getMailTransporter, isMailConfigured } from '../../plugins/mail.js';
import { buildPasswordResetEmail, toPublicPasswordResetUrl } from './password-reset-content.js';

export async function sendPasswordResetEmail(to: string, url: string): Promise<void> {
  if (!isMailConfigured()) {
    throw new Error('EMAIL_NOT_CONFIGURED');
  }

  const publicUrl = toPublicPasswordResetUrl(url);
  const { subject, text, html } = buildPasswordResetEmail(publicUrl);
  await getMailTransporter().sendMail({
    from: getMailFrom(),
    to,
    subject,
    text,
    html,
  });
}
