import React from 'react';
import {
  Document,
  Page,
  View,
  Text,
  Image,
  StyleSheet,
  renderToBuffer,
} from '@react-pdf/renderer';
import { marked, type Token, type Tokens } from 'marked';
import { PDF_LOGO_SRC, PDF_UX_MARK_SRC } from './chat-pdf.assets.js';
import { ensureChineseFont, getPdfFontFamily } from './chat-pdf.fonts.js';

ensureChineseFont();

const PDF_FONT_FAMILY = getPdfFontFamily();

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

const styles = StyleSheet.create({
  page: {
    paddingTop: '18mm',
    paddingRight: '16mm',
    paddingBottom: '18mm',
    paddingLeft: '16mm',
    fontFamily: PDF_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 1.55,
    color: '#111827',
    backgroundColor: '#ffffff',
  },
  header: {
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
    paddingBottom: 14,
    marginBottom: 20,
  },
  headerBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  logo: {
    width: 20,
    height: 20,
    marginRight: 8,
  },
  appName: {
    fontSize: 11,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    fontWeight: 600,
  },
  title: {
    fontSize: 20,
    lineHeight: 1.3,
    fontWeight: 700,
  },
  subtitle: {
    marginTop: 8,
    color: '#6b7280',
    fontSize: 11,
  },
  message: {
    marginBottom: 18,
  },
  messageMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
    color: '#6b7280',
    fontSize: 10,
    fontWeight: 600,
  },
  messageLabel: {
    color: '#374151',
  },
  bubble: {
    maxWidth: '88%',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  assistantBubble: {
    backgroundColor: '#f3f4f6',
    color: '#111827',
  },
  paragraph: {
    marginBottom: 8,
  },
  list: {
    marginBottom: 8,
    paddingLeft: 4,
  },
  listItem: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  listBullet: {
    width: 12,
  },
  listContent: {
    flex: 1,
  },
  codeBlock: {
    marginBottom: 8,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#0000000f',
  },
  codeBlockText: {
    fontFamily: PDF_FONT_FAMILY,
    fontSize: 11,
    lineHeight: 1.45,
  },
  codespan: {
    fontFamily: PDF_FONT_FAMILY,
    fontSize: 11,
  },
  bold: {
    fontWeight: 700,
  },
  italic: {
    fontStyle: 'italic',
  },
  footer: {
    marginTop: 24,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerText: {
    color: '#9ca3af',
    fontSize: 10,
  },
  uxMark: {
    width: 85,
    height: 16,
  },
});

function resolveTheme(styleId: ChatPdfDocument['styleId']) {
  if (styleId === 'interview_b2c') return THEMES.interview_b2c;
  return THEMES.interview_b2b;
}

function formatMessageTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderInline(tokens: Token[], keyPrefix = 'inline'): React.ReactNode[] {
  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`;

    switch (token.type) {
      case 'text':
        return <Text key={key}>{token.text}</Text>;
      case 'strong':
        return (
          <Text key={key} style={styles.bold}>
            {renderInline(token.tokens ?? [{ type: 'text', raw: token.text, text: token.text }], key)}
          </Text>
        );
      case 'em':
        return (
          <Text key={key} style={styles.italic}>
            {renderInline(token.tokens ?? [{ type: 'text', raw: token.text, text: token.text }], key)}
          </Text>
        );
      case 'codespan':
        return (
          <Text key={key} style={styles.codespan}>
            {token.text}
          </Text>
        );
      case 'link':
        return <Text key={key}>{token.text}</Text>;
      case 'br':
        return '\n';
      default:
        return (
          <Text key={key}>
            {'text' in token && typeof token.text === 'string' ? token.text : ''}
          </Text>
        );
    }
  });
}

function renderListItemContent(item: Tokens.ListItem): React.ReactNode {
  return item.tokens.map((block, blockIndex) => {
    if (block.type === 'paragraph') {
      return (
        <Text key={`list-paragraph-${blockIndex}`}>
          {renderInline(block.tokens ?? [], `list-paragraph-${blockIndex}`)}
        </Text>
      );
    }

    if (block.type === 'text') {
      return (
        <Text key={`list-text-${blockIndex}`}>
          {block.text}
        </Text>
      );
    }

    return renderBlock(block, blockIndex);
  });
}

function renderListItem(item: Tokens.ListItem, index: number, ordered: boolean): React.ReactNode {
  const marker = ordered ? `${index + 1}. ` : '• ';

  return (
    <View key={`item-${index}`} style={styles.listItem}>
      <Text style={styles.listBullet}>{marker}</Text>
      <View style={styles.listContent}>{renderListItemContent(item)}</View>
    </View>
  );
}

function renderBlock(token: Token, index: number): React.ReactNode {
  switch (token.type) {
    case 'paragraph':
      return (
        <Text key={`block-${index}`} style={styles.paragraph}>
          {renderInline(token.tokens ?? [], `block-${index}`)}
        </Text>
      );
    case 'list':
      return (
        <View key={`block-${index}`} style={styles.list}>
          {token.items.map((item: Tokens.ListItem, itemIndex: number) =>
            renderListItem(item, itemIndex, token.ordered),
          )}
        </View>
      );
    case 'code':
      return (
        <View key={`block-${index}`} style={styles.codeBlock}>
          <Text style={styles.codeBlockText}>{token.text.replace(/\n$/, '')}</Text>
        </View>
      );
    case 'heading':
      return (
        <Text key={`block-${index}`} style={[styles.paragraph, styles.bold]}>
          {renderInline(token.tokens ?? [], `block-${index}`)}
        </Text>
      );
    case 'blockquote':
      return (
        <Text key={`block-${index}`} style={[styles.paragraph, styles.italic]}>
          {token.tokens
            ? token.tokens.flatMap((nested, nestedIndex) => renderBlock(nested, nestedIndex))
            : token.text}
        </Text>
      );
    case 'space':
      return null;
    default:
      return null;
  }
}

export function renderMarkdownBlocks(content: string): React.ReactNode[] {
  const trimmed = content.trim();
  if (!trimmed) return [];

  const tokens = marked.lexer(trimmed, { breaks: true });
  return tokens
    .map((token, index) => renderBlock(token, index))
    .filter(Boolean);
}

function MarkdownContent({ content }: { content: string }) {
  return <View>{renderMarkdownBlocks(content)}</View>;
}

function MessageBlock({
  message,
  doc,
  theme,
}: {
  message: ChatPdfMessage;
  doc: ChatPdfDocument;
  theme: (typeof THEMES)[keyof typeof THEMES];
}) {
  const isUser = message.role === 'user';
  const label = isUser
    ? 'You'
    : (message.speakerName ?? doc.personaLabel ?? 'Assistant');

  return (
    <View style={styles.message}>
      <View style={styles.messageMeta}>
        <Text style={styles.messageLabel}>{label}</Text>
        <Text>{formatMessageTime(message.createdAt)}</Text>
      </View>
      <View
        style={[
          styles.bubble,
          isUser
            ? { backgroundColor: theme.userBg, color: theme.userText, alignSelf: 'flex-end' }
            : styles.assistantBubble,
        ]}
      >
        <MarkdownContent content={message.content} />
      </View>
    </View>
  );
}

function ChatPdfDocumentView({ doc }: { doc: ChatPdfDocument }) {
  const theme = resolveTheme(doc.styleId);
  const subtitleParts = [
    doc.personaLabel ?? (doc.isGroup ? 'Group interview' : 'Interview'),
    `Session ${doc.sessionDate}`,
    `Exported ${doc.exportedAt}`,
  ];

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.headerBrandRow}>
            <Image src={PDF_LOGO_SRC} style={styles.logo} />
            <Text style={[styles.appName, { color: theme.accent }]}>{doc.appName}</Text>
          </View>
          <Text style={styles.title}>{doc.title}</Text>
          <Text style={styles.subtitle}>{subtitleParts.join(' · ')}</Text>
        </View>

        <View>
          {doc.messages.map((message, index) => (
            <MessageBlock key={`${message.createdAt}-${index}`} message={message} doc={doc} theme={theme} />
          ))}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Exported from {doc.appName}</Text>
          <Image src={PDF_UX_MARK_SRC} style={styles.uxMark} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderChatPdfBuffer(doc: ChatPdfDocument): Promise<Buffer> {
  const buffer = await renderToBuffer(<ChatPdfDocumentView doc={doc} />);
  return Buffer.from(buffer);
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
