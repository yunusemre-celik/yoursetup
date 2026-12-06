export type MarkdownToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'code'; value: string }
  | { type: 'spoiler'; value: string }
  | { type: 'mention'; value: string }
  | { type: 'url'; value: string };

const TOKEN_REGEX =
  /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(\|\|[^|\n]+?\|\|)|(\*[^*\n]+?\*)|(https?:\/\/[^\s<>()]+)|(@[a-zA-Z0-9_.-]{2,32})/g;

export function parseMarkdown(input: string): MarkdownToken[] {
  const tokens: MarkdownToken[] = [];
  let lastIndex = 0;

  TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TOKEN_REGEX.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }

    const [full, code, bold, spoiler, italic, url, mention] = match;
    if (code) {
      tokens.push({ type: 'code', value: code.slice(1, -1) });
    } else if (bold) {
      tokens.push({ type: 'bold', value: bold.slice(2, -2) });
    } else if (spoiler) {
      tokens.push({ type: 'spoiler', value: spoiler.slice(2, -2) });
    } else if (italic) {
      tokens.push({ type: 'italic', value: italic.slice(1, -1) });
    } else if (url) {
      tokens.push({ type: 'url', value: url });
    } else if (mention) {
      tokens.push({ type: 'mention', value: mention });
    } else {
      tokens.push({ type: 'text', value: full });
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
  }

  return tokens;
}

const FIRST_URL_REGEX = /https?:\/\/[^\s<>()]+/;

export function extractFirstUrl(input: string): string | null {
  const match = input.match(FIRST_URL_REGEX);
  return match ? match[0] : null;
}

export function formatMessageTime(isoUtc: string): string {
  const normalized = isoUtc.includes('T') ? isoUtc : isoUtc.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}
