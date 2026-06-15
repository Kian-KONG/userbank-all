import { env } from '../../config/env.js';
import { getMailTransporter, isMailConfigured } from '../../plugins/mail.js';
import { MAX_TRANSCRIPT_CHARS } from './contact.constants.js';

interface ContactSender {
  senderEmail: string;
  senderSub: string;
  orgId: string;
}

export interface BmcUxContactEmailInput extends ContactSender {
  conversationId: string;
  conversationTitle: string;
  shareUrl: string;
  userMessage: string;
  transcript: string;
}

export interface AppFeedbackEmailInput extends ContactSender {
  message: string;
  page?: string;
}

function senderLines(sender: ContactSender): string[] {
  return [
    `From: ${sender.senderEmail}`,
    `User ID: ${sender.senderSub}`,
    `Organization: ${sender.orgId}`,
  ];
}

async function sendContactEmail(params: {
  to: string;
  subject: string;
  text: string;
  replyTo: string;
}): Promise<void> {
  if (!isMailConfigured()) {
    throw new Error('EMAIL_NOT_CONFIGURED');
  }

  const transporter = getMailTransporter();
  await transporter.sendMail({
    from: env.CONTACT_FROM_EMAIL,
    to: params.to,
    replyTo: params.replyTo,
    subject: params.subject,
    text: params.text,
  });
}

function resolveFeedbackRecipient(): string {
  return env.CONTACT_FEEDBACK_TO_EMAIL || env.CONTACT_BMC_UX_TO_EMAIL;
}

export function getPublicAppOrigin(): string {
  if (env.APP_PUBLIC_URL) {
    return env.APP_PUBLIC_URL.replace(/\/$/, '');
  }

  if (env.CORS_ORIGIN !== '*') {
    const firstOrigin = env.CORS_ORIGIN.split(',')[0]?.trim();
    if (firstOrigin) {
      return firstOrigin;
    }
  }

  return 'http://localhost:5173';
}

export function formatConversationTranscript(
  messages: Array<{ role: string; content: string }>,
): string {
  const lines = messages.map((message) => {
    const speaker = message.role === 'user' ? 'User' : 'Assistant';
    return `${speaker}: ${message.content.trim()}`;
  });

  const joined = lines.join('\n\n');
  if (joined.length <= MAX_TRANSCRIPT_CHARS) {
    return joined;
  }

  return `${joined.slice(0, MAX_TRANSCRIPT_CHARS)}\n\n[Transcript truncated]`;
}

export function buildBmcUxEmailContent(input: BmcUxContactEmailInput): {
  subject: string;
  text: string;
} {
  const sections = [
    'A user requested BMC/UX support for real user testing.',
    '',
    ...senderLines(input),
    `Conversation ID: ${input.conversationId}`,
    `Conversation title: ${input.conversationTitle || '(untitled)'}`,
    `Shared conversation: ${input.shareUrl}`,
    '',
    'Message:',
    input.userMessage.trim(),
  ];

  if (input.transcript.trim()) {
    sections.push('', 'Conversation transcript:', input.transcript.trim());
  }

  return {
    subject: `UserBank BMC/UX request: ${input.conversationTitle || 'Conversation'}`,
    text: sections.join('\n'),
  };
}

export function buildAppFeedbackEmailContent(input: AppFeedbackEmailInput): {
  subject: string;
  text: string;
} {
  const sections = [
    'A user submitted app feedback.',
    '',
    ...senderLines(input),
  ];

  if (input.page?.trim()) {
    sections.push(`Page: ${input.page.trim()}`);
  }

  sections.push('', 'Feedback:', input.message.trim());

  return {
    subject: 'UserBank app feedback',
    text: sections.join('\n'),
  };
}

export async function sendBmcUxContactEmail(input: BmcUxContactEmailInput): Promise<void> {
  const { subject, text } = buildBmcUxEmailContent(input);
  await sendContactEmail({
    to: env.CONTACT_BMC_UX_TO_EMAIL,
    subject,
    text,
    replyTo: input.senderEmail,
  });
}

export async function sendAppFeedbackEmail(input: AppFeedbackEmailInput): Promise<void> {
  const { subject, text } = buildAppFeedbackEmailContent(input);
  await sendContactEmail({
    to: resolveFeedbackRecipient(),
    subject,
    text,
    replyTo: input.senderEmail,
  });
}
