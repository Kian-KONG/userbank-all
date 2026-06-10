import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPdfFilename,
  renderChatPdfBuffer,
  renderMarkdownBlocks,
  type ChatPdfDocument,
} from '../../src/modules/chat/chat-pdf.template.js';

const sampleDoc: ChatPdfDocument = {
  title: 'Heat pump warranty questions',
  appName: 'User Bank',
  exportedAt: '10 Jun 2026, 14:00',
  sessionDate: '10 Jun 2026',
  isGroup: false,
  personaLabel: 'Alexander Schmidt',
  styleId: 'interview_b2b',
  messages: [
    {
      role: 'user',
      content: 'What do you think about theft protection?',
      createdAt: '2026-06-10T10:00:00.000Z',
    },
    {
      role: 'assistant',
      content: '**Valid consideration** for asset protection.',
      speakerName: 'Alexander Schmidt',
      createdAt: '2026-06-10T10:01:00.000Z',
    },
  ],
};

test('renderMarkdownBlocks parses markdown content', () => {
  const blocks = renderMarkdownBlocks('**Valid consideration** for asset protection.');
  assert.ok(blocks.length > 0);
});

test('renderChatPdfBuffer returns a valid PDF buffer', async () => {
  const buffer = await renderChatPdfBuffer(sampleDoc);

  assert.ok(buffer.length > 0);
  assert.equal(buffer.subarray(0, 4).toString('utf8'), '%PDF');
});

test('buildPdfFilename sanitizes title and date', () => {
  assert.equal(
    buildPdfFilename('What about quiet operation?', '2026-06-10T14:00:00.000Z'),
    'What-about-quiet-operation-2026-06-10.pdf',
  );
});
