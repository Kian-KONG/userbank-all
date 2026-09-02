import '@fontsource/noto-sans-sc/400.css';
import '@fontsource/noto-sans-sc/700.css';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { APP_NAME, APP_LOGO_SRC, APP_WATERMARK_SRC } from '@/constants';
import type { ChatMessage } from '@/types/chat';
import type { InterviewStyle } from '@/lib/interview-style';

const USER_BUBBLE: Record<InterviewStyle, { bg: string; text: string; accent: string }> = {
  interview_b2b: { bg: '#007bc0', text: '#ffffff', accent: '#0096e8' },
  interview_b2c: { bg: '#2eb1a5', text: '#ffffff', accent: '#419e98' },
};

export interface ChatPdfExportInput {
  title: string;
  style: InterviewStyle;
  personaLabel?: string;
  sessionDate?: string;
  messages: ChatMessage[];
  speakerNameForMessage: (message: ChatMessage) => string | undefined;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function contentToHtml(content: string): string {
  const paragraphs = content.trim().split(/\n{2,}/).filter(Boolean);
  if (paragraphs.length === 0) return '';

  return paragraphs.map((paragraph) => {
    const inline = escapeHtml(paragraph)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code style="background:#0000000f;padding:1px 4px;border-radius:4px;">$1</code>')
      .replace(/\n/g, '<br />');
    return `<p style="margin:0 0 8px;">${inline}</p>`;
  }).join('');
}

function formatMessageTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSessionDate(iso?: string): string {
  if (!iso) return new Date().toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
  return new Date(iso).toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function buildChatPdfFilename(title: string): string {
  const slug = title
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'chat-export';
  return `${slug}-${new Date().toISOString().slice(0, 10)}.pdf`;
}

function buildExportHtml(input: ChatPdfExportInput): string {
  const theme = USER_BUBBLE[input.style];
  const exportedAt = new Date().toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const subtitle = [
    input.personaLabel ?? 'Interview',
    `Session ${formatSessionDate(input.sessionDate)}`,
    `Exported ${exportedAt}`,
  ].join(' · ');

  const messageHtml = input.messages
    .filter((message) => message.content.trim())
    .map((message) => {
      const isUser = message.role === 'user';
      const label = isUser ? 'You' : (input.speakerNameForMessage(message) ?? input.personaLabel ?? 'Assistant');
      const bubbleStyle = isUser
        ? `background:${theme.bg};color:${theme.text};margin-left:auto;`
        : 'background:#f3f4f6;color:#111827;';

      return `
        <section style="margin-bottom:18px;">
          <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:6px;font-size:10px;font-weight:600;color:#6b7280;">
            <span style="color:#374151;">${escapeHtml(label)}</span>
            <span>${formatMessageTime(message.timestamp)}</span>
          </div>
          <div style="max-width:88%;border-radius:12px;padding:12px 14px;font-size:12px;line-height:1.55;${bubbleStyle}">
            ${contentToHtml(message.content)}
            ${!isUser && message.citations && message.citations.length > 0
              ? `<div style="margin-top:10px;padding-top:8px;border-top:1px solid ${isUser ? 'rgba(255,255,255,0.25)' : '#e5e7eb'};">
                  <div style="font-size:10px;font-weight:600;color:${isUser ? theme.text : '#6b7280'};margin-bottom:6px;">Sources</div>
                  ${message.citations.map((citation, i) => `
                    <div style="font-size:11px;line-height:1.4;margin-bottom:4px;color:${isUser ? theme.text : '#374151'};">
                      <span style="font-weight:600;">${i + 1}.</span> ${escapeHtml(citation.title)}
                      ${citation.snippet ? `<div style="font-size:10px;color:${isUser ? 'rgba(255,255,255,0.8)' : '#6b7280'};">${escapeHtml(citation.snippet)}</div>` : ''}
                    </div>
                  `).join('')}
                </div>`
              : ''}
          </div>
        </section>
      `;
    })
    .join('');

  return `
    <div style="width:794px;padding:48px 56px;background:#ffffff;color:#111827;font-family:'Noto Sans SC','Noto Sans',system-ui,sans-serif;font-size:12px;line-height:1.55;box-sizing:border-box;">
      <header style="border-bottom:1px solid #e5e7eb;padding-bottom:14px;margin-bottom:20px;">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
          <img src="${APP_LOGO_SRC}" alt="" width="20" height="20" style="display:block;" />
          <span style="font-size:11px;letter-spacing:0.4px;text-transform:uppercase;font-weight:700;color:${theme.accent};">${escapeHtml(APP_NAME)}</span>
        </div>
        <h1 style="margin:0;font-size:20px;line-height:1.3;font-weight:700;">${escapeHtml(input.title)}</h1>
        <p style="margin:8px 0 0;font-size:11px;color:#6b7280;">${escapeHtml(subtitle)}</p>
      </header>
      <main>${messageHtml}</main>
      <footer style="margin-top:24px;padding-top:12px;border-top:1px solid #e5e7eb;display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:10px;color:#9ca3af;">Exported from ${escapeHtml(APP_NAME)}</span>
        <img src="${APP_WATERMARK_SRC}" alt="" width="85" height="16" style="display:block;" />
      </footer>
    </div>
  `;
}

export async function exportChatPdf(input: ChatPdfExportInput): Promise<{ blob: Blob; filename: string }> {
  await document.fonts.ready;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.style.pointerEvents = 'none';
  container.innerHTML = buildExportHtml(input);
  document.body.appendChild(container);

  try {
    const page = container.firstElementChild as HTMLElement;
    const canvas = await html2canvas(page, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
    });

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pageWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;
    const imgData = canvas.toDataURL('image/png');

    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft > 0) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
    }

    return {
      blob: pdf.output('blob'),
      filename: buildChatPdfFilename(input.title),
    };
  } finally {
    document.body.removeChild(container);
  }
}
