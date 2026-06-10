import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChatPdfHtml, buildPdfFilename } from '../../src/modules/chat/chat-pdf.template.js';

test('buildChatPdfHtml renders title and markdown messages', () => {
  const html = buildChatPdfHtml({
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
  });

  assert.match(html, /Heat pump warranty questions/);
  assert.match(html, /Alexander Schmidt/);
  assert.match(html, /<strong>Valid consideration<\/strong>/);
  assert.match(html, /#007bc0/);
});

test('buildPdfFilename sanitizes title and date', () => {
  assert.equal(
    buildPdfFilename('What about quiet operation?', '2026-06-10T14:00:00.000Z'),
    'What-about-quiet-operation-2026-06-10.pdf',
  );
});
