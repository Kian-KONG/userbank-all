import type { Browser } from 'puppeteer-core';
import puppeteer from 'puppeteer-core';
import { getPersona } from '../persona/persona.service.js';
import {
  getConversation,
  getConversationPersonaIds,
  getMessages,
  type MessageRow,
} from './context.js';
import {
  buildChatPdfHtml,
  buildPdfFilename,
  type ChatPdfDocument,
  type ChatPdfMessage,
} from './chat-pdf.template.js';

const APP_NAME = 'User Bank';

let browserPromise: Promise<Browser> | null = null;

async function resolveExecutablePath(): Promise<string | undefined> {
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }

  try {
    const fullPuppeteer = await import('puppeteer');
    return fullPuppeteer.default.executablePath();
  } catch {
    return undefined;
  }
}

async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = (async () => {
      const executablePath = await resolveExecutablePath();
      if (!executablePath) {
        throw new Error(
          'PDF export requires Chromium. Set PUPPETEER_EXECUTABLE_PATH or install the puppeteer package.',
        );
      }

      return puppeteer.launch({
        executablePath,
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });
    })();
  }

  return browserPromise;
}

function formatExportDate(date: Date): string {
  return date.toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSessionDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function toPdfMessages(
  rows: MessageRow[],
  personaNames: Record<string, string>,
  defaultPersonaName?: string,
): ChatPdfMessage[] {
  return rows
    .filter((row): row is MessageRow & { role: 'user' | 'assistant' } =>
      row.role === 'user' || row.role === 'assistant')
    .map((row) => ({
      role: row.role,
      content: row.content,
      createdAt: row.createdAt,
      speakerName: row.role === 'assistant'
        ? (row.personaId ? personaNames[row.personaId] : defaultPersonaName)
        : undefined,
    }));
}

export async function buildConversationPdfPayload(
  conversationId: string,
): Promise<{ html: string; filename: string }> {
  const conversation = await getConversation(conversationId);
  if (!conversation) {
    throw new Error('Conversation not found');
  }

  const personaIds = await getConversationPersonaIds(conversationId);
  const personaRecords = await Promise.all(personaIds.map((id) => getPersona(id)));
  const personaNames: Record<string, string> = {};
  for (const persona of personaRecords) {
    if (persona) personaNames[persona.id] = persona.name;
  }

  const messageRows = await getMessages(conversationId);
  if (messageRows.length === 0) {
    throw new Error('Conversation has no messages');
  }

  const isGroup = conversation.mode === 'group' || personaIds.length > 1;
  const personaLabel = isGroup
    ? personaRecords.filter(Boolean).map((persona) => persona!.name).join(', ')
    : personaRecords[0]?.name;

  const doc: ChatPdfDocument = {
    title: conversation.title?.trim() || 'Chat Export',
    appName: APP_NAME,
    exportedAt: formatExportDate(new Date()),
    sessionDate: formatSessionDate(conversation.createdAt),
    isGroup,
    personaLabel,
    styleId: conversation.styleId === 'interview_b2c'
      ? 'interview_b2c'
      : conversation.styleId === 'interview_b2b'
        ? 'interview_b2b'
        : null,
    messages: toPdfMessages(messageRows, personaNames, personaRecords[0]?.name),
  };

  return {
    html: buildChatPdfHtml(doc),
    filename: buildPdfFilename(doc.title, conversation.createdAt),
  };
}

export async function renderConversationPdf(conversationId: string): Promise<{
  buffer: Buffer;
  filename: string;
}> {
  const { html, filename } = await buildConversationPdfPayload(conversationId);
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setContent(html, { waitUntil: 'load' });
    const buffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '18mm',
        right: '16mm',
        bottom: '18mm',
        left: '16mm',
      },
    });

    return { buffer: Buffer.from(buffer), filename };
  } finally {
    await page.close();
  }
}

export async function closePdfBrowser(): Promise<void> {
  if (!browserPromise) return;
  const browser = await browserPromise;
  browserPromise = null;
  await browser.close();
}
