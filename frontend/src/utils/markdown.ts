export type MdInline =
  | { kind: 'text' | 'strong' | 'em' | 'code'; value: string }
  | { kind: 'link'; label: string; href: string }
  | { kind: 'br' };

export type MdBlock =
  | { kind: 'heading'; level: number; inlines: MdInline[] }
  | { kind: 'paragraph'; inlines: MdInline[] }
  | { kind: 'list'; ordered: boolean; items: MdInline[][] }
  | { kind: 'quote'; lines: MdInline[][] }
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'table'; headers: MdInline[][]; rows: MdInline[][][] }
  | { kind: 'hr' };

const INLINE_RE = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\[([^\]\n]+)\]\(([^)\s]+)\)|\*([^*\s][^*\n]*?[^*\s]|[^*\s])\*/g;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*$/;
const FENCE_RE = /^\s*```([^\s`]*)\s*$/;
const HR_RE = /^\s*(?:---+|\*\*\*+)\s*$/;
const UL_RE = /^\s*(?:[-*+]|•)\s+(.+)$/;
const OL_RE = /^\s*\d+\.\s+(.+)$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?(?:\s*\|\s*:?-{3,}:?)*\s*\|?\s*$/;

/** 仅允许站内相对路径与 http/https URL，阻断 javascript:/data: 等危险协议。 */
export function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('//')) return null;
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const protocol = new URL(trimmed).protocol;
    return protocol === 'http:' || protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

function parseLineInlines(line: string): MdInline[] {
  const out: MdInline[] = [];
  let cursor = 0;
  for (const match of line.matchAll(INLINE_RE)) {
    const idx = match.index ?? 0;
    if (idx > cursor) out.push({ kind: 'text', value: line.slice(cursor, idx) });
    if (match[1] !== undefined) out.push({ kind: 'code', value: match[1] });
    else if (match[2] !== undefined || match[3] !== undefined) out.push({ kind: 'strong', value: (match[2] ?? match[3])! });
    else if (match[4] !== undefined && match[5] !== undefined) {
      const safe = sanitizeHref(match[5]);
      out.push(safe ? { kind: 'link', label: match[4], href: safe } : { kind: 'text', value: match[4] });
    } else if (match[6] !== undefined) out.push({ kind: 'em', value: match[6] });
    cursor = idx + match[0].length;
  }
  if (cursor < line.length) out.push({ kind: 'text', value: line.slice(cursor) });
  return out.length > 0 ? out : [{ kind: 'text', value: '' }];
}

function joinMultilineInlines(lines: string[]): MdInline[] {
  const out: MdInline[] = [];
  lines.forEach((line, i) => {
    if (i > 0) out.push({ kind: 'br' });
    out.push(...parseLineInlines(line));
  });
  return out;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map(cell => cell.trim());
}

const isBlockStart = (line: string, nextLine?: string): boolean =>
  !line.trim() || FENCE_RE.test(line) || HR_RE.test(line) || HEADING_RE.test(line)
  || QUOTE_RE.test(line) || UL_RE.test(line) || OL_RE.test(line)
  || (line.includes('|') && nextLine !== undefined && TABLE_SEP_RE.test(nextLine));

/** 将受控子集 Markdown 文本解析为静态结构块，供 Vue 纯文本插值安全渲染。 */
export function parseMarkdown(input: string): MdBlock[] {
  const lines = input.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MdBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i += 1; continue; }

    const fence = FENCE_RE.exec(line);
    if (fence) {
      const lang = fence[1] ?? '';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE_RE.test(lines[i]!)) { codeLines.push(lines[i]!); i += 1; }
      if (i < lines.length) i += 1;
      blocks.push({ kind: 'code', lang, text: codeLines.join('\n') });
      continue;
    }
    if (HR_RE.test(line)) { blocks.push({ kind: 'hr' }); i += 1; continue; }

    const heading = HEADING_RE.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', level: Math.min(4, heading[1]!.length), inlines: parseLineInlines(heading[2]!) });
      i += 1;
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1]!)) {
      const headers = splitTableRow(line).map(parseLineInlines);
      const rows: MdInline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i]!.includes('|') && lines[i]!.trim()) {
        rows.push(splitTableRow(lines[i]!).map(parseLineInlines));
        i += 1;
      }
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }
    if (QUOTE_RE.test(line)) {
      const qLines: MdInline[][] = [];
      while (i < lines.length) {
        const q = QUOTE_RE.exec(lines[i]!);
        if (!q) break;
        qLines.push(parseLineInlines(q[1]!));
        i += 1;
      }
      blocks.push({ kind: 'quote', lines: qLines });
      continue;
    }
    if (UL_RE.test(line) || OL_RE.test(line)) {
      const ordered = OL_RE.test(line);
      const matcher = ordered ? OL_RE : UL_RE;
      const items: MdInline[][] = [];
      while (i < lines.length) {
        const m = matcher.exec(lines[i]!);
        if (!m) break;
        items.push(parseLineInlines(m[1]!));
        i += 1;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }
    const pLines: string[] = [line];
    i += 1;
    while (i < lines.length && !isBlockStart(lines[i]!, lines[i + 1])) { pLines.push(lines[i]!); i += 1; }
    blocks.push({ kind: 'paragraph', inlines: joinMultilineInlines(pLines) });
  }
  return blocks;
}
