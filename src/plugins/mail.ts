import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { env } from '../config/env.js';

let _transporter: Transporter | null = null;

export function getMailFrom(): string {
  return env.CONTACT_FROM_EMAIL.trim();
}

export function isMailConfigured(): boolean {
  return Boolean(env.SMTP_HOST.trim() && getMailFrom());
}

export function getMailTransporter(): Transporter {
  if (!_transporter) {
    if (!isMailConfigured()) {
      throw new Error('SMTP is not configured');
    }

    _transporter = nodemailer.createTransport({
      host: env.SMTP_HOST.trim(),
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER.trim()
        ? {
            user: env.SMTP_USER.trim(),
            pass: env.SMTP_PASSWORD,
          }
        : undefined,
    });
  }

  return _transporter;
}
