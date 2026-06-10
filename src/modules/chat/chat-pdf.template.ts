import { marked } from 'marked';

export interface ChatPdfMessage {
  role: 'user' | 'assistant';
  content: string;
  speakerName?: string;
  createdAt: string;
}

export interface ChatPdfDocument {
  title: string;
  appName: string;
  exportedAt: string;
  sessionDate: string;
  isGroup: boolean;
  personaLabel?: string;
  styleId?: 'interview_b2b' | 'interview_b2c' | null;
  messages: ChatPdfMessage[];
}

const THEMES = {
  interview_b2b: {
    userBg: '#007bc0',
    userText: '#ffffff',
    accent: '#0096e8',
  },
  interview_b2c: {
    userBg: '#2eb1a5',
    userText: '#ffffff',
    accent: '#419e98',
  },
} as const;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMarkdown(content: string): string {
  const trimmed = content.trim();
  if (!trimmed) return '';
  return marked.parse(trimmed, { breaks: true, async: false }) as string;
}

function formatMessageTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function resolveTheme(styleId: ChatPdfDocument['styleId']) {
  if (styleId === 'interview_b2c') return THEMES.interview_b2c;
  return THEMES.interview_b2b;
}

export function buildChatPdfHtml(doc: ChatPdfDocument): string {
  const theme = resolveTheme(doc.styleId);
  const messageBlocks = doc.messages.map((message) => {
    const isUser = message.role === 'user';
    const label = isUser
      ? 'You'
      : (message.speakerName ?? doc.personaLabel ?? 'Assistant');
    const body = renderMarkdown(message.content);
    const bubbleStyle = isUser
      ? `background:${theme.userBg};color:${theme.userText};margin-left:auto;`
      : 'background:#f3f4f6;color:#111827;';

    return `
      <article class="message ${isUser ? 'message-user' : 'message-assistant'}">
        <div class="message-meta">
          <span class="message-label">${escapeHtml(label)}</span>
          <span class="message-time">${escapeHtml(formatMessageTime(message.createdAt))}</span>
        </div>
        <div class="bubble" style="${bubbleStyle}">
          ${body}
        </div>
      </article>
    `;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(doc.title)}</title>
  <style>
    @page { margin: 18mm 16mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Noto Sans", "Helvetica Neue", Arial, sans-serif;
      color: #111827;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.55;
    }
    .header {
      border-bottom: 1px solid #e5e7eb;
      padding-bottom: 14px;
      margin-bottom: 20px;
    }
    .app-name {
      font-size: 11px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: ${theme.accent};
      font-weight: 600;
      margin: 0 0 8px;
    }
    h1 {
      margin: 0;
      font-size: 20px;
      line-height: 1.3;
      font-weight: 700;
    }
    .subtitle {
      margin: 8px 0 0;
      color: #6b7280;
      font-size: 11px;
    }
    .message {
      margin: 0 0 18px;
      break-inside: avoid-page;
      page-break-inside: avoid;
    }
    .message-meta {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 6px;
      color: #6b7280;
      font-size: 10px;
      font-weight: 600;
    }
    .message-label { color: #374151; }
    .bubble {
      max-width: 88%;
      border-radius: 12px;
      padding: 12px 14px;
      word-break: break-word;
    }
    .message-user .bubble { margin-left: auto; }
    .bubble p { margin: 0 0 8px; }
    .bubble p:last-child { margin-bottom: 0; }
    .bubble ul, .bubble ol { margin: 0 0 8px 18px; padding: 0; }
    .bubble li { margin-bottom: 4px; }
    .bubble pre {
      margin: 0 0 8px;
      padding: 10px;
      border-radius: 8px;
      background: rgba(0, 0, 0, 0.06);
      overflow-wrap: anywhere;
      white-space: pre-wrap;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
    }
    .bubble code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
    }
    .footer {
      margin-top: 24px;
      padding-top: 12px;
      border-top: 1px solid #e5e7eb;
      color: #9ca3af;
      font-size: 10px;
      text-align: center;
    }
  </style>
</head>
<body>
  <header class="header">
    <p class="app-name">${escapeHtml(doc.appName)}</p>
    <h1>${escapeHtml(doc.title)}</h1>
    <p class="subtitle">
      ${escapeHtml(doc.personaLabel ?? (doc.isGroup ? 'Group interview' : 'Interview'))}
      · Session ${escapeHtml(doc.sessionDate)}
      · Exported ${escapeHtml(doc.exportedAt)}
    </p>
  </header>
  <main>
    ${messageBlocks}
  </main>
  <footer class="footer">Exported from ${escapeHtml(doc.appName)}</footer>
</body>
</html>`;
}

export function buildPdfFilename(title: string, sessionDateIso: string): string {
  const slug = title
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'chat-export';
  const safeDate = sessionDateIso.slice(0, 10) || 'session';
  return `${slug}-${safeDate}.pdf`;
}
