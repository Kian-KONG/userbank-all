import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAppFeedbackEmailContent,
  buildBmcUxEmailContent,
  formatConversationTranscript,
} from '../../src/modules/contact/contact.service.js';

test('formatConversationTranscript renders roles and truncates long transcripts', () => {
  const longContent = 'x'.repeat(9_000);
  const transcript = formatConversationTranscript([
    { role: 'user', content: 'Hello' },
    { role: 'assistant', content: longContent },
  ]);

  assert.match(transcript, /^User: Hello/);
  assert.match(transcript, /Assistant: x+/);
  assert.match(transcript, /\[Transcript truncated\]$/);
});

test('buildAppFeedbackEmailContent includes requester and feedback body', () => {
  const { subject, text } = buildAppFeedbackEmailContent({
    senderEmail: 'user@example.com',
    senderSub: 'sub-1',
    orgId: 'org-1',
    message: 'The settings page is hard to find.',
    page: '/settings',
  });

  assert.equal(subject, 'UserBank app feedback');
  assert.match(text, /From: user@example.com/);
  assert.match(text, /Page: \/settings/);
  assert.match(text, /The settings page is hard to find\./);
});

test('buildBmcUxEmailContent includes requester and conversation metadata', () => {
  const { subject, text } = buildBmcUxEmailContent({
    senderEmail: 'user@example.com',
    senderSub: 'sub-1',
    orgId: 'org-1',
    conversationId: 'conv-1',
    conversationTitle: 'Interview session',
    shareUrl: 'https://www.userbank.tech/shared/abc123',
    userMessage: 'Please help schedule testing.',
    transcript: 'User: Hi\n\nAssistant: Hello',
  });

  assert.equal(subject, 'UserBank BMC/UX request: Interview session');
  assert.match(text, /From: user@example.com/);
  assert.match(text, /Organization: org-1/);
  assert.match(text, /Shared conversation: https:\/\/www\.userbank\.tech\/shared\/abc123/);
  assert.match(text, /Please help schedule testing\./);
  assert.match(text, /User: Hi/);
});
