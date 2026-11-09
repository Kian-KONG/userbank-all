export type WebSearchIntent = 'skip' | 'maybe' | 'likely';

const GREETING_RE = /^(hi|hello|hey|yo|thanks|thank you|ok|okay|你好|您好|嗨|哈喽|谢谢|多谢)[\s!！。.?？]*$/i;

const RECENCY_RE = /最新|最近|新闻|发布|上市|官宣|售价|价格|多少钱|\b20\d{2}\b/;

const PERSONA_RE = /你是谁|您是谁|介绍一下你自己|介绍下你自己|介绍一下自己|你怎么看|你觉得/;

export function webSearchIntent(question: string): WebSearchIntent {
  const trimmed = question.trim();
  if (trimmed.length < 2) return 'skip';

  if (RECENCY_RE.test(trimmed) || /[A-Za-z][A-Za-z0-9._-]{1,}/.test(trimmed)) {
    return 'likely';
  }

  if (GREETING_RE.test(trimmed) || PERSONA_RE.test(trimmed)) {
    return 'skip';
  }

  return 'maybe';
}

/** Skip the tool loop when search cannot help or knowledge already covers the turn. */
export function shouldOfferWebSearch(input: {
  intent: WebSearchIntent;
  knowledgeMissed: boolean;
}): boolean {
  if (input.intent === 'skip') return false;
  if (!input.knowledgeMissed && input.intent !== 'likely') return false;
  return true;
}
